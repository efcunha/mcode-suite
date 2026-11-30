/**
 * Gera o template do pacote MiniMax Plugin de um plugin portado.
 *
 * Cria em packages/<pacote>/plugin:
 *   .minimax-plugin/plugin.json   manifesto do MiniMax Plugin V1
 *   servers.mcp.json              descritor do servidor MCP stdio
 *   icon.webp                     icone herdado do plugin de origem
 *
 * O SKILL.md nao e' gerado aqui: e' conteudo de cada plugin e vive em
 * packages/<pacote>/plugin/skills/<nome>/SKILL.md.
 *
 * Uso: node scripts/scaffold-plugin.mjs --package docker
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const args = process.argv.slice(2)
function argValue(flag, fallback) {
  const index = args.indexOf(flag)
  return index >= 0 && index + 1 < args.length ? args[index + 1] : fallback
}

const pkg = argValue('--package', '')
if (pkg === '') {
  console.error('uso: node scripts/scaffold-plugin.mjs --package <pacote>')
  process.exit(1)
}

const DISPLAY_NAMES = { sql: 'SQL', redis: 'Redis', docker: 'Docker', 'code-security': 'Code Security' }
const displayName = DISPLAY_NAMES[pkg] ?? pkg

const manifest = {
  schemaVersion: 1,
  name: 'mcode-' + pkg,
  displayName,
  version: '0.1.0',
  description: 'Ferramentas de ' + displayName + ' para o MiniMax Code, expostas como servidor MCP.',
  author: 'Edson Fernandes Cunha',
  icon: 'icon.webp',
  category: 'Code',
  exampleQueries: [],
  apps: [],
  mcpServers: ['servers.mcp.json'],
  skills: ['skills/' + pkg + '/SKILL.md'],
}

const servers = {
  schemaVersion: 1,
  mcpServers: {
    ['mcode-' + pkg]: {
      type: 'stdio',
      command: 'node',
      args: ['./server.mjs'],
      env: {},
      description: 'Ferramentas de ' + displayName + ' expostas como servidor MCP.',
      timeout: 120000,
    },
  },
}

const pluginDir = path.join(root, 'packages', pkg, 'plugin')
await fs.mkdir(path.join(pluginDir, '.minimax-plugin'), { recursive: true })
await fs.writeFile(path.join(pluginDir, '.minimax-plugin', 'plugin.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8')
await fs.writeFile(path.join(pluginDir, 'servers.mcp.json'), JSON.stringify(servers, null, 2) + '\n', 'utf8')

const iconSource = path.join(root, 'packages', pkg, 'assets', 'plugin-icon.webp')
try {
  await fs.copyFile(iconSource, path.join(pluginDir, 'icon.webp'))
} catch {
  console.warn('icone nao encontrado em ' + iconSource)
}

console.log('template gerado: ' + path.relative(root, pluginDir))
