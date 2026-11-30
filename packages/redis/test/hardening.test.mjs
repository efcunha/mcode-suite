import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ConnectionPool } from '../lib/connection/pool.js'
import { buildRedisTools } from '../lib/tools.js'
import { resolveConfig } from '../lib/config.js'
import { RedisRegistry } from '../lib/registry.js'
import { FakeRedis } from './fakes/fake-redis.mjs'

function factoryOf(store = new Map()) {
  const created = []
  return {
    created,
    factory: {
      topology: 'standalone',
      create() {
        const client = new FakeRedis({ __store: store })
        created.push(client)
        return client
      },
    },
  }
}

test('O limite max vale para o pool inteiro, não para cada segmento', async () => {
  const { factory, created } = factoryOf()
  const pool = new ConnectionPool(factory, { min: 0, max: 2, idleTimeoutMs: 0, healthCheckMs: 0 })
  const a = await pool.acquire('default')
  const b = await pool.acquire('default')
  assert.equal(created.length, 2)

  // Com o pool no teto, um segmento dedicado (bloqueante) também espera: o limite é do pool
  // inteiro, e não de cada segmento. Sem isso, o pool abriria três vezes mais sockets.
  let granted = false
  const pending = pool.acquire('blocking').then((lease) => {
    granted = true
    return lease
  })
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(granted, false, 'a aquisição deveria esperar, com o pool no teto')
  assert.equal(created.length, 2, 'o pool inteiro não pode passar de max')
  assert.equal(pool.stats().waiting, 1)

  a.release()
  const c = await pending
  assert.equal(created.length, 2, 'a conexão liberada atendeu a fila, sem criar outra')
  b.release()
  c.release()
  await pool.dispose()
})

test('redis_incrby recusa um valor fracionário antes de chegar ao Redis', async () => {
  const registry = new RedisRegistry({ clientCtor: FakeRedis })
  const cfg = resolveConfig({ connections: [{ name: 'cache' }] }, {})
  registry.sync(cfg)
  const tools = buildRedisTools(registry, () => cfg)
  const incr = tools.find((t) => t.name === 'redis_incrby')
  await assert.rejects(
    incr.execute({ key: 'contador', amount: 1.5 }, {}),
    /inteiro/,
  )
  await registry.dispose()
})

test('redis_del recusa uma lista de chaves enorme', async () => {
  const registry = new RedisRegistry({ clientCtor: FakeRedis })
  const cfg = resolveConfig({ connections: [{ name: 'cache' }] }, {})
  registry.sync(cfg)
  const tools = buildRedisTools(registry, () => cfg)
  const del = tools.find((t) => t.name === 'redis_del')
  const keys = Array.from({ length: 1001 }, (_, i) => 'chave-' + i)
  await assert.rejects(del.execute({ keys }, {}), /limite por operação/)
  await registry.dispose()
})

test('A classificação das ferramentas é falha fechada para o que não é conhecido', async () => {
  const { redisToolKind, isRedisTool } = await import('../lib/tools.js')
  // Uma ferramenta do plugin que ninguém classificou é tratada como escrita.
  assert.equal(redisToolKind('redis_get'), 'read')
  assert.equal(redisToolKind('redis_set'), 'write')
  assert.equal(redisToolKind('redis_del'), 'destructive')
  assert.equal(redisToolKind('redis_lock'), 'lock')
  assert.equal(redisToolKind('redis_ferramenta_nova'), 'write')
  // Uma ferramenta de outra plugin não é do plugin: o gate não age sobre ela.
  assert.equal(isRedisTool('redis_get'), true)
  assert.equal(isRedisTool('sql_query'), false)
})
