/**
 * Resolução e validação da configuração do mcode-redis: múltiplas conexões, parâmetros do pool,
 * limites do executor, codec de valores, política de lock e proteções de escrita.
 *
 * Toda mensagem de erro é escrita em português do Brasil e explica o próximo passo, no mesmo
 * espírito das mensagens do mcode-sql.
 *
 * @module mcode-redis/config
 */
import type { RejectPolicy, Topology, ValueEncoding } from './types.js'

/** Opções de TLS da conexão Redis. */
export interface RedisTlsOptions {
  ca?: string
  cert?: string
  key?: string
  rejectUnauthorized?: boolean
  [k: string]: unknown
}

/** Uma conexão Redis (configuração em linha). */
export interface RedisConnectionConfig {
  /** Nome da conexão; usado para trocar entre instâncias e como sufixo da variável de ambiente da senha. */
  name: string
  /** URI de conexão completa (redis:// / rediss://); quando presente, tem precedência sobre host/port/db. */
  url?: string
  host?: string
  port?: number
  username?: string
  password?: string
  /** Banco lógico do Redis (0–15 por padrão). */
  db?: number
  /** TLS: true (com as opções padrão), false ou um objeto com ca/cert/key/rejectUnauthorized. */
  tls?: boolean | RedisTlsOptions
  /** Prefixo de namespace aplicado a todas as chaves desta conexão. */
  keyPrefix?: string
  /** Trava de somente leitura por conexão: bloqueia as ferramentas de escrita nesta conexão. */
  readOnly?: boolean
}

/** Parâmetros do pool de conexões. */
export interface RedisPoolConfig {
  min: number
  max: number
  idleTimeoutMs: number
  healthCheckMs: number
}

/** Parâmetros do executor de tarefas (limite de operações em voo). */
export interface RedisExecutorConfig {
  coreSize: number
  maxSize: number
  queueCapacity: number
  timeoutMs: number
  rejectPolicy: RejectPolicy
  retry: { maxAttempts: number; backoffMs: number }
}

/** Codec de valores gravados no Redis. */
export interface RedisCodecConfig {
  value: ValueEncoding
  /** Grava a dica de tipo (@type) para Date / Map / Set / Buffer, permitindo o round-trip. */
  typeHint: boolean
}

/** Política do lock distribuído. */
export interface RedisLockConfig {
  defaultTtlMs: number
  watchdogIntervalMs: number
  renewAheadMs: number
  /** Libera ativamente os locks retidos por este processo ao desligar. */
  releaseOnDispose: boolean
}

/** Configuração das ferramentas visíveis ao modelo. */
export interface RedisToolsConfig {
  enabled: boolean
  /** Libera as ferramentas destrutivas (redis_del). Desligado por padrão. */
  allowDestructive: boolean
}

/** Configuração em linha do plugin (todos os blocos são opcionais). */
export interface RedisConfig {
  connections?: RedisConnectionConfig[]
  pool?: Partial<RedisPoolConfig>
  executor?: Partial<Omit<RedisExecutorConfig, 'retry'>> & { retry?: Partial<RedisExecutorConfig['retry']> }
  codec?: Partial<RedisCodecConfig>
  lock?: Partial<RedisLockConfig>
  tools?: Partial<RedisToolsConfig>
  /** Trava global de somente leitura: desabilita todas as ferramentas de escrita. */
  readOnly?: boolean
  /** Exige aprovação humana antes de cada escrita. */
  writeApproval?: boolean
  /** Limite de chaves devolvidas pela varredura (redis_scan). */
  maxKeys?: number
}

/** Configuração resolvida e validada. */
export interface ResolvedRedisConfig {
  connections: ResolvedRedisConnection[]
  pool: RedisPoolConfig
  executor: RedisExecutorConfig
  codec: RedisCodecConfig
  lock: RedisLockConfig
  tools: RedisToolsConfig
  readOnly: boolean
  writeApproval: boolean
  maxKeys: number
  /** true quando nenhuma conexão foi configurada (fallback automático para 127.0.0.1:6379/0). */
  implicitLocalDefault?: boolean
}

/** Conexão após a resolução: todos os campos têm valor definitivo. */
export interface ResolvedRedisConnection {
  name: string
  url?: string
  host: string
  port: number
  username: string
  password: string
  db: number
  tls: boolean | RedisTlsOptions
  keyPrefix: string
  readOnly: boolean
  /** Origem da senha: 'config' (campo ou url), 'env' (variável de ambiente) ou 'none'. */
  passwordSource: 'config' | 'env' | 'none'
}

