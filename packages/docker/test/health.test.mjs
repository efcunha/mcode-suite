import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildDockerTools, resolveConfig } from '../lib/index.js'

const cfg = resolveConfig({ timeoutMs: 30000 })

test('docker_health com o daemon acessível devolve ok=true', async () => {
  const runner = { async run() { return { exitCode: 0, signal: null, stdout: '27.1.1', stderr: '' } } }
  const health = buildDockerTools(cfg, runner, () => 'ask').find((t) => t.name === 'docker_health')
  const value = await health.execute({})
  assert.equal(value.ok, true)
  assert.match(String(value.checks[0].detail), /27\.1\.1/)
  const blocks = health.output.render({}, value)
  assert.match(blocks[0].text, /Auto-verificação do dsh-docker: tudo certo/)
})

test('docker_health com o daemon inacessível devolve ok=false e explica o motivo', async () => {
  const runner = { async run() { return { exitCode: 1, signal: null, stdout: '', stderr: 'Cannot connect to the Docker daemon' } } }
  const health = buildDockerTools(cfg, runner).find((t) => t.name === 'docker_health')
  const value = await health.execute({})
  assert.equal(value.ok, false)
  assert.match(String(value.checks[0].detail), /daemon|Docker|código de saída/i)
})

test('docker_health não engole o erro de cancelamento da chamada', async () => {
  const controller = new AbortController()
  const reason = new Error('caller cancelled health check')
  controller.abort(reason)
  const runner = { async run() { throw reason } }
  const health = buildDockerTools(cfg, runner).find((t) => t.name === 'docker_health')
  await assert.rejects(() => health.execute({}, { signal: controller.signal }), /caller cancelled/)
})
