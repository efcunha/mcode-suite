/**
 * Limpa as referencias ao host original nos comentarios do codigo.
 *
 * As entradas funcionais continuam: o prefixo de variavel de ambiente legado
 * (DSH_REDIS_PASSWORD_*, DSH_*) segue valendo como fallback e nao aparece
 * para o usuario.
 *
 * Uso: node scripts/clean-code-comments.mjs
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const replacements = [
  ['do DSH Harness', 'do host original'],
  ['do host DSH (Cordis)', 'do host original (Cordis)'],
  ['do DSH Harness (', 'do host original ('],
  ['do dsh-docker', 'do mcode-docker'],
  ['do dsh-redis', 'do mcode-redis'],
  ['do dsh-sql', 'do mcode-sql'],
  ['do dsh-code-security', 'do mcode-code-security'],
  ['dsh-docker/', 'mcode-docker/'],
  ['dsh-redis/', 'mcode-redis/'],
  ['dsh-sql/', 'mcode-sql/'],
  ['dsh-code-security/', 'mcode-code-security/'],
  ['do dsh-redis.', 'do mcode-redis.'],
  ['Fazer o DSH nativo', 'Fazer o painel nativo'],
  ['sem reiniciar o DSH', 'sem reiniciar o servidor'],
  ['reiniciar o DSH', 'reiniciar o servidor'],
  ['a referência viva { get() } do DSH >=0.1.7', 'a referencia viva { get() } do host >=0.1.7'],
  ['Prefixo legado do DSH Harness', 'Prefixo legado do host original'],
  ['Nome da variável de ambiente legada do DSH Harness', 'Nome da variável de ambiente legada do host original'],
  ['o DSH Harness usava', 'o host original usava'],
  ['as variáveis legadas DSH_DOCKER_*', 'as variáveis legadas DSH_DOCKER_*'],
  ['Preferem-se MCODESUITE_*', 'Preferem-se MCODESUITE_*'],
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
  const srcDir = path.join(root, 'packages', pkg, 'src')
  for await (const file of walk(srcDir)) {
    if (!file.endsWith('.ts')) continue
    const original = await fs.readFile(file, 'utf8')
    const linhas = original.split('\n')
    let mudou = false
    for (let i = 0; i < linhas.length; i += 1) {
      const texto = linhas[i]
      const inicio = texto.trimStart()
      // So comments: linhas de JSDoc, de comentario ou bloco de comentario.
      if (!inicio.startsWith('*') && !inicio.startsWith('//') && !inicio.startsWith('/*')) continue
      let novo = texto
      for (const [from, to] of replacements) {
        if (!novo.includes(from)) continue
        novo = novo.split(from).join(to)
      }
      if (novo !== texto) {
        linhas[i] = novo
        mudou = true
        count += 1
      }
    }
    if (mudou) {
      await fs.writeFile(file, linhas.join('\n'), 'utf8')
      changed += 1
    }
  }
}
console.log('arquivos alterados: ' + changed + ' | linhas: ' + count)
