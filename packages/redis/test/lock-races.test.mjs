import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRedis } from '../lib/service.js'
import { resolveConfig } from '../lib/config.js'
import { LockRegistry } from '../lib/lock/registry.js'
import { WatchdogScheduler } from '../lib/lock/watchdog.js'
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

test('A liberação tira o lock do registro antes de falar com o Redis', async () => {
  // Se a entrada saísse do registro depois do script, a rotina de renovação poderia tirar um
  // retrato com a entrada presente, tentar renovar depois da liberação e concluir que o lock
  // foi perdido — disparando `onLost` numa liberação que deu certo.
  const { service } = makeService()
  const token = await service.lock.tryLock('recurso', 30, 's')
  assert.equal(service.lock.heldCount, 1)
  await service.lock.unlock('recurso', token)
  assert.equal(service.lock.heldCount, 0)
  await service.dispose()
})

test('Uma liberação normal não dispara o onLost', async () => {
  const { service } = makeService()
  let perdido = null
  const token = await service.lock.tryLock('recurso', 30, 's')
  // Liga o callback como o `withLock` faz.
  const entry = service.lock.registry.get(token.value)
  entry.onLost = (key) => { perdido = key }

  await service.lock.unlock('recurso', token)

  // A rotina de renewal passa depois da liberação: a entrada já saiu do registro, então o
  // watchdog não deve considerar o lock perdido.
  const watchdog = new WatchdogScheduler({
    registry: service.lock.registry,
    intervalMs: 1000,
    renewAheadMs: 10000,
    renew: async () => false,
  })
  await watchdog.tick()
  assert.equal(perdido, null, 'uma liberação bem-sucedida não pode ser reportada como lock perdido')
  await service.dispose()
})

test('A renovação não roda em toda passada quando o TTL é curto', async () => {
  const { service } = makeService({ lock: { defaultTtlMs: 5000, watchdogIntervalMs: 1000, renewAheadMs: 10000, releaseOnDispose: false } })
  const token = await service.lock.tryLock('recurso', 5, 's')
  const entry = service.lock.registry.get(token.value)
  // Com renewAheadMs maior que o TTL, a renovação precisa ser adiada para metade do TTL — senão
  // o lock de 5 s seria renovado a cada segundo e nunca expiraria.
  assert.ok(entry.nextRenewAt > Date.now() + 2000, 'a próxima renovação deve ficar no futuro, não colada')
  await service.dispose()
})

test('Uma renovação falha tira o lock do registro e avisa', async () => {
  const registry = new LockRegistry()
  const token = { key: 'recurso', value: 'abc', ttlMs: 30000, acquiredAt: 0 }
  registry.add({ key: 'recurso', encodedKey: 'recurso', token, ttlMs: 30000, nextRenewAt: 0 })
  let perdido = null
  registry.get('abc').onLost = (key) => { perdido = key }

  const watchdog = new WatchdogScheduler({
    registry,
    intervalMs: 1000,
    renewAheadMs: 10000,
    renew: async () => false,
  })
  await watchdog.tick()
  assert.equal(registry.size, 0)
  assert.equal(perdido, 'recurso')
})

test('Uma renovação que falha durante uma liberação não dispara o onLost', async () => {
  // O watchdog tira o retrato das entradas; se a liberação retire a entrada enquanto o retrato
  // está em voo, a renovação volta com "não é mais meu" — mas o lock foi liberado de propósito.
  const registry = new LockRegistry()
  const token = { key: 'recurso', value: 'abc', ttlMs: 30000, acquiredAt: 0 }
  registry.add({ key: 'recurso', encodedKey: 'recurso', token, ttlMs: 30000, nextRenewAt: 0 })
  let perdido = null
  registry.get('abc').onLost = (key) => { perdido = key }

  const watchdog = new WatchdogScheduler({
    registry,
    intervalMs: 1000,
    renewAheadMs: 10000,
    renew: async () => {
      // Simula a liberação concorrente: a entrada sai do registro durante a renovação.
      registry.remove('abc')
      return false
    },
  })
  await watchdog.tick()
  assert.equal(perdido, null, 'a entrada já tinha saído do registro: não é lock perdido')
})
