import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { apply } from '../lib/index.js'
import { gitOutput } from './git-output.mjs'

test('secure_diff preserves the subprocess service receiver', async (t) => {
  const stateDir = mkdtempSync(join(process.cwd(), '.subprocess-test-'))
  t.after(() => rmSync(stateDir, { recursive: true, force: true }))
  const definitions = new Map()
  const service = {
    internals: { calls: [] },
    spawn(spec) {
      this.internals.calls.push(spec)
      return {
        done: Promise.resolve({ exitCode: 0, signal: null }),
        collected: { stdout: { readFrom: () => ({ text: gitOutput(spec.argv, spec.cwd) }) } },
        terminate() {},
      }
    },
  }
  apply({
    subprocess: service,
    tools: { register(definition) { definitions.set(definition.name, definition); return () => {} } },
    on() {},
  }, { stateDir })
  const result = await definitions.get('secure_diff').execute({}, { signal: new AbortController().signal })
  assert.equal(result.passed, true)
  assert.equal(result.filesScanned, 0)
  // Uma varredura pode perguntar antes o formato de objeto do repositório (o
  // --attr-source precisa de um OID de árvore vazia), então procuramos a chamada
  // real de diff pelo subcomando, em vez de assumir que há só uma invocação.
  const diff = service.internals.calls.find(call => call.argv.includes('diff'))
  assert.ok(diff, 'must spawn git diff')
  const argv = diff.argv
  assert.equal(argv[0], 'git')
  assert.ok(argv.includes('core.fsmonitor=false'), argv.join(' '))
  assert.ok(argv.some(arg => arg.startsWith('--attr-source=')), argv.join(' '))
  assert.ok(argv.includes('--no-ext-diff') && argv.includes('--no-textconv'))
  assert.deepEqual(argv.slice(-2), ['HEAD', '--'])
})
