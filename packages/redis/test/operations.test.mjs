import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRedis } from '../lib/service.js'
import { resolveConfig } from '../lib/config.js'
import { FakeRedis } from './fakes/fake-redis.mjs'

function makeService(connectionOverrides = {}, configOverrides = {}) {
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
  const service = createRedis({
    connection: cfg.connections[0],
    pool: cfg.pool,
    executor: cfg.executor,
    codec: cfg.codec,
    lock: cfg.lock,
  }, { clientCtor })
  return { service, store, cfg }
}

test('String: grava, lê e apaga', async () => {
  const { service } = makeService()
  assert.equal(await service.set('k', { nome: 'ada' }), 'OK')
  assert.deepEqual(await service.get('k'), { nome: 'ada' })
  assert.equal(await service.exists('k'), true)
  assert.equal(await service.del('k'), 1)
  assert.equal(await service.get('k'), null)
  await service.dispose()
})

test('String: TTL em segundos e em milissegundos', async () => {
  const { service } = makeService()
  await service.set('k', 'v', { ex: 60 })
  const ttl = await service.ttl('k', 's')
  assert.ok(ttl > 0 && ttl <= 60)
  await service.setEx('k2', 'v', 500, 'ms')
  assert.ok((await service.ttl('k2', 'ms')) > 0)
  await service.dispose()
})

test('String: SET NX só grava quando a chave não existe', async () => {
  const { service } = makeService()
  assert.equal(await service.setIfAbsent('k', 'a'), true)
  assert.equal(await service.setIfAbsent('k', 'b'), false)
  assert.equal(await service.get('k'), 'a')
  await service.dispose()
})

test('String: contadores incrementam e decrementam', async () => {
  const { service } = makeService()
  assert.equal(await service.incrBy('c'), 1)
  assert.equal(await service.incrBy('c', 4), 5)
  assert.equal(await service.decrBy('c', 2), 3)
  assert.equal(await service.incrByFloat('c', 0.5), 3.5)
  await service.dispose()
})

test('String: operações em lote', async () => {
  const { service } = makeService()
  await service.multiSet({ a: 1, b: 2 })
  assert.deepEqual(await service.multiGet(['a', 'b']), [1, 2])
  assert.equal(await service.multiSetIfAbsent({ a: 9, c: 3 }), false)
  assert.equal(await service.multiSetIfAbsent({ d: 4 }), true)
  await service.dispose()
})

test('Chaves: tipo, expiração e renomeação', async () => {
  const { service } = makeService()
  await service.set('k', 'v')
  assert.equal(await service.type('k'), 'string')
  assert.equal(await service.expire('k', 30, 's'), true)
  assert.equal(await service.persist('k'), true)
  await service.rename('k', 'k2')
  assert.equal(await service.exists('k'), false)
  assert.equal(await service.exists('k2'), true)
  assert.equal(await service.renameIfAbsent('k2', 'k3'), true)
  assert.equal(await service.renameIfAbsent('k2', 'k3'), false)
  await service.dispose()
})

test('Chaves: a varredura por cursor devolve as chaves sem o prefixo', async () => {
  const { service } = makeService({ keyPrefix: 'cache:' })
  await service.set('usuario:1', 'a')
  await service.set('usuario:2', 'b')
  await service.set('outro', 'c')
  const found = await service.scanKeys({ match: 'usuario:*' })
  assert.deepEqual(found.sort(), ['usuario:1', 'usuario:2'])
  const all = await service.scanKeys({})
  assert.equal(all.length, 3)
  await service.dispose()
})

test('Chaves: batchSearch lê os valores de um prefixo', async () => {
  const { service } = makeService()
  await service.set('sessao:1', { id: 1 })
  await service.set('sessao:2', { id: 2 })
  const found = await service.batchSearch('sessao:')
  assert.deepEqual(found, { 'sessao:1': { id: 1 }, 'sessao:2': { id: 2 } })
  await service.dispose()
})

test('Hash: campos, valores, tamanho e contadores', async () => {
  const { service } = makeService()
  assert.equal(await service.hSet('h', 'a', '1'), 1)
  assert.equal(await service.hSet('h', 'a', '2'), 0)
  assert.equal(await service.hGet('h', 'a'), '2')
  assert.equal(await service.hExists('h', 'a'), true)
  assert.deepEqual(await service.hKeys('h'), ['a'])
  assert.deepEqual(await service.hVals('h'), ['2'])
  assert.deepEqual(await service.hGetAll('h'), { a: '2' })
  assert.equal(await service.hLen('h'), 1)
  assert.equal(await service.hDel('h', 'a'), 1)
  assert.equal(await service.hLen('h'), 0)
  await service.dispose()
})

