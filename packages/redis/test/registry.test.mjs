import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RedisRegistry } from '../lib/registry.js'
import { resolveConfig } from '../lib/config.js'
import { buildRedisTools } from '../lib/tools.js'
import { FakeRedis } from './fakes/fake-redis.mjs'

/**
 * O registro precisa acompanhar a configuração viva: uma conexão adicionada, removida ou
 * alterada no painel tem que valer na chamada seguinte, sem reiniciar o DSH.
 */
function makeRegistry() {
  const store = new Map()
  const created = []
  const registry = new RedisRegistry({
    clientCtor: class extends FakeRedis {
      constructor(options = {}) {
        super({ ...options, __store: store })
        created.push(this)
      }
    },
  })
  return { registry, created }
}

test('Uma conexão adicionada à configuração passa a existir sem recriar o DSH', () => {
  const { registry } = makeRegistry()
  registry.sync(resolveConfig({ connections: [{ name: 'cache' }] }, {}))
  assert.deepEqual(registry.names(), ['cache'])

  const atualizado = resolveConfig({ connections: [{ name: 'cache' }, { name: 'fila' }] }, {})
  registry.sync(atualizado)
  assert.deepEqual(registry.names().sort(), ['cache', 'fila'])
  assert.ok(registry.get('fila'))
})

test('Uma conexão removida da configuração deixa de existir', () => {
  const { registry } = makeRegistry()
  registry.sync(resolveConfig({ connections: [{ name: 'cache' }, { name: 'fila' }] }, {}))
  assert.equal(registry.names().length, 2)

  registry.sync(resolveConfig({ connections: [{ name: 'cache' }] }, {}))
  assert.deepEqual(registry.names(), ['cache'])
  assert.throws(() => registry.get('fila'), /Nenhuma conexão Redis chamada/)
})

test('Uma conexão alterada tem o pool recriado, e as intocadas são preservadas', () => {
  const { registry } = makeRegistry()
  registry.sync(resolveConfig({ connections: [{ name: 'cache', host: 'a.internal' }, { name: 'fila', host: 'b.internal' }] }, {}))
  const servicoCache = registry.get('cache')
  const servicoFila = registry.get('fila')

  registry.sync(resolveConfig({ connections: [{ name: 'cache', host: 'novo.internal' }, { name: 'fila', host: 'b.internal' }] }, {}))

  assert.notEqual(registry.get('cache'), servicoCache, 'a conexão alterada deve ter um serviço novo')
  assert.equal(registry.get('fila'), servicoFila, 'a conexão intocada deve manter o mesmo serviço')
})

test('As ferramentas sincronizam o registro antes de emprestar um serviço', async () => {
  const { registry } = makeRegistry()
  let config = resolveConfig({ connections: [{ name: 'cache' }] }, {})
  const tools = buildRedisTools(registry, () => config)
  const byName = new Map(tools.map((t) => [t.name, t]))

  const antes = await byName.get('redis_list').execute({}, {})
  assert.equal(antes.connections.length, 1)

  // A configuração muda como o painel faria: o registro só percebe na chamada seguinte.
  config = resolveConfig({ connections: [{ name: 'cache' }, { name: 'fila' }] }, {})
  const depois = await byName.get('redis_list').execute({}, {})
  assert.equal(depois.connections.length, 2)
  assert.deepEqual(depois.connections.map((c) => c.name).sort(), ['cache', 'fila'])
})
