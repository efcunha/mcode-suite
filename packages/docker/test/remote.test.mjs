import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  shellQuote, buildRemoteCommand, buildSshArgv, resolveConfig,
  parsePsJson, parseImagesJson, formatBytes, relativeTime,
} from '../lib/index.js'

const remote = {
  host: 'admin@86.48.21.112',
  binary: 'podman',
  command: ['sudo', '-n', 'stackctl', 'shell', '--'],
  keyPath: '/home/u/.ssh/id_ed25519_contabo',
  port: 22,
  sshPath: '/usr/bin/ssh',
  sshOptions: [],
}

test('shellQuote: caracteres seguros ficam sem aspas, o resto vai entre aspas simples com escape das internas', () => {
  assert.equal(shellQuote('podman'), 'podman')
  assert.equal(shellQuote('name=postgres'), 'name=postgres')
  assert.equal(shellQuote('--all'), '--all')
  assert.equal(shellQuote(''), "''")
  assert.equal(shellQuote('echo A B'), "'echo A B'")
  assert.equal(shellQuote("it's"), "'it'\\''s'")
  assert.equal(shellQuote('{{.Server.Version}}'), "'{{.Server.Version}}'")
})

test('buildRemoteCommand: prefixo remoto + remoteBinary substituindo o argv[0] local', () => {
  assert.equal(
    buildRemoteCommand(remote, ['docker', 'ps', '--format', 'json']),
    'sudo -n stackctl shell -- podman ps --format json',
  )
  assert.equal(
    buildRemoteCommand(remote, ['docker', 'exec', 'web', 'sh', '-c', 'echo A B']),
    "sudo -n stackctl shell -- podman exec web sh -c 'echo A B'",
  )
  assert.equal(
    buildRemoteCommand(remote, ['docker', 'version', '--format', '{{.Server.Version}}']),
    "sudo -n stackctl shell -- podman version --format '{{.Server.Version}}'",
  )
})

test('buildSshArgv: chave privada, opções sem interação e o comando remoto inteiro', () => {
  const argv = buildSshArgv(remote, ['docker', 'ps'])
  assert.equal(argv[0], '/usr/bin/ssh')
  assert.deepEqual(argv.slice(1, 3), ['-i', '/home/u/.ssh/id_ed25519_contabo'])
  assert.ok(argv.includes('BatchMode=yes'))
  assert.ok(argv.includes('StrictHostKeyChecking=accept-new'))
  assert.equal(argv[argv.length - 2], 'admin@86.48.21.112')
  assert.equal(argv[argv.length - 1], 'sudo -n stackctl shell -- podman ps')
})

test('buildSshArgv: porta customizada e opções extras', () => {
  const argv = buildSshArgv({ ...remote, port: 2222, sshOptions: ['ServerAliveInterval=30'] }, ['docker', 'ps'])
  assert.ok(argv.includes('-p'))
  assert.ok(argv.includes('2222'))
  assert.ok(argv.includes('ServerAliveInterval=30'))
})

test('resolveConfig: no modo remote resolve host, usuário, engine e prefixo de comando', () => {
  const cfg = resolveConfig({
    remote: true,
    remoteHost: '86.48.21.112',
    remoteUser: 'admin',
    remoteKeyPath: '~/.ssh/id_ed25519_contabo',
  })
  assert.equal(cfg.remote.host, 'admin@86.48.21.112')
  assert.equal(cfg.remote.binary, 'podman')
  assert.deepEqual(cfg.remote.command, ['sudo', '-n', 'stackctl', 'shell', '--'])
  assert.match(cfg.remote.keyPath, /id_ed25519_contabo$/)
  assert.equal(cfg.remote.port, 22)
})

test('resolveConfig: com @ no host não concatena remoteUser; o modo local não habilita remote', () => {
  assert.equal(resolveConfig({ remote: true, remoteHost: 'admin@86.48.21.112', remoteUser: 'root' }).remote.host, 'admin@86.48.21.112')
  assert.equal(resolveConfig({}).remote, undefined)
  assert.equal(resolveConfig({ remote: false, remoteHost: '86.48.21.112' }).remote, undefined)
})

test('resolveConfig: com remote habilitado e sem host, dá erro', () => {
  assert.throws(() => resolveConfig({ remote: true }), /remoteHost/)
  assert.throws(() => resolveConfig({ remote: true, remoteHost: 'h', remotePort: 0 }), /remotePort/)
})

test('resolveConfig: fallback por variável de ambiente', () => {
  const cfg = resolveConfig({}, { DSH_DOCKER_REMOTE_HOST: 'admin@vps.local', DSH_DOCKER_REMOTE_BINARY: 'podman' })
  assert.equal(cfg.remote.host, 'admin@vps.local')
  assert.equal(cfg.remote.binary, 'podman')
})

test('parsePsJson: compatível com o array JSON e o array Names do Podman', () => {
  const text = JSON.stringify([
    { Id: 'aaa', Names: ['postgres'], Image: 'docker.io/library/postgres:16', State: 'running', Status: 'Up 2 weeks (healthy)' },
    { Id: 'bbb', Names: ['redis'], Image: 'docker.io/library/redis:7', State: 'exited', Status: 'Exited (0) 3 days ago' },
  ])
  const rows = parsePsJson(text)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].id, 'aaa')
  assert.equal(rows[0].name, 'postgres')
  assert.equal(rows[0].state, 'running')
  assert.equal(rows[0].status, 'Up 2 weeks (healthy)')
  assert.equal(rows[1].name, 'redis')
})

test('parsePsJson: array vazio do Podman e linhas JSON do Docker', () => {
  assert.deepEqual(parsePsJson('[]'), [])
  const lines = JSON.stringify({ ID: 'abc123', Names: 'web-1', Image: 'nginx:latest', Status: 'Up 3 hours', State: 'running' })
  assert.equal(parsePsJson(lines)[0].name, 'web-1')
})

test('parseImagesJson: compatível com Size numérico e Created epoch do Podman', () => {
  const text = JSON.stringify([
    { Id: 'sha256:abc', Repository: 'docker.io/library/postgres', Tag: '16', Size: 2887135412, Created: 1795976370, CreatedAt: '2026-11-29T18:19:30Z' },
  ])
  const rows = parseImagesJson(text)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].repository, 'docker.io/library/postgres')
  assert.equal(rows[0].size, '2.887GB')
  assert.match(rows[0].createdSince, /ago$/)
})

test('formatBytes e relativeTime: no mesmo estilo legível do Docker', () => {
  assert.equal(formatBytes(0), '0B')
  assert.equal(formatBytes(999), '999B')
  assert.equal(formatBytes(188 * 1024 * 1024), '197MB')
  assert.equal(formatBytes(2887135412), '2.887GB')
  assert.equal(relativeTime(Date.now() - 90 * 1000), '2 minutes ago')
  assert.equal(relativeTime(Date.now() - 3600 * 1000), '1 hour ago')
})
