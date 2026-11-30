import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PluginHost } from '../../../runtime/lib/host.js'
import { buildMcpTools } from '../../../runtime/lib/start.js'
import { apply } from '../lib/index.js'
import { redisToolKind } from '../lib/tools.js'

/**
 * Paridade com o host do MiniMax Code.
 *
 * O runtime compartilhado simula o host do DSH Harness: o apply() do plugin e' chamado tal e
 * qual e as ferramentas registradas viram ferramentas MCP. Aqui o apply() roda no PluginHost de
 * verdade (runtime/src/host.ts, compilado pelo runner em runtime/lib) e o resultado e' conferido.
 *
 * `pool: { min: 0 }` mantem o plugin sem abrir conexoes: nenhum cliente e' criado, e o teste
 * nao depende de rede nem de um Redis de verdade.
 */

const EXPECTED_TOOLS = [
  'redis_list',
  'redis_get',
  'redis_set',
  'redis_del',
  'redis_scan',
  'redis_exists',
  'redis_ttl',
  'redis_type',
  'redis_hgetall',
  'redis_hset',
  'redis_incrby',
  'redis_lock',
  'redis_unlock',
]

const CONFIG = { connections: [{ name: 'test' }], pool: { min: 0 } }

async function withHost(fn) {
  const host = new PluginHost({ config: CONFIG })
  try {
    apply(host.ctx, CONFIG)
    await fn(host)
  } finally {
    await host.dispose()
  }
}

test('o apply registra as treze ferramentas no host do runtime', async () => {
  await withHost((host) => {
    assert.equal(host.tools.size, 13)
    assert.deepEqual([...host.tools.keys()].sort(), [...EXPECTED_TOOLS].sort())
  })
})

test('cada ferramenta tem descricao nao vazia e schema do tipo object', async () => {
  await withHost((host) => {
    for (const [name, definition] of host.tools) {
      assert.equal(typeof definition.description, 'string', name)
      assert.ok(definition.description.trim().length > 0, name + ' sem descricao')
      assert.equal(definition.parameters.type, 'object', name)
      assert.equal(typeof definition.parameters.properties, 'object', name)
      assert.equal(typeof definition.execute, 'function', name)
    }
  })
})

test('o adaptador MCP expoe as mesmas treze ferramentas', async () => {
  await withHost((host) => {
    const mcpTools = buildMcpTools(host.tools, new Set())
    assert.equal(mcpTools.length, 13)
    for (const tool of mcpTools) {
      assert.equal(tool.inputSchema.type, 'object', tool.name)
      assert.ok(tool.description.trim().length > 0, tool.name)
    }
  })
})

test('a classificacao do plugin separa leitura de escrita no schema MCP', async () => {
  await withHost((host) => {
    // A mesma regra do mcp.ts: tudo que nao e' leitura pode pedir confirmacao.
    const gated = [...host.tools.keys()].filter((name) => redisToolKind(name) !== 'read')
    assert.deepEqual(
      gated.sort(),
      ['redis_del', 'redis_hset', 'redis_incrby', 'redis_lock', 'redis_set', 'redis_unlock'].sort(),
    )
    const mcpTools = buildMcpTools(host.tools, new Set(gated))
    for (const tool of mcpTools) {
      const kind = redisToolKind(tool.name)
      if (kind === 'read') {
        assert.equal(Object.hasOwn(tool.inputSchema.properties, 'confirm'), false, tool.name)
      } else {
        assert.equal(tool.inputSchema.properties.confirm?.type, 'boolean', tool.name)
      }
    }
  })
})

test('o host simulado nega a escrita destrutiva bloqueada por configuracao', async () => {
  const host = new PluginHost({ config: CONFIG })
  try {
    apply(host.ctx, CONFIG)
    const denied = await host.callTool('redis_del', { keys: ['k'] })
    assert.equal(denied.status, 'deny')
    assert.match(denied.reason ?? '', /destrutiva/)
  } finally {
    await host.dispose()
  }
})
