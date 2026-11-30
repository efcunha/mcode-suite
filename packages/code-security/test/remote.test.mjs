import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  shellQuote, buildRemoteScanArgv, parseRemoteManifest, resolveConfig, remoteScope,
} from '../lib/index.js'

const remote = {
  host: 'admin@86.48.21.112',
  command: ['sudo', '-n', 'stackctl', 'shell', '--'],
  container: 'cip-api',
  path: '/app/src',
  keyPath: '/home/u/.ssh/id_ed25519_contabo',
  port: 22,
  sshPath: '/usr/bin/ssh',
  sshOptions: [],
}

test('shellQuote: caracteres seguros não levam aspas, o resto usa aspas simples com escape das aspas internas', () => {
  assert.equal(shellQuote('podman'), 'podman')
  assert.equal(shellQuote('--all'), '--all')
  assert.equal(shellQuote(''), "''")
  assert.equal(shellQuote('echo A B'), "'echo A B'")
  assert.equal(shellQuote("it's"), "'it'\\''s'")
})

test('buildRemoteScanArgv: prefixo stackctl + podman exec + script de coleta em python3', () => {
  const argv = buildRemoteScanArgv(remote, {
    container: 'cip-api', path: '/app/src', maxFiles: 100, maxBytes: 1024, skip: ['node_modules', '.git'],
  })
  assert.equal(argv[0], '/usr/bin/ssh')
  assert.deepEqual(argv.slice(1, 3), ['-i', '/home/u/.ssh/id_ed25519_contabo'])
  assert.equal(argv[argv.length - 2], 'admin@86.48.21.112')
  const command = argv[argv.length - 1]
  assert.match(command, /^sudo -n stackctl shell -- podman exec cip-api python3 -c '/)
  // O caminho e os diretórios excluídos contêm apenas caracteres seguros, por isso não levam aspas, mas continuam sendo palavras independentes.
  assert.match(command, / \/app\/src 100 1024 node_modules,\.git$/)
})

test('buildRemoteScanArgv: o script é transmitido em base64, sem influência das aspas', () => {
  const argv = buildRemoteScanArgv(remote, { container: 'c', path: '/a', maxFiles: 1, maxBytes: 1, skip: [] })
  const command = argv[argv.length - 1]
  const encoded = command.match(/base64\.b64decode\("([A-Za-z0-9+/=]+)"\)/)[1]
  const script = Buffer.from(encoded, 'base64').toString('utf8')
  assert.match(script, /os\.walk\(root, followlinks=False\)/)
  assert.match(script, /json\.dumps/)
})

test('parseRemoteManifest: analisa o manifesto e descarta entradas malformadas', () => {
  const manifest = parseRemoteManifest(JSON.stringify({
    files: [{ path: 'a.py', text: 'x' }, { path: 1 }, { text: 'y' }, 'nope'],
    skipped: 3,
    truncated: true,
  }))
  assert.equal(manifest.files.length, 1)
  assert.deepEqual(manifest.files[0], { path: 'a.py', text: 'x' })
  assert.equal(manifest.skipped, 3)
  assert.equal(manifest.truncated, true)
})

test('parseRemoteManifest: saída inválida precisa gerar erro explícito', () => {
  assert.throws(() => parseRemoteManifest(''), /não retornou nada/)
  assert.throws(() => parseRemoteManifest('not json'), /não é um JSON válido/)
  assert.throws(() => parseRemoteManifest('[1,2]'), /não é um objeto JSON/)
})

test('resolveConfig: habilita a varredura remota depois de configurar remoteHost', () => {
  const cfg = resolveConfig({
    remoteHost: '86.48.21.112',
    remoteUser: 'admin',
    remoteKeyPath: '~/.ssh/id_ed25519_contabo',
    remoteContainer: 'cip-api',
    remotePath: '/app/src',
  })
  assert.equal(cfg.remote.host, 'admin@86.48.21.112')
  assert.equal(cfg.remote.container, 'cip-api')
  assert.equal(cfg.remote.path, '/app/src')
  assert.deepEqual(cfg.remote.command, ['sudo', '-n', 'stackctl', 'shell', '--'])
  assert.match(cfg.remote.keyPath, /id_ed25519_contabo$/)
})

test('resolveConfig: sem remoteHost o modo remoto não é habilitado', () => {
  assert.equal(resolveConfig({}).remote, undefined)
})

test('resolveConfig: erro quando remoteHost é configurado mas remoteContainer falta', () => {
  assert.throws(() => resolveConfig({ remoteHost: 'admin@vps' }), /remoteContainer/)
})

test('remoteScope: usa os valores da configuração por padrão e permite sobrescrever contêiner e caminho', () => {
  const cfg = resolveConfig({ remoteHost: 'admin@vps', remoteContainer: 'cip-api', remotePath: '/app/src' })
  assert.deepEqual(remoteScope(undefined, cfg), undefined)
  assert.deepEqual(remoteScope({}, cfg), { container: 'cip-api', path: '/app/src' })
  assert.deepEqual(remoteScope({ container: 'backend', path: '/app/app' }, cfg), { container: 'backend', path: '/app/app' })
})

test('remoteScope: rejeita nome de contêiner inválido, caminho fora do limite e parâmetros desconhecidos', () => {
  const cfg = resolveConfig({ remoteHost: 'admin@vps', remoteContainer: 'cip-api', remotePath: '/app/src' })
  assert.throws(() => remoteScope({ container: 'x; rm -rf /' }, cfg), /Nome de contêiner remoto inválido/)
  assert.throws(() => remoteScope({ path: '../etc' }, cfg), /caminho remoto deve ser absoluto/)
  assert.throws(() => remoteScope({ path: '/app/../../etc' }, cfg), /caminho remoto deve ser absoluto/)
  assert.throws(() => remoteScope({ nope: 1 }, cfg), /Parâmetros não suportados/)
  assert.throws(() => remoteScope({ container: 'c' }, resolveConfig({})), /não está configurada/)
})
