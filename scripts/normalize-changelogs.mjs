/**
 * Normaliza os changelogs dos pacotes: os nomes do ambiente de origem saem do
 * texto e viram referencias neutras, mantendo o historico de versoes.
 *
 * O mesmo vale nas duas linguagens, entao o par pt-BR/en continua consistente.
 *
 * Uso: node scripts/normalize-changelogs.mjs
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const packages = ['sql', 'redis', 'docker', 'code-security']

const regras = {
  pt: [
    ['DeepSeek Harness', 'o host original'],
    ['do Harness', 'do host'],
    ['Harness', 'host'],
    ['dsh-sql', 'mcode-sql'],
    ['dsh-redis', 'mcode-redis'],
    ['dsh-docker', 'mcode-docker'],
    ['dsh-code-security', 'mcode-code-security'],
    ['@stardustlc/dsh-updates', 'a biblioteca compartilhada de atualizacoes'],
  ],
  en: [
    ['DeepSeek Harness', 'the original host'],
    ['the Harness', 'the host'],
    ['Harness', 'host'],
    ['dsh-sql', 'mcode-sql'],
    ['dsh-redis', 'mcode-redis'],
    ['dsh-docker', 'mcode-docker'],
    ['dsh-code-security', 'mcode-code-security'],
    ['@stardustlc/dsh-updates', 'the shared update library'],
  ],
}

let total = 0
for (const pkg of packages) {
  for (const [idioma, arquivo] of [['pt', 'CHANGELOG.md'], ['en', 'CHANGELOG.en.md']]) {
    const caminho = path.join(root, 'packages', pkg, arquivo)
    let conteudo
    try {
      conteudo = await fs.readFile(caminho, 'utf8')
    } catch {
      console.log('pulado (ausente): ' + path.relative(root, caminho))
      continue
    }
    let substituido = 0
    for (const [de, para] of regras[idioma]) {
      if (!conteudo.includes(de)) continue
      const partes = conteudo.split(de)
      substituido += partes.length - 1
      conteudo = partes.join(para)
    }
    if (substituido > 0) {
      await fs.writeFile(caminho, conteudo, 'utf8')
      total += substituido
      console.log('normalizado: ' + path.relative(root, caminho) + ' (' + substituido + ' substituicoes)')
    }
  }
}
console.log('total de substituicoes: ' + total)
