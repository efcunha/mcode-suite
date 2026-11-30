/**
 * Smoke test de um servidor MCP: empacota o plugin, sobe o servidor, faz initialize e
 * tools/list e imprime as ferramentas registradas.
 *
 * Uso: node scripts/smoke-mcp.mjs <pacote> [nome-da-ferramenta]
 */
import { build } from 'esbuild'
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = process.argv[2]
const callTool = process.argv[3]
const external = ['pg-native', 'betterleaks', 'semgrep', 'osv-scanner', '@stardustlc/dsh-updates']

if (!pkg) {
  console.error('uso: node scripts/smoke-mcp.mjs <pacote> [ferramenta]')
  process.exit(1)
}

const outfile = path.join(os.tmpdir(), 'mcode-smoke-' + pkg + '-' + process.pid + '.mjs')
await build({
  entryPoints: [path.join(root, 'packages', pkg, 'src', 'mcp.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external,
  banner: { js: 'import { createRequire as __mcodeCreateRequire } from 'node:module';\nimport { fileURLToPath as __mcodeFileURLToPath } from 'node:url';\nimport { dirname as __mcodeDirname } from 'node:path';\nconst require = __mcodeCreateRequire(import.meta.url);\nconst __filename = __mcodeFileURLToPath(import.meta.url);\nconst __dirname = __mcodeDirname(__filename);' },
  logLevel: 'warning',
})

const child = spawn(process.execPath, [outfile], { stdio: ['pipe', 'pipe', 'pipe'] })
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
        if (resolver) {
          pending.delete(message.id)
          resolver(message)
        }
      } catch { /* linha parcial ou ruido */ }
    }
    index = buffer.indexOf('\n')
  }
})
child.stderr.on('data', (chunk) => process.stderr.write('[server] ' + chunk))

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
  clientInfo: { name: 'mcode-suite-smoke', version: '0.1.0' },
})
console.log('initialize ->', JSON.stringify(initialized.result?.serverInfo ?? initialized.error))
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')

const listed = await request('tools/list', {})
const tools = listed.result?.tools ?? []
console.log('tools/list -> ' + tools.length + ' ferramenta(s)')
for (const tool of tools) {
  const required = Array.isArray(tool.inputSchema?.required) ? tool.inputSchema.required.join(',') : '-'
  console.log('  - ' + tool.name + '  (obrigatorias: ' + required + ')')
}

if (callTool) {
  const called = await request('tools/call', { name: callTool, arguments: {} })
  console.log('tools/call ' + callTool + ' -> ' + JSON.stringify(called.result ?? called.error))
}

child.kill()
await fs.rm(outfile, { force: true })
process.exit(tools.length > 0 ? 0 : 1)
