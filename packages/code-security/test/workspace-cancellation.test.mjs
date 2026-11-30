import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildSecureTools, resolveConfig, scanPath, loadPolicy, normalizePolicy } from '../lib/index.js'
import { gitOutput } from './git-output.mjs'

test('a varredura, a política e o git diff usam o workspace da sessão atual; ao cancelar, nada é gravado no estado', async t => {
  const root = await mkdtemp(join(tmpdir(), 'secure-workspace-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const host = join(root, 'host'), workspace = join(root, 'workspace')
  await mkdir(host); await mkdir(workspace)
  await writeFile(join(workspace, 'bad.js'), 'eval(input)\n')
  let observed
  const tools = buildSecureTools(resolveConfig({}, host), host, { async run(argv, options) {
    observed = options; return { exitCode: 0, signal: null, stdout: gitOutput(argv, options.cwd), stderr: '' }
  } })
  const context = { agent: { session: { header: { cwd: workspace } } } }
  const scan = tools.find(tool => tool.name === 'secure_scan')
  const result = await scan.execute({}, context)
  assert.equal(result.counts.critical, 1)
  const before = await readFile(join(workspace, '.code-security/state.json'), 'utf8')
  await assert.rejects(readFile(join(host, '.code-security/state.json')), { code: 'ENOENT' })
  await tools.find(tool => tool.name === 'secure_diff').execute({}, context)
  assert.equal(observed.cwd, workspace)
  await assert.rejects(scan.execute({}, { ...context, signal: AbortSignal.abort(new Error('Cancelado pelo usuário')) }), /Cancelado pelo usuário/)
  // The completed diff may update state; cancellation must leave those bytes untouched.
  const saved = await readFile(join(workspace, '.code-security/state.json'), 'utf8')
  await assert.rejects(scan.execute({}, { ...context, signal: AbortSignal.abort(new Error('Cancelado pelo usuário')) }), /Cancelado pelo usuário/)
  assert.equal(await readFile(join(workspace, '.code-security/state.json'), 'utf8'), saved)
  assert.ok(before)
})

test('a varredura pula junções de diretório e links circulares, sem ler arquivos de fora do link', async t => {
  const root = await mkdtemp(join(tmpdir(), 'secure-links-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const workspace = join(root, 'project'), outside = join(root, 'outside')
  await mkdir(workspace); await mkdir(outside)
  await writeFile(join(workspace, 'safe.js'), 'const value = 1\n')
  await writeFile(join(outside, 'bad.js'), 'eval(input)\n')
  await symlink(outside, join(workspace, 'external'), process.platform === 'win32' ? 'junction' : 'dir')
  await symlink(workspace, join(workspace, 'loop'), process.platform === 'win32' ? 'junction' : 'dir')
  const result = await scanPath({ cwd: workspace, maxFiles: 20, maxFileBytes: 10000, policy: { version: 1, exclude: [], ignore: [] } })
  assert.equal(result.filesScanned, 1)
  assert.equal(result.filesSkipped, 2)
  assert.deepEqual(result.findings, [])
})

test('política corrompida e regra de ignorância vazia geram erro explícito, sem desativar as verificações em silêncio', async t => {
  const root = await mkdtemp(join(tmpdir(), 'secure-policy-invalid-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const file = join(root, '.code-security.json'), bytes = '{invalid'
  await writeFile(file, bytes)
  await assert.rejects(loadPolicy(root), /original foi preservado/)
  assert.equal(await readFile(file, 'utf8'), bytes)
  assert.throws(() => normalizePolicy({ ignore: [{}] }), /regra vazia/)
})