const REJECT_POLICIES: readonly RejectPolicy[] = ['abort', 'discardOldest', 'callerRuns']
const VALUE_ENCODINGS: readonly ValueEncoding[] = ['json', 'string', 'raw']

/** Padrões internos: uma linha só de configuração já produz um plugin utilizável. */
export const DEFAULT_POOL: RedisPoolConfig = { min: 2, max: 16, idleTimeoutMs: 30_000, healthCheckMs: 15_000 }
export const DEFAULT_EXECUTOR: RedisExecutorConfig = {
  coreSize: 8,
  maxSize: 32,
  queueCapacity: 1024,
  timeoutMs: 3_000,
  rejectPolicy: 'abort',
  retry: { maxAttempts: 3, backoffMs: 200 },
}
export const DEFAULT_CODEC: RedisCodecConfig = { value: 'json', typeHint: false }
export const DEFAULT_LOCK: RedisLockConfig = { defaultTtlMs: 30_000, watchdogIntervalMs: 1_000, renewAheadMs: 10_000, releaseOnDispose: false }
export const DEFAULT_TOOLS: RedisToolsConfig = { enabled: true, allowDestructive: false }
export const DEFAULT_MAX_KEYS = 500

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/** Prefixo das variáveis de ambiente da senha no MiniMax Code. */
export const PASSWORD_ENV_PREFIX = 'MCODESUITE_REDIS_PASSWORD_'

/** Prefixo legado do host original, mantido como fallback. */
export const LEGACY_PASSWORD_ENV_PREFIX = 'DSH_REDIS_PASSWORD_'

/** Nome da variável de ambiente da senha da conexão: MCODESUITE_REDIS_PASSWORD_<NOME em maiúsculas>. */
export function passwordEnvName(name: string): string {
  return PASSWORD_ENV_PREFIX + name.toUpperCase().replace(/[^A-Z0-9_]/g, '_')
}

/** Nome da variável de ambiente legada do host original: DSH_REDIS_PASSWORD_<NOME em maiúsculas>. */
export function legacyPasswordEnvName(name: string): string {
  return LEGACY_PASSWORD_ENV_PREFIX + name.toUpperCase().replace(/[^A-Z0-9_]/g, '_')
}

/**
 * Variáveis de ambiente da senha da conexão, em ordem de precedência.
 *
 * O MiniMax Code usa MCODESUITE_REDIS_PASSWORD_<NOME>; o host original usava
 * DSH_REDIS_PASSWORD_<NOME>, que segue válido como fallback.
 */
export function passwordEnvNames(name: string): string[] {
  return [passwordEnvName(name), legacyPasswordEnvName(name)]
}

function decodeUrlComponentSafe(value: string, name: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    throw new Error('A url da conexão ' + name + ' contém codificação percentual inválida; verifique a string de conexão.')
  }
}

interface ParsedRedisUrl {
  host: string
  port: number
  username: string
  password: string
  db: number
  tls: boolean
}

/**
 * Extrai host/porta/usuário/senha/db de uma URI Redis.
 * `redis://` usa texto claro e `rediss://` ativa TLS. O caminho indica o banco lógico
 * (ex.: `redis://host:6379/2`).
 */
