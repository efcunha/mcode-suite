/**
 * Testes de integração contra um Redis real.
 *
 * Estes testes só rodam quando a variável `DSH_REDIS_TEST_URL` aponta para uma instância
 *reachable (por exemplo `redis://127.0.0.1:6399/0`). Sem a variável, o arquivo inteiro é
 * ignorado — sem tentar baixar, subir ou contatar nenhum serviço.
 *
 * Para rodar:
 *   docker run -d --rm -p 6399:6379 redis:7-alpine
 *   $env:DSH_REDIS_TEST_URL='redis://127.0.0.1:6399/0'
 *   node --test test/integration.test.mjs
 */
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createRedis } from '../lib/service.js'
import { resolveConfig } from '../lib/config.js'
import { RedisRegistry } from '../lib/registry.js'
import { buildRedisTools } from '../lib/tools.js'

const TEST_URL = process.env.DSH_REDIS_TEST_URL
const NAMESPACE = `dsh-redis-teste:${process.pid}:${Date.now()}`

/** @type {import('../lib/service.js').RedisService | undefined} */
let redis

const skip = TEST_URL ? false : 'DSH_REDIS_TEST_URL não está definida (teste de integração ignorado)'

function key(name) {
  return `${NAMESPACE}:${name}`
}

before(async () => {
  if (!TEST_URL) return
  const cfg = resolveConfig({ connections: [{ name: 'test', url: TEST_URL }], pool: { min: 0, max: 4 } }, {})
  const registry = new RedisRegistry()
  registry.sync(cfg)
  redis = registry.defaultService()
  // Um Redis inalcançável não pode deixar a suíte pendurada: o ioredis tentaria reconectar para
  // sempre. O teste falha rápido, com a mensagem que diz o que fazer.
  const timeout = new Promise((_, reject) => {
    const timer = setTimeout(
      () => reject(new Error(
        'O Redis de teste em ' + TEST_URL + ' não respondeu em 10 s. '
        + 'Suba um Redis (docker run -d -p 6399:6379 redis:7-alpine) ou não defina DSH_REDIS_TEST_URL.',
      )),
      10_000,
    )
    if (typeof timer.unref === 'function') timer.unref()
  })
  await Promise.race([redis.start(), timeout])
  const ping = await Promise.race([redis.ping(), timeout])
  assert.equal(ping, 'PONG', 'o Redis real deveria responder PONG')
})

after(async () => {
  if (!redis) return
  // Limpa apenas o namespace deste teste.
  const found = await redis.scanKeys(`${NAMESPACE}:*`)
  if (found.length > 0) await redis.del(found)
  await redis.dispose()
})

test('O ping responde no Redis real', { skip }, async () => {
  assert.equal(await redis.ping(), 'PONG')
})

test('Uma string é gravada, lida, tem TTL e some', { skip }, async () => {
  const k = key('texto')
  await redis.set(k, { nome: 'ada', papel: 'engenharia' })
  const read = await redis.get(k)
  assert.deepEqual(read, { nome: 'ada', papel: 'engenharia' })

  await redis.set(k, 'com-ttl', { ex: 60 })
  const ttl = await redis.ttl(k)
  assert.ok(ttl > 0 && ttl <= 60, `TTL fora da faixa: ${ttl}`)

  assert.equal(await redis.exists(k), true)
  await redis.del(k)
  assert.equal(await redis.exists(k), false)
  const sumiu = await redis.get(k)
  assert.equal(sumiu, null)
})

test('O valor do codec string volta como texto puro', { skip }, async () => {
  const cfg = resolveConfig({ connections: [{ name: 'texto', url: TEST_URL }], codec: { value: 'string' } }, {})
  const registry = new RedisRegistry()
  registry.sync(cfg)
  const plain = registry.defaultService()
  await plain.start()
  const k = key('texto-simples')
  await plain.set(k, 'nao-e-json')
  assert.equal(await plain.get(k), 'nao-e-json')
  await plain.del(k)
  await registry.dispose()
})

test('O hash grava, lê e remove campos', { skip }, async () => {
  const k = key('perfil')
  await redis.hSet(k, 'nome', 'ada')
  await redis.hSetAll(k, { papel: 'engenharia', ativo: 'sim' })
  assert.deepEqual(await redis.hGetAll(k), { nome: 'ada', papel: 'engenharia', ativo: 'sim' })
  assert.equal(await redis.hGet(k, 'papel'), 'engenharia')
  assert.equal(await redis.hLen(k), 3)
  await redis.hDel(k, 'ativo')
  assert.deepEqual(Object.keys(await redis.hGetAll(k)).sort(), ['nome', 'papel'])
  await redis.del(k)
})

test('A lista respeita a ordem e o comprimento', { skip }, async () => {
  const k = key('lista')
  await redis.lPush(k, 'a')
  await redis.rPush(k, 'c')
  await redis.rPush(k, 'b')
  assert.deepEqual(await redis.lRange(k, 0, -1), ['a', 'c', 'b'])
  assert.equal(await redis.lLen(k), 3)
  assert.equal(await redis.lPop(k), 'a')
  await redis.del(k)
})

test('O conjunto deduplica e o conjunto ordenado ordena', { skip }, async () => {
  const s = key('conjunto')
  await redis.sAdd(s, 'x')
  await redis.sAdd(s, 'x')
  await redis.sAdd(s, 'y')
  assert.equal(await redis.sCard(s), 2)
  assert.deepEqual((await redis.sMembers(s)).sort(), ['x', 'y'])

  const z = key('ordenado')
  await redis.zAdd(z, { score: 1, value: 'um' })
  await redis.zAdd(z, { score: 2, value: 'dois' })
  assert.equal(await redis.zCard(z), 2)
  assert.equal(await redis.zScore(z, 'dois'), 2)
  assert.deepEqual(await redis.zRange(z, 0, -1), ['um', 'dois'])
  await redis.del(s, z)
})