test('Hash: vários campos de uma vez e contadores por campo', async () => {
  const { service } = makeService()
  await service.hSetAll('h', { a: 1, b: 2 })
  assert.deepEqual(await service.hMGet('h', 'a', 'b', 'c'), [1, 2, null])
  assert.equal(await service.hIncrBy('h', 'a'), 2)
  assert.equal(await service.hIncrByFloat('h', 'a', 0.5), 2.5)
  await service.dispose()
})

test('Lista: empilha, desempilha e corta', async () => {
  const { service } = makeService()
  await service.rPush('l', 'a', 'b')
  await service.lPush('l', 'z')
  assert.deepEqual(await service.lRange('l', 0, -1), ['z', 'a', 'b'])
  assert.equal(await service.lLen('l'), 3)
  assert.equal(await service.lIndex('l', 1), 'a')
  assert.equal(await service.lPop('l'), 'z')
  assert.equal(await service.rPop('l'), 'b')
  await service.lTrim('l', 0, 0)
  assert.equal(await service.lLen('l'), 1)
  await service.dispose()
})

test('Conjunto: membros, interseção, união e diferença', async () => {
  const { service } = makeService()
  await service.sAdd('s1', 'a', 'b')
  await service.sAdd('s2', 'b', 'c')
  assert.deepEqual((await service.sMembers('s1')).sort(), ['a', 'b'])
  assert.equal(await service.sIsMember('s1', 'a'), true)
  assert.equal(await service.sCard('s1'), 2)
  assert.deepEqual(await service.sInter('s1', 's2'), ['b'])
  assert.deepEqual((await service.sUnion('s1', 's2')).sort(), ['a', 'b', 'c'])
  assert.deepEqual(await service.sDiff('s1', 's2'), ['a'])
  assert.equal(await service.sRem('s1', 'a'), 1)
  await service.dispose()
})

test('Conjunto ordenado: pontuações, ranking e faixas', async () => {
  const { service } = makeService()
  await service.zAdd('z', { score: 10, value: 'alto' }, { score: 1, value: 'baixo' })
  assert.equal(await service.zScore('z', 'alto'), 10)
  assert.equal(await service.zCard('z'), 2)
  assert.deepEqual(await service.zRange('z', 0, -1), ['baixo', 'alto'])
  assert.deepEqual(await service.zRangeWithScores('z', 0, 0), [{ value: 'baixo', score: 1 }])
  assert.deepEqual(await service.zRangeByScore('z', 5, 20), ['alto'])
  assert.equal(await service.zRank('z', 'alto'), 1)
  assert.equal(await service.zCount('z', 0, 5), 1)
  assert.deepEqual(await service.zRevRange('z', 0, 0), ['alto'])
  assert.equal(await service.zIncrBy('z', 5, 'alto'), 15)
  assert.equal(await service.zRem('z', 'alto'), 1)
  await service.dispose()
})

test('Pipeline executa os comandos enfileirados em uma ida', async () => {
  const { service } = makeService()
  const result = await service.pipeline().set('a', '1').get('a').exec()
  assert.equal(result.length, 2)
  // O pipeline devolve a saída crua: o valor ainda está codificado pelo codec.
  assert.equal(result[1], '"1"')
  await service.dispose()
})

test('Transação MULTI/EXEC executa os comandos em bloco', async () => {
  const { service } = makeService()
  const result = await service.multi().set('a', '1').set('b', '2').exec()
  assert.equal(result.length, 2)
  assert.equal(await service.get('a'), '1')
  assert.equal(await service.get('b'), '2')
  await service.dispose()
})

test('O prefixo de namespace isola as chaves da conexão', async () => {
  const { service } = makeService({ keyPrefix: 'cache:' })
  await service.set('k', 'v')
  assert.equal(await service.get('k'), 'v')
  const keys = await service.scanKeys({})
  assert.deepEqual(keys, ['k'])
  await service.dispose()
})

test('O codec string grava texto puro', async () => {
  const { service } = makeService({}, { codec: { value: 'string', typeHint: false } })
  await service.set('k', 'texto')
  assert.equal(await service.get('k'), 'texto')
  await service.dispose()
})
