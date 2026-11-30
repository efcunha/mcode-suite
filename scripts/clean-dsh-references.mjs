/**
 * Remove as referencias ao DSH Harness do texto que chega ao usuario.
 *
 * Alvo: as ferramentas (descricao e mensagens), os rotulos de log, os
 * manifestos do pacote MiniMax, o descritor do servidor MCP e as Skills.
 * Nao mexe em identificadores de protocolo do painel web do DSH (rotas
 * /api/dsh-* e cabecalhos x-dsh-*): esse painel nao existe no MiniMax Code
 * e o codigo fica inerte.
 *
 * Uso: node scripts/clean-dsh-references.mjs
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const packages = ['sql', 'redis', 'docker', 'code-security']

/** Texto visivel ao usuario: descricao de ferramenta, mensagem de erro, rotulo de log. */
const visible = [
  ['Auto-verificacao do dsh-docker', 'Auto-verificacao do Docker'],
  ['Autoverificacao do dsh-code-security', 'Autoverificacao da seguranca de codigo'],
  ['Auto-verificacao do dsh-docker', 'Auto-verificacao do Docker'],
  ['As ferramentas registradas do dsh-redis nao batem', 'As ferramentas registradas do Redis nao batem'],
  ['Verifique o servico de aprovacao do DSH ou defina', 'Verifique a politica de aprovacao do host ou defina'],
  ['Execute esta acao a partir da pagina de configuracoes do DSH atual.', 'Execute esta acao a partir da pagina de configuracoes atual.'],
  ["'dsh-redis: settings provider'", "'redis: settings provider'"],
  ["'dsh-redis: settings.configure'", "'redis: settings.configure'"],
  ["'dsh-redis: api route'", "'redis: api route'"],
  ["'dsh-redis: settings route'", "'redis: settings route'"],
  ["'dsh-sql: settings provider'", "'sql: settings provider'"],
  ["'dsh-sql: settings.configure'", "'sql: settings.configure'"],
  ["'dsh-sql: api route'", "'sql: api route'"],
  ["'dsh-sql: settings route'", "'sql: settings route'"],
  ['dsh-code-security-review', 'code-security-review'],
]

/** Comentarios e nomes de modulo. */
const internal = [
  ['@module dsh-sql', '@module mcode-sql'],
  ['@module dsh-redis', '@module mcode-redis'],
  ['@module dsh-docker', '@module mcode-docker'],
  ['@module dsh-code-security', '@module mcode-code-security'],
  ['dsh-sql/', 'mcode-sql/'],
  ['dsh-redis/', 'mcode-redis/'],
  ['dsh-docker/', 'mcode-docker/'],
  ['dsh-code-security/', 'mcode-code-security/'],
]

/** Textos com acento: aplicados sobre o arquivo original, nao sobre a versao sem acento. */
const accented = [
  ['Auto-verificação do dsh-docker', 'Auto-verificação do Docker'],
  ['Autoverificação do dsh-code-security', 'Autoverificação da segurança de código'],
  ['As ferramentas registradas do dsh-redis não batem', 'As ferramentas registradas do Redis não batem'],
  ['Verifique o serviço de aprovação do DSH ou defina', 'Verifique a política de aprovação do host ou defina'],
  ['Execute esta ação a partir da página de configurações do DSH atual.', 'Execute esta ação a partir da página de configurações atual.'],
]

async function* walk(dir) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) yield* walk(full)
    else yield full
  }
}

let changed = 0
let replacements = 0
for (const pkg of packages) {
  const srcDir = path.join(root, 'packages', pkg, 'src')
  for await (const file of walk(srcDir)) {
    if (!file.endsWith('.ts')) continue
    let content = await fs.readFile(file, 'utf8')
    const before = content
    for (const [from, to] of [...accented, ...visible, ...internal]) {
      if (!content.includes(from)) continue
      const parts = content.split(from)
      replacements += parts.length - 1
      content = parts.join(to)
    }
    if (content !== before) {
      await fs.writeFile(file, content, 'utf8')
      changed += 1
    }
  }
}
console.log('arquivos alterados: ' + changed + ' | substituicoes: ' + replacements)
