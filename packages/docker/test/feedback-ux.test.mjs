import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildDockerTools, dockerErrorHint, resolveConfig } from '../lib/index.js'

const cfg = resolveConfig({ timeoutMs: 30000 })

function makeRunner(results = []) {
  const calls = []
  return {
    calls,
    async run(argv, options) {
      calls.push({ argv: [...argv], timeoutMs: options?.timeoutMs ?? null })
      const preset = results.shift()
      return { exitCode: preset?.exitCode ?? 0, signal: null, stdout: preset?.stdout ?? '', stderr: preset?.stderr ?? '' }
    },
  }
}

test('dockerErrorHint: falhas comuns sempre dão um próximo passo', () => {
  assert.match(dockerErrorHint('Cannot connect to the Docker daemon at unix:///var/run/docker.sock'), /O daemon está inacessível/)
  assert.match(dockerErrorHint('permission denied while trying to connect to the Docker daemon socket'), /Permissão insuficiente/)
  assert.match(dockerErrorHint('bash: docker: command not found'), /dockerPath/)
  assert.match(dockerErrorHint('Error response from daemon: No such container: web1'), /docker_ps all=true/)
  assert.match(dockerErrorHint('Error response from daemon: Ports are not available: port is already allocated'), /Porta já está em uso/)
  assert.equal(dockerErrorHint('erro totalmente sem relação'), undefined)
})

test('docker_logs: com o daemon inacessível o erro traz um próximo passo executável', async () => {
  const tool = buildDockerTools(cfg, makeRunner([{ exitCode: 1, stderr: 'Cannot connect to the Docker daemon' }])).find((t) => t.name === 'docker_logs')
  await assert.rejects(() => tool.execute({ container: 'web' }), /O daemon está inacessível/)
})

test('docker_ps: lista vazia não mostra só o total de contêineres', async () => {
  const tool = buildDockerTools(cfg, makeRunner([{ stdout: '' }])).find((t) => t.name === 'docker_ps')
  const running = tool.output.render({}, await tool.execute({}))[0].text
  assert.match(running, /all=true/)
  const all = tool.output.render({}, await tool.execute({ all: true }))[0].text
  assert.match(all, /docker_images/)
})

test('docker_ps: a renderização traz a coluna de status original do docker', async () => {
  const runner = makeRunner([{ stdout: JSON.stringify({ ID: 'a1', Names: 'web', Image: 'nginx', Status: 'Up 3 minutes', State: 'running' }) + '\n' }])
  const ps = buildDockerTools(cfg, runner).find((t) => t.name === 'docker_ps')
  assert.match(ps.output.render({}, await ps.execute({}))[0].text, /Up 3 minutes/)
})

test('docker_logs: log vazio explica o motivo e o próximo passo', async () => {
  const tool = buildDockerTools(cfg, makeRunner([{ stdout: '' }])).find((t) => t.name === 'docker_logs')
  const text = tool.output.render({}, await tool.execute({ container: 'web', tail: 100 }))[0].text
  assert.match(text, /estão vazios/)
  assert.match(text, /docker_inspect/)
})

test('docker_health: quando falha, dá um próximo passo', async () => {
  const runner = { async run() { return { exitCode: 1, signal: null, stdout: '', stderr: 'Cannot connect to the Docker daemon' } } }
  const health = buildDockerTools(cfg, runner).find((t) => t.name === 'docker_health')
  const value = await health.execute({})
  const text = health.output.render({}, value)[0].text
  assert.match(text, /Auto-verificação do dsh-docker: problemas encontrados/)
  assert.match(text, /Próximo passo:/)
  assert.match(text, /docker_health de novo/)
})

test('docker_manage: depois de concluir, sugere conferir com docker_ps', async () => {
  const tool = buildDockerTools(cfg, makeRunner([{}])).find((t) => t.name === 'docker_manage')
  assert.match(tool.output.render({}, await tool.execute({ container: 'web', action: 'stop' }))[0].text, /docker_ps/)
})

test('docker_inspect: renderiza estado, horário de início e portas', async () => {
  const runner = makeRunner([{ stdout: JSON.stringify([{ Id: 'x'.repeat(20), Name: '/db', Config: { Image: 'postgres' }, State: { Status: 'running', Running: true, StartedAt: '2026-10-30T10:00:00Z' }, NetworkSettings: { Ports: [{ PublicPort: 5432, Type: 'tcp' }] } }]) }])
  const tool = buildDockerTools(cfg, runner).find((t) => t.name === 'docker_inspect')
  const text = tool.output.render({}, await tool.execute({ container: 'db' }))[0].text
  assert.match(text, /running/)
  assert.match(text, /2026-10-30T10:00:00Z/)
  assert.match(text, /5432\/tcp/)
})
