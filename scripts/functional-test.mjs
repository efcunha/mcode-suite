/**
 * Teste funcional dos pacotes: executa ferramentas de verdade contra os servidores
 * empacotados, como o MiniMax Code faz.
 *
 * Cobre:
 *  - SQL de verdade em SQLite (inclusive o fork do sqlite-process.js no bundle);
 *  - o fluxo de aprovacao do sql_exec (primeiro negada com pedido de confirmacao,
 *    depois executada com confirm=true);
 *  - varredura de seguranca de verdade em um diretorio com um segredo falso;
 *  - o caminho de erro do Redis e do Docker (o pacote nao pode cair).
 *
 * Uso: node scripts/functional-test.mjs
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tempRoot = path.join(os.tmpdir(), 'mcode-functional-' + process.pid)
await fs.mkdir(tempRoot, { recursive: true })

let failures = 0
function check(label, condition, detail) {
  if (condition) {
    console.log('  OK   ' + label)
  } else {
    failures += 1
    console.log('  FALHA ' + label + (detail ? ' -> ' + detail : ''))
  }
}

/** Copia o pacote para uma pasta temporaria e sobe o servidor. */
async function start(pkg, env = {}, cwd) {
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
  const key = Object.keys(servers.mcpServers)[0]
  const server = servers.mcpServers[key]
  // O MiniMax Code roda o servidor com o proprio pacote como cwd; aqui o cwd pode ser
  // outro (o diretorio a varrer), entao o script e' resolvido para caminho absoluto.
  const scriptArgs = server.args.map((value) => value.startsWith('./') ? path.resolve(target, value.slice(2)) : value)
  const child = spawn(server.command, scriptArgs, {
    cwd: cwd ?? target,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, ...env },
  })
  let buffer = ''
  const pending = new Map()
  const stderr = []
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
  child.stderr.on('data', (chunk) => stderr.push(chunk.toString()))
  let nextId = 1
  const request = (method, params) => {
    const id = nextId++
    const promise = new Promise((resolve) => pending.set(id, resolve))
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    return promise
  }
  await request('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'functional', version: '0.1.0' } })
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
  const call = async (name, args) => {
    const message = await request('tools/call', { name, arguments: args })
    return { result: message.result, error: message.error, text: (message.result?.content ?? []).map((block) => block.text).join('\n') }
  }
  return { call, stderr, stop: () => child.kill() }
}

// ---------------------------------------------------------------- SQL
console.log('\n== mcode-sql (SQLite de verdade) ==')
const dbPath = path.join(tempRoot, 'app.db')
const sqlConfig = path.join(tempRoot, 'sql.json')
await fs.writeFile(sqlConfig, JSON.stringify({
  readOnly: false,
  writeApproval: true,
  connections: [{ name: 'teste', engine: 'sqlite', file: dbPath }],
}), 'utf8')
const sql = await start('sql', { MCODESUITE_SQL_CONFIG: sqlConfig })
const denied = await sql.call('sql_exec', { sql: 'CREATE TABLE notas (id INTEGER PRIMARY KEY, texto TEXT)' })
check('sql_exec sem confirmacao pede aprovacao', denied.text.includes('CONFIRMACAO NECESSARIA'), denied.text.slice(0, 160))
const created = await sql.call('sql_exec', { sql: 'CREATE TABLE notas (id INTEGER PRIMARY KEY, texto TEXT)', confirm: true })
check('sql_exec com confirm=true executa o DDL', created.result?.isError !== true && created.text.includes('Execu'), created.text.slice(0, 200))
const inserted = await sql.call('sql_exec', { sql: "INSERT INTO notas (texto) VALUES ('primeira linha')", confirm: true })
check('sql_exec com confirm=true grava a linha', inserted.result?.isError !== true && inserted.text.includes('Execu'), inserted.text.slice(0, 200))
const queried = await sql.call('sql_query', { sql: 'SELECT texto FROM notas' })
check('sql_query devolve a linha gravada', queried.text.includes('primeira linha'), queried.text.slice(0, 200))
const listed = await sql.call('sql_list', {})
check('sql_list mostra a conexao', listed.text.includes('teste'), listed.text.slice(0, 200))
sql.stop()

// ------------------------------------------------------- code-security
console.log('\n== mcode-code-security (varredura de verdade) ==')
const scanDir = path.join(tempRoot, 'scan')
await fs.mkdir(scanDir, { recursive: true })
await fs.writeFile(path.join(scanDir, 'config.js'), "const AWS_SECRET_ACCESS_KEY = 'AKIAIOSFODNN7EXAMPLE'\nconst token = 'ghp_012345678901234567890123456789012345'\n", 'utf8')
// O servidor sobe com o diretorio a varrer como cwd: o plugin exige que o alvo
// fique dentro do workspace da sessao (o DSH usava exec.agent.session.header.cwd).
const security = await start('code-security', { MCODESUITE_HOME: path.join(tempRoot, 'home'), MCODESUITE_WORKSPACE: scanDir }, scanDir)
const scanned = await security.call('secure_scan', { target: '.' })
check('secure_scan encontra o segredo plantado', /AKIA|secret|chave|token/i.test(scanned.text), scanned.text.slice(0, 300))
const health = await security.call('secure_health', {})
check('secure_health responde', health.result?.isError !== true, health.text.slice(0, 200))
security.stop()

// ------------------------------------------------------------- redis
console.log('\n== mcode-redis (sem Redis local: o pacote nao pode cair) ==')
const redis = await start('redis', { MCODESUITE_HOME: path.join(tempRoot, 'home') })
const got = await redis.call('redis_get', { key: 'qualquer' })
check('redis_get devolve erro tratavel (sem conexao)', got.result?.isError === true || got.text.length > 0, got.text.slice(0, 200))
check('servidor do redis continua vivo', redis.stderr.join('').includes('ECONNREFUSED'))
redis.stop()

// ------------------------------------------------------------ docker
console.log('\n== mcode-docker (sem Docker local: o pacote nao pode cair) ==')
const docker = await start('docker', { MCODESUITE_HOME: path.join(tempRoot, 'home') })
const health2 = await docker.call('docker_health', {})
check('docker_health responde com diagnostico', health2.text.length > 0, health2.text.slice(0, 200))
docker.stop()

await fs.rm(tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
console.log('\n' + (failures === 0 ? 'FUNCIONAL: verde' : 'FUNCIONAL: ' + failures + ' falha(s)'))
process.exit(failures === 0 ? 0 : 1)
