import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveConfig, parseRedisUrl, passwordEnvName, legacyPasswordEnvName, DEFAULT_MAX_KEYS } from '../lib/config.js'

test('Sem configuração, cai na conexão local padrão', () => {
  const cfg = resolveConfig(undefined)
  assert.equal(cfg.connections.length, 1)
  assert.equal(cfg.connections[0].host, '127.0.0.1')
  assert.equal(cfg.connections[0].port, 6379)
  assert.equal(cfg.connections[0].db, 0)
  assert.equal(cfg.connections[0].password, '')
  assert.equal(cfg.implicitLocalDefault, true)
})

test('Padrões de pool, executor, codec, lock e tools', () => {
  const cfg = resolveConfig({})
  assert.equal(cfg.pool.min, 2)
  assert.equal(cfg.pool.max, 16)
  assert.equal(cfg.executor.coreSize, 8)
  assert.equal(cfg.executor.timeoutMs, 3000)
  assert.equal(cfg.executor.retry.maxAttempts, 3)
  assert.equal(cfg.codec.value, 'json')
  assert.equal(cfg.codec.typeHint, false)
  assert.equal(cfg.lock.defaultTtlMs, 30000)
  assert.equal(cfg.lock.watchdogIntervalMs, 1000)
  assert.equal(cfg.tools.enabled, true)
  assert.equal(cfg.tools.allowDestructive, false)
  assert.equal(cfg.readOnly, false)
  assert.equal(cfg.writeApproval, true)
  assert.equal(cfg.maxKeys, DEFAULT_MAX_KEYS)
})

test('Nome de conexão duplicado é recusado', () => {
  assert.throws(
    () => resolveConfig({ connections: [{ name: 'cache' }, { name: 'CACHE' }] }),
    /Nome de conexão duplicado/,
  )
})

test('Conexão sem nome é recusada', () => {
  assert.throws(() => resolveConfig({ connections: [{ host: 'x' }] }), /precisa do campo name/)
})

test('Porta fora da faixa é recusada', () => {
  assert.throws(() => resolveConfig({ connections: [{ name: 'a', port: 70000 }] }), /port da conexão a deve ser um inteiro/)
  assert.throws(() => resolveConfig({ connections: [{ name: 'a', port: 0 }] }), /port da conexão a deve ser um inteiro/)
})

test('Banco lógico inválido é recusado', () => {
  assert.throws(() => resolveConfig({ connections: [{ name: 'a', db: -1 }] }), /db da conexão a deve ser um inteiro/)
})

test('Senha vem do campo ou da variável de ambiente', () => {
  const fromField = resolveConfig({ connections: [{ name: 'cache', password: 'segredo' }] }, {})
  assert.equal(fromField.connections[0].password, 'segredo')
  assert.equal(fromField.connections[0].passwordSource, 'config')

  const fromEnv = resolveConfig({ connections: [{ name: 'cache' }] }, { MCODESUITE_REDIS_PASSWORD_CACHE: 'do-env' })
  assert.equal(fromEnv.connections[0].password, 'do-env')
  assert.equal(fromEnv.connections[0].passwordSource, 'env')

  // A variavel legada do DSH Harness continua valendo como fallback.
  const fromLegacyEnv = resolveConfig({ connections: [{ name: 'cache' }] }, { DSH_REDIS_PASSWORD_CACHE: 'do-dsh' })
  assert.equal(fromLegacyEnv.connections[0].password, 'do-dsh')
  assert.equal(fromLegacyEnv.connections[0].passwordSource, 'env')

  // A variavel do MiniMax Code tem precedencia sobre a legada.
  const fromBoth = resolveConfig(
    { connections: [{ name: 'cache' }] },
    { MCODESUITE_REDIS_PASSWORD_CACHE: 'novo', DSH_REDIS_PASSWORD_CACHE: 'antigo' },
  )
  assert.equal(fromBoth.connections[0].password, 'novo')

  assert.equal(passwordEnvName('cache'), 'MCODESUITE_REDIS_PASSWORD_CACHE')
  assert.equal(passwordEnvName('my-cache'), 'MCODESUITE_REDIS_PASSWORD_MY_CACHE')
  assert.equal(legacyPasswordEnvName('cache'), 'DSH_REDIS_PASSWORD_CACHE')
  assert.equal(legacyPasswordEnvName('my-cache'), 'DSH_REDIS_PASSWORD_MY_CACHE')
})

