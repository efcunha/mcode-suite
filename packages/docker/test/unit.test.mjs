import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  psArgs, logsArgs, inspectArgs, execArgs, manageArgs, imagesArgs, splitCommand,
  parsePsJson, parseInspectJson, parseImagesJson, resolveConfig, assertContainerRef,
} from '../lib/index.js'

test('psArgs: formato e filtro', () => {
  assert.deepEqual(psArgs('docker', false), ['docker', 'ps', '--format', 'json'])
  assert.deepEqual(psArgs('docker', true, 'web'), ['docker', 'ps', '--all', '--format', 'json', '--filter', 'name=web'])
})

test('logsArgs: limite de tail e follow', () => {
  assert.deepEqual(logsArgs('docker', 'web', 100, false), ['docker', 'logs', '--tail', '100', 'web'])
  assert.deepEqual(logsArgs('docker', 'web', 50, true), ['docker', 'logs', '--follow', '--tail', '50', 'web'])
})

test('imagesArgs: formato JSON e filtro de pendentes', () => {
  assert.deepEqual(imagesArgs('docker'), ['docker', 'images', '--format', 'json'])
  assert.deepEqual(imagesArgs('docker', true), ['docker', 'images', '--format', 'json', '--filter', 'dangling=true'])
})

test('inspect/exec/manage argv', () => {
  assert.deepEqual(inspectArgs('docker', 'web'), ['docker', 'inspect', 'web'])
  assert.deepEqual(execArgs('docker', 'web', ['ls', '-la']), ['docker', 'exec', 'web', 'ls', '-la'])
  assert.deepEqual(manageArgs('docker', 'rm', 'web'), ['docker', 'rm', '--force', 'web'])
  assert.deepEqual(manageArgs('docker', 'restart', 'web'), ['docker', 'restart', 'web'])
})

test('splitCommand: divisão por espaços em branco + aspas', () => {
  assert.deepEqual(splitCommand('ls -la /tmp'), ['ls', '-la', '/tmp'])
  assert.deepEqual(splitCommand("sh -c 'echo hi'"), ['sh', '-c', 'echo hi'])
  assert.deepEqual(splitCommand(''), [])
})

test('a análise do comando preserva argumentos vazios, aspas adjacentes e variáveis intactas, sem expandir', () => {
  assert.deepEqual(splitCommand(`printf "%s" '' "a b" pre"middle value"post '$HOME'`), ['printf', '%s', '', 'a b', 'premiddle valuepost', '$HOME'])
  assert.deepEqual(splitCommand(String.raw`echo a\ b "a\"b"`), ['echo', 'a b', 'a"b'])
  assert.throws(() => splitCommand('echo "unfinished'), /não foram fechadas/)
  assert.throws(() => splitCommand('echo trailing' + '\\'), /escape no final do comando está incompleto/)
})

test('parsePsJson: linhas JSON do docker ps', () => {
  const lines = [
    JSON.stringify({ ID: 'abc123', Names: 'web-1', Image: 'nginx:latest', Status: 'Up 3 hours', State: 'running' }),
    JSON.stringify({ ID: 'def456', Names: 'db-1', Image: 'postgres:16', Status: 'Exited (0)', State: 'exited' }),
  ].join('\n')
  const rows = parsePsJson(lines)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].name, 'web-1')
  assert.equal(rows[1].state, 'exited')
  assert.throws(() => parsePsJson(lines.replace('\n{', '\nnot-json\n{')), /docker ps na linha 2 não é um JSON válido/)
  assert.throws(() => parsePsJson('null'), /docker ps na linha 1 não é um objeto JSON/)
})

test('parseImagesJson: linhas JSON do docker images', () => {
  const output = JSON.stringify({ ID: 'sha256:abc', Repository: 'nginx', Tag: 'latest', Size: '188MB', CreatedSince: '2 days ago' }) + '\n'
  const rows = parseImagesJson(output)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].repository, 'nginx')
  assert.equal(rows[0].size, '188MB')
  assert.throws(() => parseImagesJson(output + 'bad-line\n'), /docker images na linha 2 não é um JSON válido/)
})

test('parseInspectJson: extração do resumo', () => {
  const inspect = JSON.stringify([{
    Id: 'abcdef1234567890',
    Name: '/web-1',
    Config: { Image: 'nginx:latest' },
    State: { Status: 'running', Running: true, StartedAt: '2026-08-14T00:00:00Z' },
    NetworkSettings: { Ports: [{ PublicPort: 8080, Type: 'tcp' }] },
  }])
  const info = parseInspectJson(inspect)
  assert.equal(info.id, 'abcdef123456')
  assert.equal(info.name, 'web-1')
  assert.equal(info.running, true)
  assert.deepEqual(info.ports, ['8080/tcp'])
})

test('resolveConfig: defaults e limites', () => {
  const cfg = resolveConfig({})
  assert.equal(cfg.dockerPath, 'docker')
  assert.equal(cfg.timeoutMs, 60000)
  assert.equal(cfg.execApproval, true)
  assert.equal(resolveConfig({ timeoutMs: 99999999 }).timeoutMs, 600000)
  assert.equal(cfg.execApproval, true)
  assert.equal(cfg.manageApproval, true)
  assert.equal(resolveConfig({ execApproval: false, manageApproval: false }).manageApproval, false)
  assert.throws(() => resolveConfig({ timeoutMs: -1 }), /timeoutMs/)
})

test('a variável de ambiente DSH_DOCKER_PATH é o fallback', () => {
  assert.equal(resolveConfig({}, { DSH_DOCKER_PATH: ' /usr/local/bin/docker ' }).dockerPath, '/usr/local/bin/docker')
  assert.equal(resolveConfig({ dockerPath: 'podman' }, { DSH_DOCKER_PATH: '/usr/bin/docker' }).dockerPath, 'podman')
})

test('assertContainerRef bloqueia injeção', () => {
  assert.equal(assertContainerRef('web-1'), 'web-1')
  assert.throws(() => assertContainerRef('x; rm -rf /'), /inválido/)
  assert.throws(() => assertContainerRef('-it'), /inválido/)
})
