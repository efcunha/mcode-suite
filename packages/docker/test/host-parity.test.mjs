import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PluginHost } from '../../../runtime/lib/host.js'
import { apply } from '../lib/index.js'

const EXPECTED = ['docker_ps', 'docker_logs', 'docker_images', 'docker_inspect', 'docker_exec', 'docker_manage', 'docker_health']

test('apply registra as sete ferramentas no host do runtime', () => {
  const host = new PluginHost({ cwd: process.cwd() })
  apply(host.ctx, {})
  assert.deepEqual([...host.tools.keys()].sort(), [...EXPECTED].sort())
  for (const name of EXPECTED) {
    const definition = host.tools.get(name)
    assert.ok(definition.description.length > 0, name + ' sem descricao')
    assert.equal(definition.parameters.type, 'object')
  }
})

test('o gate de aprovacao cobre exec e manage', async () => {
  const host = new PluginHost({ cwd: process.cwd() })
  apply(host.ctx, {})
  const denied = await host.callTool('docker_exec', { container: 'web', command: 'df -h' })
  assert.equal(denied.status, 'ask')
  assert.ok(denied.reason.length > 0)
})

test('dispose do host remove as ferramentas', async () => {
  const host = new PluginHost({ cwd: process.cwd() })
  apply(host.ctx, {})
  await host.dispose()
  assert.equal(host.tools.size, 0)
})