test('A url do Redis extrai host, porta, usuário, senha, banco e TLS', () => {
  const parsed = parseRedisUrl('redis://alice:s3cr3t@cache.internal:6380/2', 'cache')
  assert.equal(parsed.host, 'cache.internal')
  assert.equal(parsed.port, 6380)
  assert.equal(parsed.username, 'alice')
  assert.equal(parsed.password, 's3cr3t')
  assert.equal(parsed.db, 2)
  assert.equal(parsed.tls, false)

  const tls = parseRedisUrl('rediss://cache.internal/0', 'cache')
  assert.equal(tls.tls, true)
  assert.equal(tls.port, 6380)
})

test('Url de Redis com protocolo errado é recusada', () => {
  assert.throws(() => parseRedisUrl('http://cache.internal', 'cache'), /o Redis espera redis:\/\/ ou rediss:\/\//)
  assert.throws(() => parseRedisUrl('cache.internal:6379', 'cache'), /Formato de url inválido/)
})

test('Os campos explícitos têm prioridade sobre as partes da URI', () => {
  const cfg = resolveConfig({
    connections: [{ name: 'cache', url: 'redis://cache.internal:6380/3', host: 'explicito', port: 1111 }],
  }, {})
  assert.equal(cfg.connections[0].host, 'explicito')
  assert.equal(cfg.connections[0].port, 1111)
  // O que não foi informado vem da URI.
  assert.equal(cfg.connections[0].db, 3)
})

test('A URI preenche o que os campos explícitos não informam', () => {
  const cfg = resolveConfig({
    connections: [{ name: 'cache', url: 'redis://cache.internal:6380/3' }],
  }, {})
  assert.equal(cfg.connections[0].host, 'cache.internal')
  assert.equal(cfg.connections[0].port, 6380)
  assert.equal(cfg.connections[0].db, 3)
})

test('Prefixo de chaves e trava de somente leitura são preservados', () => {
  const cfg = resolveConfig({
    connections: [{ name: 'cache', keyPrefix: 'cache:', readOnly: true }],
  }, {})
  assert.equal(cfg.connections[0].keyPrefix, 'cache:')
  assert.equal(cfg.connections[0].readOnly, true)
})

test('Limites numéricos são validados', () => {
  assert.throws(() => resolveConfig({ maxKeys: 0 }), /maxKeys deve estar entre/)
  assert.throws(() => resolveConfig({ pool: { max: 0 } }), /pool.max deve estar entre/)
  assert.throws(() => resolveConfig({ pool: { min: 8, max: 4 } }), /não pode ser menor que pool.min/)
  assert.throws(() => resolveConfig({ executor: { coreSize: 4, maxSize: 2 } }), /não pode ser menor que executor.coreSize/)
  assert.throws(() => resolveConfig({ executor: { timeoutMs: 10 } }), /executor.timeoutMs deve estar entre/)
  assert.throws(() => resolveConfig({ executor: { rejectPolicy: 'whatever' } }), /executor.rejectPolicy deve ser/)
  assert.throws(() => resolveConfig({ codec: { value: 'yaml' } }), /codec.value deve ser/)
})

test('Valores booleanos precisam ser booleanos', () => {
  assert.throws(() => resolveConfig({ readOnly: 'sim' }), /readOnly deve ser um booleano/)
  assert.throws(() => resolveConfig({ writeApproval: 1 }), /writeApproval deve ser um booleano/)
  assert.throws(() => resolveConfig({ tools: { enabled: 'x' } }), /tools.enabled deve ser um booleano/)
})
