/**
 * Importa a configuracao de conexoes de um profile para o formato do MiniMax Code.
 *
 * Le o arquivo de patch de um profile (o que o host antigo gerava) e escreve
 * ~/.mcode-suite/<plugin>.json com as mesmas conexoes, portas e limites. As
 * senhas vao para o arquivo do usuario, fora do repositorio, e nunca sao
 * impressas.
 *
 * Uso: node scripts/migrate-profile-config.mjs --profile <caminho-do-patch>
 */
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import YAML from 'yaml'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)

function argValue(flag, fallback) {
  const index = args.indexOf(flag)
  return index >= 0 && index + 1 < args.length ? args[index + 1] : fallback
}

const profilePath = argValue('--profile', '')
if (profilePath === '') {
  console.error('uso: node scripts/migrate-profile-config.mjs --profile <caminho-do-patch>')
  process.exit(1)
}

const targetHome = process.env.MCODESUITE_HOME ?? path.join(os.homedir(), '.mcode-suite')

if (!await fs.stat(profilePath).catch(() => null)) {
  console.error('arquivo de profile nao encontrado: ' + profilePath)
  process.exit(1)
}

const raw = await fs.readFile(profilePath, 'utf8')
const document = YAML.parse(raw)
const entries = Array.isArray(document) ? document : []

/** Procura a entrada de patch com o id informado. */
function entryById(id) {
  for (const entry of entries) {
    if (entry?.id === id) return entry
    for (const item of entry?.insert ?? []) {
      if (item?.id === id) return item
    }
  }
  return undefined
}

await fs.mkdir(targetHome, { recursive: true })
const written = []

// ------------------------------------------------------------------ SQL
const sql = entryById('sql')?.config
if (sql?.connections?.length > 0) {
  const config = {
    connections: sql.connections.map((connection) => ({
      name: connection.name,
      engine: connection.engine,
      host: connection.host,
      port: connection.port,
      user: connection.user,
      password: connection.password,
      database: connection.database,
      readOnly: connection.readOnly,
      ssl: connection.ssl,
    })),
    maxRows: sql.maxRows,
    queryTimeoutMs: sql.queryTimeoutMs,
    execTimeoutMs: sql.execTimeoutMs,
    readOnly: sql.readOnly,
    writeApproval: sql.writeApproval,
    redactColumns: sql.redactColumns,
  }
  await fs.writeFile(path.join(targetHome, 'sql.json'), JSON.stringify(config, null, 2) + '\n', 'utf8')
  written.push('sql.json (' + config.connections.map((c) => c.name).join(', ') + ')')
}

// ---------------------------------------------------------------- Redis
const redis = entryById('redis')?.config
if (redis?.connections?.length > 0) {
  const config = {
    connections: redis.connections.map((connection) => ({
      name: connection.name,
      host: connection.host,
      port: connection.port,
      username: connection.username ?? '',
      password: connection.password,
      db: connection.db ?? 0,
      keyPrefix: connection.keyPrefix ?? '',
      tls: connection.tls === true,
      readOnly: connection.readOnly === true,
    })),
    pool: redis.pool,
    executor: redis.executor,
    codec: redis.codec,
    lock: redis.lock,
    tools: redis.tools,
    readOnly: redis.readOnly,
    writeApproval: redis.writeApproval,
    maxKeys: redis.maxKeys,
  }
  await fs.writeFile(path.join(targetHome, 'redis.json'), JSON.stringify(config, null, 2) + '\n', 'utf8')
  written.push('redis.json (' + config.connections.map((c) => c.name).join(', ') + ')')
}

// --------------------------------------------------------------- Docker
const docker = entryById('docker')?.config
if (docker !== undefined) {
  const config = {
    dockerPath: docker.dockerPath ?? 'docker',
    timeoutMs: docker.timeoutMs ?? 60000,
    graceMs: docker.graceMs ?? 15000,
    execApproval: docker.execApproval !== false,
    manageApproval: docker.manageApproval !== false,
    remote: docker.remote === true,
    remoteHost: docker.remoteHost,
    remoteKeyPath: docker.remoteKeyPath,
    remoteBinary: docker.remoteBinary ?? 'podman',
    remoteCommand: docker.remoteCommand ?? ['sudo', '-n', 'stackctl', 'shell', '--'],
  }
  await fs.writeFile(path.join(targetHome, 'docker.json'), JSON.stringify(config, null, 2) + '\n', 'utf8')
  written.push('docker.json (remoto: ' + (config.remote ? config.remoteHost : 'local') + ')')
}

console.log('origem  : ' + profilePath)
console.log('destino : ' + targetHome)
for (const line of written) console.log('escrito : ' + line)
if (written.length === 0) console.log('nada migrado')
