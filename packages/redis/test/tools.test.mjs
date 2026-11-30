import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildRedisTools, redisToolKind, REDIS_TOOL_NAMES, REDIS_WRITE_TOOLS, REDIS_DESTRUCTIVE_TOOLS, parseToolValue, redisErrorHint } from '../lib/tools.js'
import { RedisRegistry } from '../lib/registry.js'
import { resolveConfig } from '../lib/config.js'
import { FakeRedis } from './fakes/fake-redis.mjs'

function makeTools(configOverrides = {}, connectionOverrides = {}) {
  const cfg = resolveConfig({
    connections: [{ name: 'test', ...connectionOverrides }],
    ...configOverrides,
  }, {})
  const store = new Map()
  const clientCtor = class SharedFakeRedis extends FakeRedis {
    constructor(options = {}) {
      super({ ...options, __store: store })
    }
  }
  const registry = new RedisRegistry({ clientCtor })
  registry.sync(cfg)
  const tools = buildRedisTools(registry, () => cfg)
  const byName = new Map(tools.map((tool) => [tool.name, tool]))
  return { tools, byName, cfg, registry, store }
}

test('As treze ferramentas são registradas', () => {
  const { tools } = makeTools()
  assert.equal(tools.length, 13)
  assert.deepEqual(tools.map((tool) => tool.name).sort(), [...REDIS_TOOL_NAMES].sort())
})

test('Toda ferramenta declara parâmetros e saída', () => {
  const { tools } = makeTools()
  for (const tool of tools) {
    assert.equal(tool.parameters.type, 'object')
    assert.ok(tool.output.schema, tool.name)
    assert.equal(typeof tool.output.render, 'function', tool.name)
    assert.equal(typeof tool.execute, 'function', tool.name)
  }
})

test('A classificação das ferramentas cobre leitura, escrita, destrutiva e lock', () => {
  assert.equal(redisToolKind('redis_get'), 'read')
  assert.equal(redisToolKind('redis_scan'), 'read')
  assert.equal(redisToolKind('redis_set'), 'write')
  assert.equal(redisToolKind('redis_incrby'), 'write')
  assert.equal(redisToolKind('redis_del'), 'destructive')
  assert.equal(redisToolKind('redis_lock'), 'lock')
  assert.equal(redisToolKind('redis_unlock'), 'lock')
  assert.ok(REDIS_WRITE_TOOLS.has('redis_set'))
  assert.ok(REDIS_DESTRUCTIVE_TOOLS.has('redis_del'))
})

test('redis_list testa a conectividade e devolve as proteções em vigor', async () => {
  const { byName } = makeTools({ readOnly: true, maxKeys: 42 })
  const value = await byName.get('redis_list').execute({}, {})
  assert.equal(value.readOnly, true)
  assert.equal(value.maxKeys, 42)
  assert.equal(value.connections.length, 1)
  assert.equal(value.connections[0].ok, true)
  assert.equal(value.connections[0].name, 'test')
})

test('redis_get devolve o valor desserializado e a existência da chave', async () => {
  const { byName } = makeTools()
  await byName.get('redis_set').execute({ key: 'k', value: '{"a":1}' }, {})
  const found = await byName.get('redis_get').execute({ key: 'k' }, {})
  assert.equal(found.exists, true)
  assert.equal(found.value, '{"a":1}')
  const missing = await byName.get('redis_get').execute({ key: 'nao-existe' }, {})
  assert.equal(missing.exists, false)
})

test('redis_set grava com TTL opcional', async () => {
  const { byName } = makeTools()
  const result = await byName.get('redis_set').execute({ key: 'k', value: 'texto', ttlSeconds: 30 }, {})
  assert.equal(result.ok, true)
  assert.equal(result.ttl, 30)
  const ttl = await byName.get('redis_ttl').execute({ key: 'k' }, {})
  assert.ok(ttl.ttl > 0 && ttl.ttl <= 30)
})

test('redis_del apaga as chaves informadas', async () => {
  const { byName } = makeTools()
  await byName.get('redis_set').execute({ key: 'a', value: '1' }, {})
  const result = await byName.get('redis_del').execute({ keys: ['a'] }, {})
  assert.equal(result.deleted, 1)
})

test('redis_del exige uma lista com pelo menos uma chave', async () => {
  const { byName } = makeTools()
  await assert.rejects(byName.get('redis_del').execute({ keys: [] }, {}), /não pode ser vazio/)
  await assert.rejects(byName.get('redis_del').execute({}, {}), /obrigatório/)
})

test('redis_scan respeita o limite de chaves e informa a truncagem', async () => {
  const { byName } = makeTools({ maxKeys: 2 })
  for (const key of ['a', 'b', 'c']) {
    await byName.get('redis_set').execute({ key, value: '1' }, {})
  }
  const result = await byName.get('redis_scan').execute({ match: '*' }, {})
  assert.equal(result.count, 2)
  assert.equal(result.truncated, true)
})

test('redis_hset e redis_hgetall leem e gravam campos', async () => {
  const { byName } = makeTools()
  await byName.get('redis_hset').execute({ key: 'h', field: 'a', value: '1' }, {})
  const all = await byName.get('redis_hgetall').execute({ key: 'h' }, {})
  // O codec JSON desserializa o valor gravado: "1" volta como número.
  assert.deepEqual(all.value, { a: 1 })
  assert.equal(all.fieldCount, 1)
})

test('redis_incrby incrementa o contador', async () => {
  const { byName } = makeTools()
  const result = await byName.get('redis_incrby').execute({ key: 'c', amount: 3 }, {})
  assert.equal(result.value, 3)
})

test('redis_lock e redis_unlock funciona como par', async () => {
  const { byName } = makeTools()
  const locked = await byName.get('redis_lock').execute({ key: 'recurso', ttlSeconds: 30 }, {})
  assert.equal(locked.acquired, true)
  assert.ok(typeof locked.token === 'string' && locked.token.length > 0)
  const released = await byName.get('redis_unlock').execute({ key: 'recurso', token: locked.token }, {})
  assert.equal(released.released, true)
})

test('A renderização das ferramentas devolve texto utilizável', () => {
  const { byName } = makeTools()
  const rendered = byName.get('redis_get').output.render({}, { key: 'k', connection: 'test', exists: false })
  assert.equal(rendered.length, 1)
  assert.equal(rendered[0].type, 'text')
  assert.match(rendered[0].text, /não existe/)
})

test('parseToolValue interpreta JSON quando possível', () => {
  assert.deepEqual(parseToolValue('{"a":1}'), { a: 1 })
  assert.deepEqual(parseToolValue('[1,2]'), [1, 2])
  assert.equal(parseToolValue('texto'), 'texto')
})

test('As dicas de erro reconhecem as falhas mais comuns', () => {
  assert.match(redisErrorHint('connect ECONNREFUSED 127.0.0.1:6379'), /recusou a conexão/)
  assert.match(redisErrorHint('NOAUTH Authentication required'), /Falha de autenticação/)
  assert.match(redisErrorHint('ERR value is not an integer or out of range'), /não é um inteiro válido/)
  assert.equal(redisErrorHint('ERRO DESCONHECIDO'), undefined)
})
