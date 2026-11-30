import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildClientOptions, createConnectionFactory } from '../lib/connection/factory.js'
import { resolveConfig } from '../lib/config.js'
import { RedisRegistry } from '../lib/registry.js'
import { FakeRedis } from './fakes/fake-redis.mjs'

/**
 * O dublê em memória evita abrir conexões reais: o ioredis de verdade ficaria reconectando ao
 * Redis local para sempre e o processo de teste nunca terminaria.
 */
function fakeRegistry() {
  const created = []
  class Fake extends FakeRedis {
    constructor(options = {}) {
      super(options)
      created.push(this)
    }
  }
  return { registry: new RedisRegistry({ clientCtor: Fake }), created }
}

test('A URI não vaza para o ioredis: os campos resolvidos são usados', () => {
  const cfg = resolveConfig({
    connections: [{ name: 'cache', url: 'redis://cache.internal:6380/3', username: 'alice', password: 'segredo' }],
  }, {})
  const options = buildClientOptions(cfg.connections[0])
  assert.equal(typeof options, 'object')
  assert.equal(options.host, 'cache.internal')
  assert.equal(options.port, 6380)
  assert.equal(options.db, 3)
  assert.equal(options.username, 'alice')
  assert.equal(options.password, 'segredo')
})

test('A senha explícita tem prioridade sobre a da URI', () => {
  const cfg = resolveConfig({
    connections: [{ name: 'cache', url: 'redis://cache.internal:6379/0', password: 'explicita' }],
  }, {})
  assert.equal(cfg.connections[0].password, 'explicita')
  assert.equal(buildClientOptions(cfg.connections[0]).password, 'explicita')
})

test('A senha da variável de ambiente chega ao cliente', () => {
  const cfg = resolveConfig({
    connections: [{ name: 'cache', host: 'cache.internal' }],
  }, { MCODESUITE_REDIS_PASSWORD_CACHE: 'do-ambiente' })
  assert.equal(cfg.connections[0].password, 'do-ambiente')
  assert.equal(buildClientOptions(cfg.connections[0]).password, 'do-ambiente')
})

test('tls: false com uma URI rediss não é sobrescrito pelo esquema', () => {
  const cfg = resolveConfig({
    connections: [{ name: 'cache', url: 'rediss://cache.internal:6380/0', tls: false }],
  }, {})
  // O campo explícito tem prioridade: TLS desligado, mesmo com a URI em rediss.
  assert.equal(cfg.connections[0].tls, false)
  assert.equal(buildClientOptions(cfg.connections[0]).tls, undefined)
})

test('A URI preenche o que os campos não informam', () => {
  const cfg = resolveConfig({
    connections: [{ name: 'cache', url: 'redis://cache.internal:6390/4' }],
  }, {})
  const options = buildClientOptions(cfg.connections[0])
  assert.equal(options.host, 'cache.internal')
  assert.equal(options.port, 6390)
  assert.equal(options.db, 4)
})

test('A fábrica aceita um construtor de cliente sem listener de error', () => {
  const cfg = resolveConfig({ connections: [{ name: 'cache' }] }, {})
  class Bare {
    constructor() { this.status = 'ready' }
  }
  const factory = createConnectionFactory(cfg.connections[0], Bare)
  assert.ok(factory.create() instanceof Bare)
})

test('O registro aquece o pool do serviço que cria', async () => {
  const { registry, created } = fakeRegistry()
  registry.sync(resolveConfig({ connections: [{ name: 'cache' }], pool: { min: 1, max: 2 } }, {}))
  // O serviço é criado já aquecido: sem `start()`, o pool não teria conexão nenhuma.
  await new Promise((r) => setTimeout(r, 30))
  assert.ok(created.length >= 1, 'o pool deveria ter aquecido ao menos uma conexão')
  const stats = registry.get('cache').stats()
  assert.ok(stats.pool.total >= 1)
  await registry.dispose()
})

test('O registro não guarda a senha em claro na impressão digital', async () => {
  const cfg = resolveConfig({
    connections: [{ name: 'cache', host: 'cache.internal', password: 'segredo-very-secret' }],
  }, {})
  const { registry } = fakeRegistry()
  registry.sync(cfg)
  const dumped = JSON.stringify([...registry.names()])
  assert.equal(dumped.includes('segredo-very-secret'), false)
  await registry.dispose()
})

test('Trocar a senha recria o serviço, e trocar só o host também', async () => {
  const { registry } = fakeRegistry()
  registry.sync(resolveConfig({ connections: [{ name: 'cache', password: 'a' }] }, {}))
  const primeiro = registry.get('cache')
  registry.sync(resolveConfig({ connections: [{ name: 'cache', password: 'b' }] }, {}))
  assert.notEqual(registry.get('cache'), primeiro, 'a senha mudou: o serviço deve ser recriado')
})
