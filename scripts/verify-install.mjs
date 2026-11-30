/**
 * Verifica o pacote instalado: copia plugins/<pacote> para uma pasta temporaria (fora
 * do repositorio, sem package.json pai) e sobe o servidor como o MiniMax Code faz
 * (node ./server.mjs), falando MCP por stdin/stdout.
 *
 * Uso: node scripts/verify-install.mjs <pacote>
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = process.argv[2]
if (!pkg) {
  console.error('uso: node scripts/verify-install.mjs <pacote>')
  process.exit(1)
}

const source = path.join(root, 'plugins', pkg)
const tempRoot = path.join(os.tmpdir(), 'mcode-install-check-' + process.pid)
const target = path.join(tempRoot, pkg)
await fs.mkdir(target, { recursive: true })
for (const entry of await fs.readdir(source, { withFileTypes: true })) {
  const from = path.join(source, entry.name)
  const to = path.join(target, entry.name)
  if (entry.isDirectory()) {
    await fs.cp(from, to, { recursive: true })
  } else {
    await fs.copyFile(from, to)
  }
}

const manifest = JSON.parse(await fs.readFile(path.join(target, '.minimax-plugin', 'plugin.json'), 'utf8'))
const servers = JSON.parse(await fs.readFile(path.join(target, 'servers.mcp.json'), 'utf8'))
const server = servers.mcpServers[Object.keys(servers.mcpServers)[0]]
const args = server.args.map((value) => value.replace(/^\.\//, ''))
console.log('pacote   : ' + target)
console.log('comando  : ' + server.command + ' ' + args.join(' '))
console.log('manifest : ' + manifest.name + ' v' + manifest.version + ' (' + manifest.category + ')')

const child = spawn(server.command, args, { cwd: target, stdio: ['pipe', 'pipe', 'pipe'] })
let buffer = ''
const pending = new Map()
child.stdout.setEncoding('utf8')
child.stdout.on('data', (chunk) => {
  buffer += chunk
  let index = buffer.indexOf('\n')
  while (index >= 0) {
    const line = buffer.slice(0, index).trim()
    buffer = buffer.slice(index + 1)
    if (line !== '') {
      try {
        const message = JSON.parse(line)
        const resolver = pending.get(message.id)
        if (resolver) { pending.delete(message.id); resolver(message) }
      } catch { /* ruido */ }
    }
    index = buffer.indexOf('\n')
  }
})
const stderrChunks = []
child.stderr.on('data', (chunk) => stderrChunks.push(chunk.toString()))

let nextId = 1
function request(method, params) {
  const id = nextId++
  const promise = new Promise((resolve) => pending.set(id, resolve))
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  return promise
}

const initialized = await request('initialize', {
  protocolVersion: '2024-11-05',
  capabilities: {},
  clientInfo: { name: 'mcode-suite-verify', version: '0.1.0' },
})
if (initialized.error !== undefined) {
  console.error('initialize falhou: ' + JSON.stringify(initialized.error))
  console.error(stderrChunks.join(''))
  process.exit(1)
}
console.log('initialize: ok -> ' + JSON.stringify(initialized.result.serverInfo))
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')

const listed = await request('tools/list', {})
const tools = listed.result?.tools ?? []
console.log('tools/list: ' + tools.length + ' ferramenta(s)')
for (const tool of tools) console.log('  - ' + tool.name)

child.kill()
await new Promise((resolve) => {
  child.on('exit', resolve)
  setTimeout(resolve, 1500)
})
await fs.rm(tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
if (tools.length === 0) {
  console.error('nenhuma ferramenta exposta')
  process.exit(1)
}
process.exit(0)