export function parseRedisUrl(rawUrl: string, name: string): ParsedRedisUrl {
  const trimmed = rawUrl.trim()
  if (/[\x00-\x1f\x7f]/.test(trimmed)) {
    throw new Error('Formato de url inválido na conexão ' + name + ' (não pode conter caracteres de controle).')
  }
  const schemeMatch = /^([a-z][a-z0-9+.-]*):\/\//i.exec(trimmed)
  if (schemeMatch === null) {
    throw new Error('Formato de url inválido na conexão ' + name + '; use redis://host:porta/banco ou rediss://host:porta/banco.')
  }
  const scheme = schemeMatch[1].toLowerCase()
  if (scheme !== 'redis' && scheme !== 'rediss') {
    throw new Error('A conexão ' + name + ' usa o protocolo ' + scheme + '; o Redis espera redis:// ou rediss://.')
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error('Formato de url inválido na conexão ' + name + '; verifique host, porta ou a codificação das credenciais.')
  }
  const host = parsed.hostname !== ''
    ? (parsed.hostname.startsWith('[') && parsed.hostname.endsWith(']') ? parsed.hostname.slice(1, -1) : parsed.hostname)
    : '127.0.0.1'
  let port = scheme === 'rediss' ? 6380 : 6379
  if (parsed.port !== '') {
    const portNum = Number(parsed.port)
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      throw new Error('Número de porta inválido na url da conexão ' + name + ' (deve ser um inteiro de 1 a 65535).')
    }
    port = portNum
  }
  const username = parsed.username !== '' ? decodeUrlComponentSafe(parsed.username, name) : ''
  const password = parsed.password !== '' ? decodeUrlComponentSafe(parsed.password, name) : ''
  const rawDb = parsed.pathname.startsWith('/') ? parsed.pathname.slice(1) : parsed.pathname
  let db = 0
  if (rawDb !== '') {
    const decoded = decodeUrlComponentSafe(rawDb, name).trim()
    if (decoded !== '') {
      const dbNum = Number(decoded)
      if (!Number.isInteger(dbNum) || dbNum < 0) {
        throw new Error('Banco lógico inválido na url da conexão ' + name + ' (deve ser um inteiro maior ou igual a 0).')
      }
      db = dbNum
    }
  }
  return { host, port, username, password, db, tls: scheme === 'rediss' }
}

function normalizeTlsOption(rawTls: unknown, name: string): boolean | RedisTlsOptions {
  if (typeof rawTls === 'boolean') return rawTls
  if (rawTls === undefined || rawTls === null) return false
  if (!isPlainObject(rawTls)) {
    throw new Error('Configuração tls inválida na conexão ' + name + ': aceita apenas booleano ou um objeto { ca, cert, key, rejectUnauthorized }.')
  }
  const out: RedisTlsOptions = {}
  for (const key of Object.keys(rawTls)) {
    if (key !== 'ca' && key !== 'cert' && key !== 'key' && key !== 'rejectUnauthorized') {
      throw new Error('O objeto tls da conexão ' + name + ' contém campo não suportado: ' + key + '.')
    }
  }
  for (const key of ['ca', 'cert', 'key'] as const) {
    const value = rawTls[key]
    if (value === undefined) continue
    if (typeof value !== 'string' || value.trim() === '') {
      throw new Error('tls.' + key + ' da conexão ' + name + ' deve ser uma string não vazia.')
    }
    out[key] = value
  }
  if (rawTls.rejectUnauthorized !== undefined) {
    if (typeof rawTls.rejectUnauthorized !== 'boolean') {
      throw new Error('tls.rejectUnauthorized da conexão ' + name + ' deve ser um booleano.')
    }
    out.rejectUnauthorized = rawTls.rejectUnauthorized
  }
  return out
}

function resolveConnection(raw: Record<string, unknown>, env: NodeJS.ProcessEnv): ResolvedRedisConnection {
  const rawName = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (rawName === '') throw new Error('Cada conexão em connections precisa do campo name.')
  const name = rawName

  const rawUrl = typeof raw.url === 'string' ? raw.url.trim() : ''
  const parsedUrl = rawUrl !== '' ? parseRedisUrl(rawUrl, name) : undefined

  // Precedência: os campos explícitos (host, porta, usuário) têm prioridade sobre as partes da
  // URI; a URI preenche o que não foi informado. É a mesma regra do mcode-sql, para que o painel
  // possa exibir os dois sem surpresas.
  const explicitHost = typeof raw.host === 'string' && raw.host.trim() !== '' ? raw.host.trim() : undefined
  const explicitPort = typeof raw.port === 'number' && Number.isInteger(raw.port) && raw.port > 0 && raw.port <= 65535
    ? raw.port
    : undefined
  if (raw.port !== undefined && explicitPort === undefined) {
    throw new Error('port da conexão ' + name + ' deve ser um inteiro entre 1 e 65535.')
  }
  const explicitUsername = typeof raw.username === 'string' && raw.username.trim() !== '' ? raw.username.trim() : undefined
  const directPassword = typeof raw.password === 'string' ? raw.password.trim() : ''
  const envPassword = passwordEnvNames(name)
    .map((key) => env[key]?.trim() ?? '')
    .find((value) => value !== '') ?? ''

  const explicitTls = raw.tls !== undefined && raw.tls !== null ? normalizeTlsOption(raw.tls, name) : undefined

  const keyPrefixRaw = typeof raw.keyPrefix === 'string' ? raw.keyPrefix : ''
  const keyPrefix = keyPrefixRaw.trim()

  if (raw.readOnly !== undefined && typeof raw.readOnly !== 'boolean') {
    throw new Error('readOnly da conexão ' + name + ' deve ser um booleano.')
  }
  if (raw.db !== undefined && (typeof raw.db !== 'number' || !Number.isInteger(raw.db) || raw.db < 0)) {
    throw new Error('db da conexão ' + name + ' deve ser um inteiro maior ou igual a 0.')
  }

  const password = directPassword !== ''
    ? directPassword
    : (parsedUrl?.password !== undefined && parsedUrl.password !== ''
      ? parsedUrl.password
      : envPassword)
  const passwordSource: ResolvedRedisConnection['passwordSource'] =
    directPassword !== '' || (parsedUrl?.password !== undefined && parsedUrl.password !== '')
      ? 'config'
      : (envPassword !== '' ? 'env' : 'none')

  return {
    name,
    ...(rawUrl !== '' ? { url: rawUrl } : {}),
    host: explicitHost ?? parsedUrl?.host ?? '127.0.0.1',
    port: explicitPort ?? parsedUrl?.port ?? (explicitTls === true || parsedUrl?.tls === true ? 6380 : 6379),
    username: explicitUsername ?? parsedUrl?.username ?? '',
    password,
    db: typeof raw.db === 'number' ? raw.db : (parsedUrl?.db ?? 0),
    tls: explicitTls ?? (parsedUrl?.tls === true ? true : false),
    keyPrefix,
    readOnly: raw.readOnly === true,
    passwordSource,
  }
}

