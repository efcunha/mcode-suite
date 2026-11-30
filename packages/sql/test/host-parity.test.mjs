import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PluginHost } from '../../../runtime/lib/host.js'
import { apply } from '../lib/index.js'
import { provideApprovalFallback } from '../lib/approval.js'

const EXPECTED = ['sql_list', 'sql_query', 'sql_exec', 'sql_schema', 'sql_stats', 'sql_health']

/** Host do runtime com o mesmo fallback de aprovacao usado pelo ponto de entrada MCP (src/mcp.ts). */
function hostWithPlugin() {
  const host = new PluginHost({ cwd: process.cwd() })
  provideApprovalFallback(host.ctx)
  apply(host.ctx, {})
  return host
}

test('apply registra as seis ferramentas no host do runtime', () => {
  const host = hostWithPlugin()
  assert.deepEqual([...host.tools.keys()].sort(), [...EXPECTED].sort())
  for (const name of EXPECTED) {
    const definition = host.tools.get(name)
    assert.ok(definition.description.length > 0, name + ' sem descricao')
    assert.equal(definition.parameters.type, 'object')
    assert.ok(definition.parameters.properties !== undefined, name + ' sem propriedades')
  }
})

test('as ferramentas MCP recebem inputSchema do tipo object', () => {
  const host = hostWithPlugin()
  for (const name of EXPECTED) {
    const definition = host.tools.get(name)
    assert.equal(definition.parameters.type, 'object')
    assert.equal(typeof definition.output.render, 'function')
  }
})

test('o gate de aprovacao pede confirmacao apenas no sql_exec', async () => {
  const host = hostWithPlugin()
  const asked = await host.callTool('sql_exec', { sql: 'DELETE FROM items' })
  assert.equal(asked.status, 'ask')
  assert.ok(asked.reason.length > 0)
  assert.match(asked.reason, /Conexão de destino: default/)

  const read = await host.callTool('sql_query', { sql: 'SELECT 1' })
  assert.equal(read.status, 'ok')
})

test('o sql_exec em modo somente leitura é negado na porta de entrada', async () => {
  const host = new PluginHost({ cwd: process.cwd() })
  provideApprovalFallback(host.ctx)
  apply(host.ctx, { readOnly: true })
  const denied = await host.callTool('sql_exec', { sql: 'DELETE FROM items' })
  assert.equal(denied.status, 'deny')
  assert.match(denied.reason, /readOnly=true/)
})

test('dispose do host remove as ferramentas', async () => {
  const host = hostWithPlugin()
  await host.dispose()
  assert.equal(host.tools.size, 0)
})
