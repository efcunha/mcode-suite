import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRedis } from '../lib/service.js'
import { resolveConfig } from '../lib/config.js'
import { WatchdogScheduler } from '../lib/lock/watchdog.js'
import { LockRegistry } from '../lib/lock/registry.js'
import { RedisPluginError } from '../lib/types.js'
import { FakeRedis } from './fakes/fake-redis.mjs'

function makeService(configOverrides = {}) {
  const cfg = resolveConfig({
    connections: [{ name: 'test' }],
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

test('O lock é adquirido uma única vez e bloqueia o segundo dono', async () => {
  const { service } = makeService()
  const token = await service.lock.tryLock('recurso', 30, 's')
  assert.ok(token !== null)
  const second = await service.lock.tryLock('recurso', 30, 's')
  assert.equal(second, null)
  assert.equal(service.lock.heldCount, 1)
  await service.dispose()
})

test('A liberação apaga a chave somente para o dono do token', async () => {
  const { service, store } = makeService()
  const token = await service.lock.tryLock('recurso', 30, 's')
  const wrong = { key: 'recurso', value: 'token-errado', ttlMs: 1000, acquiredAt: 0 }
  assert.equal(await service.lock.unlock('recurso', wrong), false)
  assert.ok(store.has('recurso'))
  assert.equal(await service.lock.unlock('recurso', token), true)
  assert.equal(store.has('recurso'), false)
  await service.dispose()
})

test('A renovação estende o TTL somente para o dono', async () => {
  const { service } = makeService()
  const token = await service.lock.tryLock('recurso', 30, 's')
  const wrong = { key: 'recurso', value: 'token-errado', ttlMs: 1000, acquiredAt: 0 }
  assert.equal(await service.lock.renew('recurso', wrong), false)
  assert.equal(await service.lock.renew('recurso', token), true)
  await service.dispose()
})

test('isHeldByMe confirma a posse do lock', async () => {
  const { service } = makeService()
  const token = await service.lock.tryLock('recurso', 30, 's')
  assert.equal(await service.lock.isHeldByMe('recurso', token), true)
  await service.lock.unlock('recurso', token)
  assert.equal(await service.lock.isHeldByMe('recurso', token), false)
  await service.dispose()
})

test('withLock libera o lock ao final, mesmo com exceção', async () => {
  const { service, store } = makeService()
  await service.lock.withLock('recurso', async () => {
    assert.ok(store.has('recurso'))
  })
  assert.equal(store.has('recurso'), false)

  await assert.rejects(service.lock.withLock('recurso', async () => {
    throw new Error('falha na região crítica')
  }), /falha na região crítica/)
  assert.equal(store.has('recurso'), false)
  await service.dispose()
})

test('withLock com retentativas adquire o lock assim que ele é liberado', async () => {
  const { service } = makeService()
  const token = await service.lock.tryLock('recurso', 30, 's')
  const pending = service.lock.withLock('recurso', async () => 'ok', {
    retryCount: 20,
    retryInterval: 5,
    ttl: 30_000,
    unit: 'ms',
  })
  await new Promise((r) => setTimeout(r, 20))
  await service.lock.unlock('recurso', token)
  assert.equal(await pending, 'ok')
  await service.dispose()
})

test('withLock recusa quando o lock está ocupado e não há retentativas', async () => {
  const { service } = makeService()
  await service.lock.tryLock('recurso', 30, 's')
  await assert.rejects(
    service.lock.withLock('recurso', async () => 'nunca'),
    (error) => error instanceof RedisPluginError && /Não foi possível adquirir o lock/.test(error.message),
  )
  await service.dispose()
})

test('A rotina de renovação renova o lock e o remove quando o lock é perdido', async () => {
  const registry = new LockRegistry()
  const renewed = []
  const lost = []
  const watchdog = new WatchdogScheduler({
    registry,
    intervalMs: 50,
    renewAheadMs: 10,
    renew: async (entry) => {
      if (entry.key === 'perdido') return false
      renewed.push(entry.key)
      return true
    },
  })
  registry.add({ key: 'ok', encodedKey: 'ok', token: { key: 'ok', value: 't1', ttlMs: 100, acquiredAt: 0 }, ttlMs: 100, nextRenewAt: 0 })
  registry.add({
    key: 'perdido',
    encodedKey: 'perdido',
    token: { key: 'perdido', value: 't2', ttlMs: 100, acquiredAt: 0 },
    ttlMs: 100,
    nextRenewAt: 0,
    onLost: (key) => lost.push(key),
  })
  await watchdog.tick()
  assert.deepEqual(renewed, ['ok'])
  assert.deepEqual(lost, ['perdido'])
  assert.equal(registry.size, 1)
})

test('A rotina de renovação respeita o momento da próxima renovação', async () => {
  const registry = new LockRegistry()
  let calls = 0
  const watchdog = new WatchdogScheduler({
    registry,
    intervalMs: 50,
    renewAheadMs: 10,
    renew: async () => { calls++; return true },
  })
  registry.add({
    key: 'k',
    encodedKey: 'k',
    token: { key: 'k', value: 't', ttlMs: 100, acquiredAt: 0 },
    ttlMs: 100,
    nextRenewAt: Date.now() + 10_000,
  })
  await watchdog.tick()
  assert.equal(calls, 0)
})

test('O descarte não libera os locks por padrão (o TTL expira)', async () => {
  const { service, store } = makeService()
  await service.lock.tryLock('recurso', 30, 's')
  await service.lock.dispose()
  assert.ok(store.has('recurso'))
  assert.equal(service.lock.heldCount, 0)
  await service.dispose()
})

test('Com releaseOnDispose, os locks retidos são liberados no descarte', async () => {
  const { service, store } = makeService({ lock: { releaseOnDispose: true } })
  await service.lock.tryLock('recurso', 30, 's')
  await service.lock.dispose()
  assert.equal(store.has('recurso'), false)
  await service.dispose()
})