test('O contador incrementa de forma atômica', { skip }, async () => {
  const k = key('contador')
  await redis.incrBy(k, 1)
  assert.equal(await redis.incrBy(k, 4), 5)
  assert.equal(await redis.incrBy(k, -2), 3)
  await redis.del(k)
})

test('A varredura por cursor encontra as chaves do namespace', { skip }, async () => {
  await redis.set(key('scan-1'), '1')
  await redis.set(key('scan-2'), '2')
  await redis.set(key('scan-3'), '3')
  const found = await redis.scanKeys(`${NAMESPACE}:scan-*`)
  assert.equal(found.length, 3)
  assert.ok(found.every((k) => k.startsWith(`${NAMESPACE}:scan-`)))
  // A forma com objeto precisa devolver o mesmo conjunto.
  const porObjeto = await redis.scanKeys({ match: `${NAMESPACE}:scan-*` })
  assert.deepEqual([...found].sort(), [...porObjeto].sort())
  for (const k of found) await redis.del(k)
})

test('O pipeline devolve os valores na ordem e o multi confirma', { skip }, async () => {
  const a = key('pipe-a')
  const b = key('pipe-b')
  await redis.set(a, '1')
  await redis.set(b, '2')
  const results = await redis.pipeline().set(a, '10').set(b, '20').get(a).get(b).exec()
  assert.equal(results.length, 4)
  // O pipeline devolve os valores crus, ainda codificados pelo codec.
  assert.deepEqual(results[2], '"10"')
  assert.deepEqual(results[3], '"20"')

  const tx = await redis.multi().set(a, '30').get(a).exec()
  assert.ok(Array.isArray(tx))
  await redis.del(a, b)
})

test('O lock é exclusivo entre dois donos e a liberação confere o token', { skip }, async () => {
  const k = key('lock')
  const token = await redis.lock.tryLock(k, 30, 's')
  assert.ok(token && typeof token.value === 'string' && token.value.length > 0, 'deveria adquirir o lock')

  const segundo = await redis.lock.tryLock(k, 30, 's')
  assert.equal(segundo, null, 'outro dono não deve conseguir adquirir o mesmo lock')

  // Um token errado não pode liberar o lock de outro dono.
  await redis.lock.unlock(k, { ...token, value: 'token-errado' })
  assert.equal(await redis.lock.isHeldByMe(k), true, 'o lock continua sendo meu')

  await redis.lock.unlock(k, token)
  assert.equal(await redis.lock.isHeldByMe(k), false)

  const depois = await redis.lock.tryLock(k, 30, 's')
  assert.ok(depois, 'depois de liberar, outro dono consegue adquirir')
  await redis.lock.unlock(k, depois)
})

test('O watchdog renova o lock e a região crítica longa não o perde', { skip }, async () => {
  const k = key('lock-longo')
  const stop = redis.lock.startWatchdog()
  try {
    const token = await redis.lock.tryLock(k, 2, 's')
    assert.ok(token)
    // TTL de 2 s e espera de 3 s: sem renovação, o lock se perderia.
    await new Promise((r) => setTimeout(r, 3000))
    assert.equal(await redis.lock.isHeldByMe(k), true, 'o watchdog deveria ter renovado o lock')
    await redis.lock.unlock(k, token)
  } finally {
    stop()
  }
})

test('O prefixo de chaves isola as conexões', { skip }, async () => {
  const cfg = resolveConfig({
    connections: [{ name: 'prefixada', url: TEST_URL, keyPrefix: `${NAMESPACE}:prefixo:` }],
    codec: { value: 'string' },
  }, {})
  const registry = new RedisRegistry()
  registry.sync(cfg)
  const prefixed = registry.defaultService()
  await prefixed.start()
  await prefixed.set('chave', 'valor')
  // A chave real no Redis já carrega o prefixo.
  const crua = await redis.get(`${NAMESPACE}:prefixo:chave`)
  assert.equal(crua, 'valor')
  await prefixed.del('chave')
  await registry.dispose()
})

test('As ferramentas operam contra o Redis real', { skip }, async () => {
  const cfg = resolveConfig({ connections: [{ name: 'test', url: TEST_URL }] }, {})
  const registry = new RedisRegistry()
  registry.sync(cfg)
  const tools = buildRedisTools(registry, () => cfg)
  const byName = new Map(tools.map((t) => [t.name, t]))

  const listed = await byName.get('redis_list').execute({}, {})
  assert.equal(listed.connections.length, 1)
  assert.equal(listed.connections[0].ok, true)

  const k = key('ferramenta')
  const written = await byName.get('redis_set').execute({ key: k, value: '{"a":1}' }, {})
  assert.equal(written.ok, true)

  const read = await byName.get('redis_get').execute({ key: k }, {})
  assert.equal(read.value, '{"a":1}')
  assert.equal(read.exists, true)

  const scanned = await byName.get('redis_scan').execute({ match: `${NAMESPACE}:ferramenta` }, {})
  assert.deepEqual(scanned.keys, [k])
  assert.equal(scanned.truncated, false)

  const deleted = await byName.get('redis_del').execute({ keys: [k] }, {})
  assert.equal(deleted.deleted, 1)

  await registry.dispose()
})

test('O pool do Redis real mantém as conexões vivas e aquecidas', { skip }, async () => {
  const stats = redis.stats()
  assert.ok(stats.pool.total >= 1, `esperava ao menos 1 conexão viva, veio ${stats.pool.total}`)
  assert.ok(stats.executor.completed > 0)
})