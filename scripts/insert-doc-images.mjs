/**
 * Insere as imagens na documentacao dos plugins: a capa no topo e o diagrama
 * de fluxo logo abaixo da apresentacao.
 *
 * Usa: node scripts/insert-doc-images.mjs
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const plugins = {
  sql: { nome: 'SQL', pt: 'Fluxo de uso do plugin SQL', en: 'SQL plugin workflow' },
  redis: { nome: 'Redis', pt: 'Fluxo de uso do plugin Redis', en: 'Redis plugin workflow' },
  docker: { nome: 'Docker', pt: 'Fluxo de uso do plugin Docker', en: 'Docker plugin workflow' },
  'code-security': { nome: 'Code Security', pt: 'Fluxo de uso do plugin Code Security', en: 'Code Security plugin workflow' },
}

function blocoCapa(nome) {
  return [
    '<p align="center">',
    '  <img src="assets/cover.png" alt="Capa do plugin ' + nome + '" width="720">',
    '</p>',
    '',
  ].join('\n')
}

function blocoDiagrama(pacote, idioma, alt) {
  const base = 'docs/assets/intro/workflow-' + idioma
  return [
    '<p align="center">',
    '  <picture>',
    '    <source media="(max-width: 700px) and (prefers-color-scheme: dark)" srcset="' + base + '-mobile-dark.svg">',
    '    <source media="(max-width: 700px)" srcset="' + base + '-mobile-light.svg">',
    '    <source media="(prefers-color-scheme: dark)" srcset="' + base + '-dark.svg">',
    '    <img alt="' + alt + '" src="' + base + '-light.svg" width="1200">',
    '  </picture>',
    '</p>',
    '',
  ].join('\n')
}

for (const [pacote, dados] of Object.entries(plugins)) {
  for (const idioma of ['ptbr', 'en']) {
    const arquivo = path.join(root, 'packages', pacote, 'README' + (idioma === 'en' ? '.en' : '') + '.md')
    let conteudo = await fs.readFile(arquivo, 'utf8')

    // a capa entra antes do titulo
    if (!conteudo.includes('assets/cover.png')) {
      const linhas = conteudo.split('\n')
      const indiceTitulo = linhas.findIndex((linha) => linha.startsWith('# '))
      const posicao = indiceTitulo >= 0 ? indiceTitulo : 0
      linhas.splice(posicao, 0, blocoCapa(dados.nome), '')
      conteudo = linhas.join('\n')
    }

    // o diagrama entra depois da apresentacao (primeira linha de navegacao ou primeiro paragrafo)
    const idiomaDiagrama = idioma === 'en' ? 'en' : 'ptbr'
    const alt = idioma === 'en' ? dados.en : dados.pt
    if (!conteudo.includes('workflow-' + idiomaDiagrama + '-light.svg')) {
      const linhas = conteudo.split('\n')
      const navegacao = linhas.findIndex((linha) => linha.startsWith('**['))
      let posicao = navegacao >= 0 ? navegacao + 1 : -1
      if (posicao < 0) {
        posicao = linhas.findIndex((linha) => linha.trim() !== '' && !linha.startsWith('#') && !linha.startsWith('<'))
        posicao = posicao >= 0 ? posicao + 1 : linhas.length
      }
      linhas.splice(posicao, 0, blocoDiagrama(pacote, idiomaDiagrama, alt), '')
      conteudo = linhas.join('\n')
    }

    await fs.writeFile(arquivo, conteudo, 'utf8')
    console.log('imagens: ' + path.relative(root, arquivo))
  }
}
