import { test } from 'node:test'
import assert from 'node:assert/strict'
// O runner compila o runtime antes dos testes (runtime/lib), conforme PORTING.md.
import { PluginHost } from '../../../runtime/lib/host.js'
import { buildMcpTools } from '../../../runtime/lib/start.js'
import { apply } from '../lib/index.js'

const EXPECTED = [
  'secure_scan',
  'secure_diff',
  'secure_fix_verify',
  'secure_report',
  'secure_export',
  'secure_baseline',
  'secure_deps',
  'secure_policy_show',
  'secure_policy_set',
  'secure_health',
]

test('apply registra as dez ferramentas no host do runtime', () => {
  const host = new PluginHost({ cwd: process.cwd(), inject: 'absent' })
  apply(host.ctx, {})
  assert.deepEqual([...host.tools.keys()].sort(), [...EXPECTED].sort())
  for (const name of EXPECTED) {
    const definition = host.tools.get(name)
    assert.ok(definition.description.length > 0, name + ' sem descricao')
    assert.equal(definition.parameters.type, 'object')
  }
})

test('sem ctx.inject o painel de workspaces do DSH nao e' + ' criado', () => {
  const host = new PluginHost({ cwd: process.cwd(), inject: 'absent' })
  assert.equal(host.ctx.inject, undefined)
  apply(host.ctx, {})
  assert.equal(host.tools.size, EXPECTED.length)
})

test('o gate de aprovacao cobre policy_set, baseline e export com caminho', async () => {
  const host = new PluginHost({ cwd: process.cwd(), inject: 'absent' })
  apply(host.ctx, {})
  const policy = await host.callTool('secure_policy_set', { policy: '{}' })
  assert.equal(policy.status, 'ask')
  assert.ok(policy.reason.length > 0)
  const baseline = await host.callTool('secure_baseline', { reason: 'fixture' })
  assert.equal(baseline.status, 'ask')
  assert.ok(baseline.reason.length > 0)
  const exported = await host.callTool('secure_export', { format: 'sarif', path: 'report.sarif' })
  assert.equal(exported.status, 'ask')
  assert.ok(exported.reason.length > 0)
})

test('dispose do host remove as ferramentas', async () => {
  const host = new PluginHost({ cwd: process.cwd(), inject: 'absent' })
  apply(host.ctx, {})
  await host.dispose()
  assert.equal(host.tools.size, 0)
})

test('o gate do plugin pede confirmacao apenas em policy_set, baseline e export com caminho', async () => {
  const listeners = {}
  const ctx = {
    subprocess: { spawn: async () => ({}) },
    tools: { register: () => () => {} },
    on(event, listener) { listeners[event] = listener; return () => {} },
  }
  apply(ctx, {})
  const gate = listeners['tools/pre-execute']
  assert.equal(typeof gate, 'function')
  const allowed = { kind: 'allow' }
  for (const name of ['secure_policy_set', 'secure_baseline']) {
    const decision = await gate({ name, arguments: { reason: 'fixture' } }, async () => allowed)
    assert.equal(decision.kind, 'ask', name)
    assert.ok(decision.reason.length > 0)
  }
  const exportAsk = await gate({ name: 'secure_export', arguments: { path: 'report.sarif' } }, async () => allowed)
  assert.equal(exportAsk.kind, 'ask')
  const exportWithoutPath = await gate({ name: 'secure_export', arguments: {} }, async () => allowed)
  assert.deepEqual(exportWithoutPath, allowed)
  for (const name of ['secure_scan', 'secure_diff', 'secure_fix_verify', 'secure_report', 'secure_deps', 'secure_policy_show', 'secure_health']) {
    const decision = await gate({ name, arguments: {} }, async () => allowed)
    assert.deepEqual(decision, allowed, name)
  }
})

test('as ferramentas gated recebem o parametro confirm no schema MCP', () => {
  const host = new PluginHost({ cwd: process.cwd(), inject: 'absent' })
  apply(host.ctx, {})
  const gated = ['secure_policy_set', 'secure_baseline', 'secure_export']
  const tools = buildMcpTools(host.tools, new Set(gated))
  assert.equal(tools.length, EXPECTED.length)
  for (const tool of tools) {
    const properties = tool.inputSchema.properties ?? {}
    assert.equal(Object.hasOwn(properties, 'confirm'), gated.includes(tool.name), tool.name)
    assert.equal(tool.inputSchema.type, 'object', tool.name)
    assert.ok(tool.description.length > 0, tool.name)
  }
})
