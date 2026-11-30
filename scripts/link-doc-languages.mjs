/**
 * Garante que todo documento tenha o par de idioma e a troca no topo.
 *
 * Para cada documento em portugues, aponta para o correspondente em ingles, e
 * vice-versa. A troca entra logo apos o primeiro titulo.
 *
 * Uso: node scripts/link-doc-languages.mjs
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const packages = ['sql', 'redis', 'docker', 'code-security']

const pares = [
  { pt: 'README.md', en: 'README.en.md', rotuloPt: '**Português (Brasil)**', rotuloEn: '**English**' },
  { pt: 'docs/USAGE.md', en: 'docs/USAGE.en.md', rotuloPt: '**Português (Brasil)**', rotuloEn: '**English**' },
  { pt: 'docs/REFERENCE.pt-BR.md', en: 'docs/REFERENCE.en.md', rotuloPt: '**Português (Brasil)**', rotuloEn: '**English**' },
]

let tocados = 0
for (const pacote of packages) {
  for (const par of pares) {
    const base = path.join(root, 'packages', pacote)
    const arquivoPt = path.join(base, par.pt)
    const arquivoEn = path.join(base, par.en)

    const pt = await fs.readFile(arquivoPt, 'utf8')
    if (!pt.includes(par.en)) {
      const linhas = pt.split('\n')
      const indiceTitulo = linhas.findIndex((linha) => linha.startsWith('# '))
      const posicao = indiceTitulo >= 0 ? indiceTitulo + 1 : 0
      linhas.splice(posicao, 0, par.rotuloPt + ' · [English](' + par.en + ')', '')
      await fs.writeFile(arquivoPt, linhas.join('\n'), 'utf8')
      tocados += 1
    }

    const en = await fs.readFile(arquivoEn, 'utf8')
    if (!en.includes(par.pt)) {
      const linhas = en.split('\n')
      const indiceTitulo = linhas.findIndex((linha) => linha.startsWith('# '))
      const posicao = indiceTitulo >= 0 ? indiceTitulo + 1 : 0
      linhas.splice(posicao, 0, par.rotuloEn + ' · [Português (Brasil)](' + par.pt + ')', '')
      await fs.writeFile(arquivoEn, linhas.join('\n'), 'utf8')
      tocados += 1
    }
  }
}
console.log('documentos com troca de idioma adicionada: ' + tocados)
