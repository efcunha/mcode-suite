/**
 * Gera a versao em ingles do changelog do plugin SQL.
 *
 * O changelog de origem ja e bilingue: cada entrada traz o texto em portugues
 * seguido, entre parenteses, da linha equivalente em ingles. Aqui a versao em
 * ingles vira a versao principal.
 *
 * Uso: node scripts/build-sql-changelog-en.mjs
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const origem = path.join(root, 'packages', 'sql', 'CHANGELOG.md')
const destino = path.join(root, 'packages', 'sql', 'CHANGELOG.en.md')

/** Entradas escritas so em portugues no original: traducao escrita aqui. */
const manuais = new Map([
  ['- Conversão do plugin para português do Brasil:', '- Plugin converted to Brazilian Portuguese: settings panel interface, tool descriptions, error/validation messages, approval notes and the configuration schema all translated.'],
  ['- Metadados de exibição em pt-BR', '- Brazilian Portuguese display metadata'],
  ['- README, guia de uso e referência em português;', '- README, usage guide and reference in Portuguese;'],
  ['- Suíte de testes atualizada para os textos em português.', '- Test suite updated for the Portuguese texts.'],
])

const original = await fs.readFile(origem, 'utf8')
const linhas = original.split('\n')
const saida = []

for (const linha of linhas) {
  if (linha.startsWith('# Registro de alterações')) {
    saida.push('# Changelog')
    saida.push('')
    saida.push('[Português (Brasil)](CHANGELOG.md) · **English**')
    saida.push('')
    saida.push('[Overview](README.en.md) · [Usage guide](docs/USAGE.en.md) · [Full reference](docs/REFERENCE.en.md)')
    continue
  }
  if (linha.startsWith('> Cada versão traz a entrada')) {
    saida.push('> Every release lists the entry in English; the Portuguese wording of the same entry is kept in the pt-BR changelog.')
    continue
  }
  if (linha.startsWith('## Mudanças anteriores')) {
    saida.push('## Earlier changes')
    continue
  }
  if (linha.startsWith('O histórico completo pode ser consultado')) {
    saida.push('The complete history is in the [GitHub commit history](https://github.com/efcunha/dsh-database/commits/main).')
    continue
  }
  if (linha.startsWith('- ')) {
    const manual = [...manuais.entries()].find(([chave]) => linha.startsWith(chave))
    if (manual !== undefined) {
      saida.push(manual[1])
      continue
    }
    const ingles = /\(([^()]*)\)\s*$/.exec(linha)
    if (ingles !== null) {
      saida.push('- ' + ingles[1])
      continue
    }
  }
  saida.push(linha)
}

await fs.writeFile(destino, saida.join('\n'), 'utf8')
console.log('gerado: ' + path.relative(root, destino))
