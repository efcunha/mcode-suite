import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDockerTools, resolveConfig } from '../lib/index.js'

test('sem politica de aprovacao definida, o gate segue disponivel e avisa que a confirmacao acontece na conversa', async () => {
  const runner = { async run() { return { exitCode: 0, signal: null, stdout: 'test-server', stderr: '' } } }
  const health = buildDockerTools(resolveConfig({}), runner, () => 'unknown').find(tool => tool.name === 'docker_health')
  const value = await health.execute({}, { agent: { session: {} } })
  assert.equal(value.ok, true)
  const exec = value.checks.find(check => check.name === 'porta de aprovação de exec')
  assert.equal(exec.ok, true)
  assert.match(exec.detail, /confirmação é pedida antes da operação rodar/)
  assert.match(exec.detail, /conversa/)
  const manage = value.checks.find(check => check.name === 'porta de aprovação de manage')
  assert.equal(manage.ok, true)
  assert.doesNotMatch(health.output.render({}, value)[0].text, /never/)
})
