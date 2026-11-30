/**
 * Roda a suite de testes de cada plugin contra o runtime compartilhado.
 *
 * 1. compila o runtime e cada plugin (tsc) para lib/
 * 2. roda node --test nos testes de cada pacote
 *
 * Os testes que dependiam do host original usam o simulador do runtime; os que
 * exercitam apenas o painel web do host original sao ignorados (sem equivalente aqui).
 *
 * Uso: node scripts/run-tests.mjs [pacote...]
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const all = ['sql', 'redis', 'docker', 'code-security']
const selected = process.argv.slice(2).filter((value) => all.includes(value))
const packages = selected.length > 0 ? selected : all

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' })
  return result.status ?? 1
}

console.log('== compilando runtime ==')
if (run('npx', ['tsc', '-p', path.join(root, 'runtime', 'tsconfig.json')], root) !== 0) {
  console.error('falha ao compilar o runtime')
  process.exit(1)
}

let failed = 0
for (const pkg of packages) {
  const pkgDir = path.join(root, 'packages', pkg)
  console.log('\n== ' + pkg + ' ==')
  if (run('npx', ['tsc', '-p', path.join(pkgDir, 'tsconfig.json')], root) !== 0) {
    failed += 1
    console.error(pkg + ': falha na compilacao')
    continue
  }
  const testDir = path.join(pkgDir, 'test')
  const files = fs.existsSync(testDir)
    ? fs.readdirSync(testDir).filter((name) => name.endsWith('.test.mjs')).map((name) => path.join('test', name))
    : []
  if (files.length === 0) {
    console.log(pkg + ': sem testes')
    continue
  }
  const status = run('node', ['--test', ...files], pkgDir)
  if (status !== 0) failed += 1
}

console.log('\n' + (failed === 0 ? 'RESULTADO: verde' : 'RESULTADO: ' + failed + ' pacote(s) com falha'))
process.exit(failed === 0 ? 0 : 1)
