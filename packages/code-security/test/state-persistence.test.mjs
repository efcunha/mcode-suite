import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { dirname, join, relative, isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadState, saveState, saveBaseline } from '../lib/state.js'
import lockfile from 'proper-lockfile'

const root = dirname(fileURLToPath(import.meta.url))
const counts = { critical: 0, high: 0, medium: 0, low: 0 }
const entry = i => ({ mode: 'scan', target: 'workspace-' + i, time: new Date().toISOString(), filesScanned: 1, findings: [], fingerprints: [], counts })
async function fixture(t) {
  const dir = await mkdtemp(join(root, '.state-'))
  t.after(async () => { const rel = relative(root, dir); assert.ok(rel && !rel.startsWith('..') && !isAbsolute(rel)); await rm(dir, { recursive: true, force: true }) })
  return join(dir, 'state')
}
test('varreduras concorrentes e gravação da linha de base não perdem histórico nem linha de base', async t => {
  const dir = await fixture(t), baseline = { time: new Date().toISOString(), target: '.', reason: 'fixture', findings: [], fingerprints: [], counts }
  await Promise.all([...Array.from({ length: 12 }, (_, i) => saveState(dir, entry(i))), saveBaseline(dir, baseline)])
  const state = await loadState(dir)
  assert.equal(state.history.length, 12)
  assert.equal(new Set(state.history.map(item => item.target)).size, 12)
  assert.deepEqual(state.baseline, baseline)
})
test('registro corrompido não é sobrescrito por uma varredura ou pela linha de base', async t => {
  const dir = await fixture(t); await mkdir(dir, { recursive: true })
  for (const bytes of ['{broken', '{"history":"not an array","last":null}', '{"history":[{"findings":[]}],"last":null}']) {
    await writeFile(join(dir, 'state.json'), bytes)
    await assert.rejects(saveState(dir, entry(1)), /original foi preservado/)
    await assert.rejects(saveBaseline(dir, { time: '', target: '.', reason: '', findings: [], fingerprints: [], counts }), /original foi preservado/)
    assert.equal(await readFile(join(dir, 'state.json'), 'utf8'), bytes)
  }
})

test('state loading rejects an external file substituted after metadata validation', async t => {
  const dir = await fixture(t)
  await saveState(dir, entry(1))
  const file = join(dir, 'state.json'), outside = join(dir, 'outside.json')
  const before = await readFile(file, 'utf8')
  await writeFile(outside, JSON.stringify({ last: null, history: [], baseline: null }))
  const original = fs.open
  let replaced = false
  fs.open = async function (name, ...args) {
    if (!replaced && resolve(String(name)) === resolve(file)) {
      replaced = true
      await fs.rename(file, file + '.checked')
      if (process.platform === 'win32') await fs.link(outside, file)
      else await fs.symlink(outside, file)
    }
    return original.apply(this, [name, ...args])
  }
  try {
    await assert.rejects(loadState(dir), /Não foi possível ler/)
    assert.equal(replaced, true)
    assert.equal(await readFile(file + '.checked', 'utf8'), before)
  } finally {
    fs.open = original
  }
})

test('cancelar enquanto espera outro escritor não anexa histórico nem sobrescreve o registro original', async t => {
  const dir = await fixture(t); await saveState(dir, entry(1))
  const before = await readFile(join(dir, 'state.json'), 'utf8'), unlock = await lockfile.lock(dir)
  const controller = new AbortController(), pending = saveState(dir, entry(2), controller.signal)
  const rejection = assert.rejects(pending, /cancel waiting writer/)
  controller.abort(new Error('cancel waiting writer')); await unlock(); await rejection
  assert.equal(await readFile(join(dir, 'state.json'), 'utf8'), before)
})
