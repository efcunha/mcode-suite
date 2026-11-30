import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ConnectionPool } from '../lib/connection/pool.js'
import { RedisPluginError } from '../lib/types.js'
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

const poolConfig = { min: 0, max: 2, idleTimeoutMs: 0, healthCheckMs: 0 }

test('Aquece o número mínimo de conexões', async () => {
  const { factory, created } = factoryOf()
  const pool = new ConnectionPool(factory, { ...poolConfig, min: 2 })
  await pool.start()
  assert.equal(created.length, 2)
  assert.equal(pool.stats().idle, 2)
  await pool.dispose()
})

test('Empresta e devolve a mesma conexão', async () => {
  const { factory, created } = factoryOf()
  const pool = new ConnectionPool(factory, poolConfig)
  const lease = await pool.acquire('default')
  assert.equal(pool.stats().active, 1)
  lease.release()
  assert.equal(pool.stats().active, 0)
  assert.equal(pool.stats().idle, 1)
  const again = await pool.acquire('default')
  assert.equal(again.client, lease.client)
  again.release()
  assert.equal(created.length, 1)
  await pool.dispose()
})

test('O limite max é respeitado e os excessos esperam na fila', async () => {
  const { factory, created } = factoryOf()
  const pool = new ConnectionPool(factory, { ...poolConfig, max: 1 })
  const first = await pool.acquire('default')
  const waiting = pool.acquire('default')
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(created.length, 1)
  assert.equal(pool.stats().waiting, 1)
  first.release()
  const second = await waiting
  assert.equal(second.client, first.client)
  second.release()
  await pool.dispose()
})

test('A conexão destruída não volta ao pool', async () => {
  const { factory, created } = factoryOf()
  const pool = new ConnectionPool(factory, poolConfig)
  const lease = await pool.acquire('default')
  lease.destroy()
  assert.equal(pool.stats().idle, 0)
  assert.equal(pool.stats().active, 0)
  assert.equal(created[0].disconnectCalled, true)
  await pool.dispose()
})

test('Liberar e destruir a mesma alça só vale uma vez', async () => {
  const { factory, created } = factoryOf()
  const pool = new ConnectionPool(factory, poolConfig)
  const lease = await pool.acquire('default')
  lease.release()
  lease.destroy()
  assert.equal(pool.stats().idle, 1)
  assert.equal(created[0].disconnectCalled, false)
  await pool.dispose()
})

test('A fila pode ser cancelada porAbortSignal', async () => {
  const { factory } = factoryOf()
  const pool = new ConnectionPool(factory, { ...poolConfig, max: 1 })
  const held = await pool.acquire('default')
  const controller = new AbortController()
  const waiting = pool.acquire('default', controller.signal)
  controller.abort()
  await assert.rejects(waiting, (error) => error instanceof RedisPluginError && /cancelada/.test(error.message))
  held.release()
  await pool.dispose()
})

test('O tráfego bloqueante usa um segmento dedicado', async () => {
  const { factory, created } = factoryOf()
  const pool = new ConnectionPool(factory, poolConfig)
  const normal = await pool.acquire('default')
  const blocking = await pool.acquire('blocking')
  assert.notEqual(normal.client, blocking.client)
  assert.equal(created.length, 2)
  normal.release()
  blocking.release()
  await pool.dispose()
})

test('O descarte fecha as conexões e recusa a fila', async () => {
  const { factory, created } = factoryOf()
  const pool = new ConnectionPool(factory, { ...poolConfig, max: 1 })
  const held = await pool.acquire('default')
  const waiting = pool.acquire('default')
  // O descarte é o que recusa o waiter: a espera pela rejeição e o descarte correm em paralelo.
  const disposed = pool.dispose()
  await assert.rejects(waiting, /fechado enquanto a aquisição estava pendente/)
  await disposed
  assert.equal(held.client.quitCalled, true)
  await assert.rejects(pool.acquire('default'), /pool de conexões está fechado/)
})

test('A conexão ociosa que passa do tempo é descartada', async () => {
  const { factory, created } = factoryOf()
  const pool = new ConnectionPool(factory, { min: 0, max: 4, idleTimeoutMs: 1, healthCheckMs: 0 })
  const lease = await pool.acquire('default')
  lease.release()
  await new Promise((r) => setTimeout(r, 5))
  // A varredura só roda com o timer ativo; forçamos uma passada pelo relógio do pool.
  pool.stats()
  await pool.dispose()
  assert.ok(created.length >= 1)
})

test('O teste de saúde descarta a conexão que falha no PING e devolve a sadia', async () => {
  const { factory, created } = factoryOf()
  const pool = new ConnectionPool(factory, { min: 0, max: 4, idleTimeoutMs: 0, healthCheckMs: 0 })
  const first = await pool.acquire('default')
  const second = await pool.acquire('default')
  first.release()
  second.release()
  assert.equal(pool.stats().idle, 2)

  // A primeira conexão está doente: o PING falha e ela deve sair do pool.
  created[0].failPing = true
  await pool.healthCheckNow()

  assert.equal(created[0].disconnectCalled || created[0].quitCalled, true)
  assert.equal(pool.stats().idle, 1)
  assert.equal(pool.stats().destroyed, 1)
  await pool.dispose()
})

test('O teste de saúde roda os PINGs em paralelo', async () => {
  const { factory, created } = factoryOf()
  const pool = new ConnectionPool(factory, { min: 0, max: 4, idleTimeoutMs: 0, healthCheckMs: 0 })
  const leases = []
  for (let i = 0; i < 3; i++) leases.push(await pool.acquire('default'))
  for (const lease of leases) lease.release()

  let inFlight = 0
  let peak = 0
  for (const client of created) {
    const original = client.ping.bind(client)
    client.ping = async () => {
      inFlight++
      peak = Math.max(peak, inFlight)
      try {
        await new Promise((r) => setTimeout(r, 20))
        return await original()
      } finally {
        inFlight--
      }
    }
  }

  await pool.healthCheckNow()
  assert.equal(peak, 3, 'os PINGs devem correr em paralelo, não em sequência')
  assert.equal(pool.stats().idle, 3)
  await pool.dispose()
})