function resolveNumber(value: unknown, fallback: number, label: string, min: number, max: number): number {
  if (value === undefined) return fallback
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(label + ' deve ser um número.')
  }
  const rounded = Math.round(value)
  if (rounded < min || rounded > max) {
    throw new Error(label + ' deve estar entre ' + min + ' e ' + max + '.')
  }
  return rounded
}

/**
 * Resolve e valida a configuração do plugin. Sem `connections`, é fornecida por padrão uma
 * conexão local (`127.0.0.1:6379`, banco 0, sem senha).
 */
export function resolveConfig(config: RedisConfig | undefined | null, env: NodeJS.ProcessEnv = process.env): ResolvedRedisConfig {
  const cfg = config ?? {}
  if (cfg.connections !== undefined && !Array.isArray(cfg.connections)) {
    throw new Error('connections deve ser um array de configurações de conexão.')
  }
  const rawConnections = cfg.connections ?? []
  const connections: ResolvedRedisConnection[] = []
  const seen = new Set<string>()
  for (const raw of rawConnections) {
    if (typeof raw !== 'object' || raw === null) continue
    const connection = resolveConnection(raw as unknown as Record<string, unknown>, env)
    if (seen.has(connection.name.toLowerCase())) {
      throw new Error('Nome de conexão duplicado: ' + connection.name + '.')
    }
    seen.add(connection.name.toLowerCase())
    connections.push(connection)
  }
  let implicitLocalDefault = false
  if (connections.length === 0) {
    connections.push({
      name: 'default',
      host: '127.0.0.1',
      port: 6379,
      username: '',
      password: '',
      db: 0,
      tls: false,
      keyPrefix: '',
      readOnly: false,
      passwordSource: 'none',
    })
    implicitLocalDefault = true
  }

  const poolInput = cfg.pool ?? {}
  const pool: RedisPoolConfig = {
    min: resolveNumber(poolInput.min, DEFAULT_POOL.min, 'pool.min', 0, 64),
    max: resolveNumber(poolInput.max, DEFAULT_POOL.max, 'pool.max', 1, 256),
    idleTimeoutMs: resolveNumber(poolInput.idleTimeoutMs, DEFAULT_POOL.idleTimeoutMs, 'pool.idleTimeoutMs', 0, 3_600_000),
    healthCheckMs: resolveNumber(poolInput.healthCheckMs, DEFAULT_POOL.healthCheckMs, 'pool.healthCheckMs', 0, 3_600_000),
  }
  if (pool.max < pool.min) {
    throw new Error('pool.max (' + pool.max + ') não pode ser menor que pool.min (' + pool.min + ').')
  }

  const executorInput = cfg.executor ?? {}
  const retryInput = executorInput.retry ?? {}
  const rejectPolicy = executorInput.rejectPolicy ?? DEFAULT_EXECUTOR.rejectPolicy
  if (!REJECT_POLICIES.includes(rejectPolicy)) {
    throw new Error('executor.rejectPolicy deve ser ' + REJECT_POLICIES.join(' / ') + '.')
  }
  const executor: RedisExecutorConfig = {
    coreSize: resolveNumber(executorInput.coreSize, DEFAULT_EXECUTOR.coreSize, 'executor.coreSize', 1, 256),
    maxSize: resolveNumber(executorInput.maxSize, DEFAULT_EXECUTOR.maxSize, 'executor.maxSize', 1, 512),
    queueCapacity: resolveNumber(executorInput.queueCapacity, DEFAULT_EXECUTOR.queueCapacity, 'executor.queueCapacity', 0, 100_000),
    timeoutMs: resolveNumber(executorInput.timeoutMs, DEFAULT_EXECUTOR.timeoutMs, 'executor.timeoutMs', 100, 600_000),
    rejectPolicy,
    retry: {
      maxAttempts: resolveNumber(retryInput.maxAttempts, DEFAULT_EXECUTOR.retry.maxAttempts, 'executor.retry.maxAttempts', 1, 10),
      backoffMs: resolveNumber(retryInput.backoffMs, DEFAULT_EXECUTOR.retry.backoffMs, 'executor.retry.backoffMs', 0, 60_000),
    },
  }
  if (executor.maxSize < executor.coreSize) {
    throw new Error('executor.maxSize (' + executor.maxSize + ') não pode ser menor que executor.coreSize (' + executor.coreSize + ').')
  }

  const codecInput = cfg.codec ?? {}
  const value = codecInput.value ?? DEFAULT_CODEC.value
  if (!VALUE_ENCODINGS.includes(value)) {
    throw new Error('codec.value deve ser ' + VALUE_ENCODINGS.join(' / ') + '.')
  }
  if (codecInput.typeHint !== undefined && typeof codecInput.typeHint !== 'boolean') {
    throw new Error('codec.typeHint deve ser um booleano.')
  }
  const codec: RedisCodecConfig = { value, typeHint: codecInput.typeHint === true }

  const lockInput = cfg.lock ?? {}
  if (lockInput.releaseOnDispose !== undefined && typeof lockInput.releaseOnDispose !== 'boolean') {
    throw new Error('lock.releaseOnDispose deve ser um booleano.')
  }
  const lock: RedisLockConfig = {
    defaultTtlMs: resolveNumber(lockInput.defaultTtlMs, DEFAULT_LOCK.defaultTtlMs, 'lock.defaultTtlMs', 1_000, 86_400_000),
    watchdogIntervalMs: resolveNumber(lockInput.watchdogIntervalMs, DEFAULT_LOCK.watchdogIntervalMs, 'lock.watchdogIntervalMs', 50, 600_000),
    renewAheadMs: resolveNumber(lockInput.renewAheadMs, DEFAULT_LOCK.renewAheadMs, 'lock.renewAheadMs', 0, 3_600_000),
    releaseOnDispose: lockInput.releaseOnDispose === true,
  }

  const toolsInput = cfg.tools ?? {}
  if (toolsInput.enabled !== undefined && typeof toolsInput.enabled !== 'boolean') {
    throw new Error('tools.enabled deve ser um booleano.')
  }
  if (toolsInput.allowDestructive !== undefined && typeof toolsInput.allowDestructive !== 'boolean') {
    throw new Error('tools.allowDestructive deve ser um booleano.')
  }
  const tools: RedisToolsConfig = {
    enabled: toolsInput.enabled !== false,
    allowDestructive: toolsInput.allowDestructive === true,
  }

  if (cfg.readOnly !== undefined && typeof cfg.readOnly !== 'boolean') {
    throw new Error('readOnly deve ser um booleano.')
  }
  if (cfg.writeApproval !== undefined && typeof cfg.writeApproval !== 'boolean') {
    throw new Error('writeApproval deve ser um booleano.')
  }

  return {
    connections,
    pool,
    executor,
    codec,
    lock,
    tools,
    readOnly: cfg.readOnly === true,
    writeApproval: cfg.writeApproval !== false,
    maxKeys: resolveNumber(cfg.maxKeys, DEFAULT_MAX_KEYS, 'maxKeys', 1, 100_000),
    ...(implicitLocalDefault ? { implicitLocalDefault } : {}),
  }
}

/** Descrição curta do destino de uma conexão, sem credenciais (usada nos logs e no painel). */
export function describeTarget(connection: ResolvedRedisConnection): string {
  return connection.host + ':' + connection.port + '/' + connection.db
}
