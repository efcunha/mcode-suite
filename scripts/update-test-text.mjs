/**
 * Atualiza o texto dos testes que fixavam as mensagens antigas (com marca do DSH)
 * e limpa os prefixos temporarios que apareciam na saida.
 *
 * As assertions sobre o pacote '@stardustlc/dsh-updates' e sobre a variavel
 * legada DSH_SQL_PASSWORD_* sao mantidas: elas provam que a dependencia e o
 * fallback antigos nao voltaram.
 *
 * Uso: node scripts/update-test-text.mjs
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const replacements = [
  ['Auto-verificação do dsh-docker', 'Auto-verificação do Docker'],
  ['Autoverificação do dsh-code-security', 'Autoverificação da segurança de código'],
  ["'dsh-sql-", "'mcode-sql-"],
  ["'dsh-secure-health-", "'mcode-secure-health-"],
  ["'dsh-redis-teste:", "'mcode-redis-teste:"],
  ['o host DSH não suporta', 'o host não suporta'],
  ['catches DSH UNSUPPORTED_SCHEMA traps', 'catches UNSUPPORTED_SCHEMA traps'],
  ['strict DSH assertObjectJsonSchema', 'strict assertObjectJsonSchema'],
]

async function* walk(dir) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) yield* walk(full)
    else yield full
  }
}

let changed = 0
let count = 0
for (const pkg of ['sql', 'redis', 'docker', 'code-security']) {
  const testDir = path.join(root, 'packages', pkg, 'test')
  for await (const file of walk(testDir)) {
    if (!file.endsWith('.test.mjs')) continue
    let content = await fs.readFile(file, 'utf8')
    const before = content
    for (const [from, to] of replacements) {
      if (!content.includes(from)) continue
      const parts = content.split(from)
      count += parts.length - 1
      content = parts.join(to)
    }
    if (content !== before) {
      await fs.writeFile(file, content, 'utf8')
      changed += 1
    }
  }
}
console.log('arquivos alterados: ' + changed + ' | substituicoes: ' + count)
