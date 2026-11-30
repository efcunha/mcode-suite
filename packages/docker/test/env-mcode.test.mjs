import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveConfig, resolveRemote } from '../lib/config.js'

test('MCODESUITE_DOCKER_PATH tem precedencia sobre DSH_DOCKER_PATH', () => {
  const env = { MCODESUITE_DOCKER_PATH: '/opt/mcode/docker', DSH_DOCKER_PATH: '/usr/local/bin/docker' }
  assert.equal(resolveConfig({}, env).dockerPath, '/opt/mcode/docker')
})

test('DSH_DOCKER_PATH continua valendo como fallback', () => {
  const env = { DSH_DOCKER_PATH: '/usr/local/bin/docker' }
  assert.equal(resolveConfig({}, env).dockerPath, '/usr/local/bin/docker')
})

test('as variaveis remotas aceitam o prefixo MCODESUITE_', () => {
  const env = {
    MCODESUITE_DOCKER_REMOTE_HOST: 'admin@86.48.21.112',
    MCODESUITE_DOCKER_REMOTE_KEY: '/home/deploy/.ssh/id_ed25519',
    MCODESUITE_DOCKER_REMOTE_BINARY: 'podman',
  }
  const remote = resolveRemote({}, env)
  assert.ok(remote)
  assert.equal(remote.host, 'admin@86.48.21.112')
  assert.equal(remote.binary, 'podman')
  assert.equal(remote.keyPath, '/home/deploy/.ssh/id_ed25519')
})

test('a configuracao explicita tem precedencia sobre o ambiente', () => {
  const env = { MCODESUITE_DOCKER_REMOTE_HOST: 'admin@exemplo.invalido' }
  const remote = resolveRemote({ remoteHost: 'admin@86.48.21.112' }, env)
  assert.equal(remote.host, 'admin@86.48.21.112')
})
