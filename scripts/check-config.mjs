/**
 * Verifica as conexoes configuradas de cada plugin, como o MiniMax Code faz:
 * sobe o servidor empacotado com a configuracao do usuario e chama a
 * ferramenta de diagnostico de cada plugin.
 *
 * Uso: node scripts/check-config.mjs [sql|redis|docker|code-security]
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const configHome = process.env.MCODESUITE_HOME ?? path.join(os.homedir(), '.mcode-suite')
const tempRoot = path.join(os.tmpdir(), 'mcode-check-' + process.pid)
await fs.mkdir(tempRoot, { recursive: true })

const plan = {
  sql: { tool: 'sql_list', args: {} },
  redis: { tool: 'redis_list', args: {} },
  docker: { tool: 'docker_health', args: {} },
  'code-security': { tool: 'secure_health', args: {} },
}
const selected = process.argv.slice(2).filter((name) => plan[name])
const targets = selected.length > 0 ? selected : Object.keys(plan)

async function start(pkg) {
  const source = path.join(root, 'plugins', pkg)
  const target = path.join(tempRoot, pkg)
  await fs.mkdir(target, { recursive: true })
  for (const entry of await fs.readdir(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name)
    const to = path.join(target, entry.name)
    if (entry.isDirectory()) await fs.cp(from, to, { recursive: true })
    else await fs.copyFile(from, to)
  }
  const servers = JSON.parse(await fs.readFile(path.join(target, 'servers.mcp.json'), 'utf8'))
  const server = servers.mcpServers[Object.keys(servers.mcpServers)[0]]
  const args = server.args.map((value) => value.startsWith('./') ? path.resolve(target, value.slice(2)) : value)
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
  const stderr = []
  child.stderr.on('data', (chunk) => stderr.push(chunk.toString()))
  let nextId = 1
  const request = (method, params) => {
    const id = nextId++
    const promise = new Promise((resolve) => pending.set(id, resolve))
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    return promise
  }
  await request('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'check-config', version: '0.1.0' } })
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
  return {
    stderr,
    call: async (name, args) => {
      const message = await request('tools/call', { name, arguments: args })
      return (message.result?.content ?? []).map((block) => block.text).join('\n')
    },
    stop: () => child.kill(),
  }
}

console.log('configuracao: ' + configHome)
for (const pkg of targets) {
  const server = await start(pkg)
  const { tool, args } = plan[pkg]
  const output = await server.call(tool, args)
  console.log('\n===== ' + pkg + ' (' + tool + ') =====')
  console.log(output)
  const noise = server.stderr.join('').trim()
  if (noise) console.log('--- stderr ---\n' + noise.slice(0, 600))
  server.stop()
}

await fs.rm(tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
