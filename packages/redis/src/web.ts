/**
 * Backend HTTP do painel de configurações do dsh-redis: expõe a rota autenticada /api e a rota
 * legada de loopback /_dsh.
 *
 * Responsabilidades:
 * - Devolver um snapshot seguro da configuração ativa (nunca devolve senhas em texto claro nem a
 *   url original com credenciais);
 * - Suportar inclusão/alteração/exclusão de conexões, teste de conectividade somente leitura
 *   (serviço temporário + PING + tempo limite + descarte garantido) e salvamento das proteções;
 * - Persistir a configuração pelo serviço settings do host (mutate / update / replace); após a
 *   escrita, a referência ativa e o número de revisão entram em vigor imediatamente.
 *
 * @module dsh-redis/web
 */

import { createHash } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { performance } from 'node:perf_hooks'
import {
  passwordEnvName,
  resolveConfig,
  type RedisConfig,
  type RedisConnectionConfig,
  type RedisTlsOptions,
  type ResolvedRedisConnection,
} from './config.js'
import { liveConfig } from './host-config.js'
import { createRedis } from './service.js'
import { annotateRedisError } from './tools.js'

/** Rota de conexão autenticada do host DSH 0.2.2+. */
export const REDIS_API_ROUTE = '/api/dsh-redis/settings'

/** Rota de compatibilidade de loopback do webServer legado do host. */
export const REDIS_SETTINGS_ROUTE = '/_dsh/dsh-redis/settings'

const MAX_BODY_BYTES = 256 * 1024
const DEFAULT_TEST_TIMEOUT_MS = 8000
const LOOPBACK_ADDRS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]', '::ffff:127.0.0.1'])
const CONFIG_KEYS = [
  'connections',
  'pool',
  'executor',
  'codec',
  'lock',
  'tools',
  'readOnly',
  'writeApproval',
  'maxKeys',
] as const

/** Visão mascarada de uma conexão devolvida ao painel (nunca contém senha nem a url original). */
export interface RedisSettingsConnectionView {
  name: string
  host: string
  port: number
  username: string
  db: number
  tls: boolean
  keyPrefix: string
  readOnly: boolean
  hasPassword: boolean
  passwordSource: 'config' | 'env' | 'none'
  passwordEnvVar: string
}

/** Visão das proteções devolvida ao painel. */
export interface RedisSettingsGuardrailsView {
  readOnly: boolean
  writeApproval: boolean
  /** Interruptor geral: false desliga todas as ferramentas de Redis para o modelo. */
  toolsEnabled: boolean
  allowDestructive: boolean
  maxKeys: number
  poolMin: number
  poolMax: number
  commandTimeoutMs: number
}

/** Snapshot completo devolvido por GET / POST. */
export interface RedisSettingsSnapshot {
  revision: string
  writable: boolean
  implicitLocalDefault: boolean
  connections: RedisSettingsConnectionView[]
  guardrails: RedisSettingsGuardrailsView
}

/** Resultado de um teste de conectividade. */
export type RedisSettingsTestResult =
  | { ok: true; durationMs: number }
  | { ok: false; durationMs: number; error: string }

/** Entrada de conexão em rascunho nos pedidos de salvamento/teste. */
export interface RedisSettingsConnectionInput {
  name?: string
  url?: string
  host?: string
  port?: number | string | null
  username?: string
  password?: string
  db?: number | string | null
  tls?: boolean | RedisTlsOptions | null
  keyPrefix?: string
  readOnly?: boolean
}

/** Operação única de settings.mutate do host. */
export interface RedisSettingsMutateOp {
  op: 'set'
  path: string[]
  value: unknown
}

/** Descritor de uma linha devolvida por settings.describe() do host. */
export interface RedisHostSettingsDescriptor {
  ns?: string
  revision?: number
  user?: Record<string, unknown>
  base?: Record<string, unknown>
  value?: Record<string, unknown>
}

/** Superfície mínima de duck typing do serviço settings do host. */
export interface RedisHostSettingsProvider {
  readonly writable?: boolean
  describe?(): RedisHostSettingsDescriptor[] | undefined
  mutate?(ns: string, ops: RedisSettingsMutateOp[], expectedRevision?: number): Promise<unknown>
  update?(ns: string, patch: Record<string, unknown>, expectedRevision?: number): Promise<unknown>
  replace?(ns: string, doc: Record<string, unknown>, expectedRevision?: number): Promise<unknown>
  configure?(options: { auto?: boolean }, fiber?: unknown): unknown
}

/** Contexto mínimo de plugin exigido pelo backend de configurações. */
export interface RedisSettingsContext {
  get?(name: string): unknown
  settings?: unknown
  fiber?: { entry?: { options?: { id?: string } } }
  inject?(deps: readonly string[], callback: (ctx: any) => void): unknown
  effect?(effect: () => (() => unknown) | void, label?: string): unknown
}

/** Sobrescritas opcionais ao criar o backend de configurações (para testes e extensão). */
export interface RedisSettingsBackendOptions {
  env?: NodeJS.ProcessEnv
  entryId?: string
  writable?: () => boolean
  getProvider?: () => RedisHostSettingsProvider | undefined
  testTimeoutMs?: number
}

/** Exceção do backend de configurações com status HTTP e código de erro legível por máquina. */
export class RedisSettingsError extends Error {
  readonly status: number
  readonly code: string
  constructor(message: string, status = 400, code = 'invalid') {
    super(message)
    this.name = 'RedisSettingsError'
    this.status = status
    this.code = code
  }
}

/** Interface da instância do backend de configurações. */
export interface RedisSettingsBackend {
  snapshot(): RedisSettingsSnapshot
  fetch(request: Request): Promise<Response>
  handle(req: IncomingMessage, res: ServerResponse): Promise<void>
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function cloneTls(tls: boolean | RedisTlsOptions): boolean | RedisTlsOptions {
  return isPlainObject(tls) ? { ...tls } : tls
}

function cloneConnection(conn: RedisConnectionConfig): RedisConnectionConfig {
  const out: RedisConnectionConfig = { ...conn }
  if (out.tls !== undefined) out.tls = cloneTls(out.tls)
  return out
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map((item) => stableStringify(item)).join(',') + ']'
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort()
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(obj[k])).join(',') + '}'
}

function entryIdOf(ctx: RedisSettingsContext | null | undefined, fallback = 'redis'): string {
  const id = ctx?.fiber?.entry?.options?.id
  return typeof id === 'string' && id.trim() !== '' ? id.trim() : fallback
}

function settingsProviderOf(
  ctx: RedisSettingsContext | null | undefined,
  extraProvider?: () => RedisHostSettingsProvider | undefined,
): RedisHostSettingsProvider | undefined {
  let provider: unknown
  try {
    provider = typeof ctx?.get === 'function' ? ctx.get('settings') : undefined
  } catch {
    provider = undefined
  }
  if (provider === undefined || provider === null) {
    try {
      provider = extraProvider?.()
    } catch {
      provider = undefined
    }
  }
  if (provider === undefined || provider === null) {
    try {
      provider = ctx?.settings
    } catch {
      provider = undefined
    }
  }
  return provider !== undefined && provider !== null ? (provider as RedisHostSettingsProvider) : undefined
}

function findDescriptor(
  provider: RedisHostSettingsProvider | undefined,
  entryId: string,
): RedisHostSettingsDescriptor | undefined {
  if (typeof provider?.describe !== 'function') return undefined
  try {
    const rows = provider.describe()
    if (!Array.isArray(rows)) return undefined
    return rows.find((row) => row !== undefined && row !== null && row.ns === entryId)
  } catch {
    return undefined
  }
}

function hostRevisionOf(provider: RedisHostSettingsProvider | undefined, entryId: string): number | undefined {
  const rev = findDescriptor(provider, entryId)?.revision
  return typeof rev === 'number' && Number.isFinite(rev) ? rev : undefined
}

function providerCanWrite(provider: RedisHostSettingsProvider | undefined): boolean {
  if (provider === undefined || provider.writable === false) return false
  return typeof provider.mutate === 'function'
    || typeof provider.update === 'function'
    || typeof provider.replace === 'function'
}

/** Extrai a senha em texto claro da configuração (campo direto ou credencial embutida na url). */
function extractConfigPassword(rawConn: Partial<RedisConnectionConfig> | undefined): string {
  if (!rawConn || typeof rawConn !== 'object') return ''
  if (typeof rawConn.password === 'string' && rawConn.password.trim() !== '') {
    return rawConn.password.trim()
  }
  if (typeof rawConn.url === 'string' && rawConn.url.trim() !== '') {
    return extractUrlPassword(rawConn.url)
  }
  return ''
}

function extractUrlPassword(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return ''
  const trimmed = rawUrl.trim()
  if (trimmed === '' || !/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return ''
  try {
    const parsed = new URL(trimmed)
    if (parsed.password === '') return ''
    try {
      return decodeURIComponent(parsed.password)
    } catch {
      return parsed.password
    }
  } catch {
    return ''
  }
}

function collectRawUrlPasswords(rawUrl: unknown, out: Set<string>): void {
  if (typeof rawUrl !== 'string') return
  const trimmed = rawUrl.trim()
  if (trimmed === '') return
  try {
    const parsed = new URL(trimmed)
    if (parsed.password !== '') {
      out.add(parsed.password)
      try {
        const decoded = decodeURIComponent(parsed.password)
        if (decoded !== '') out.add(decoded)
      } catch {
        // Ignore invalid percent encoding while collecting secrets.
      }
    }
  } catch {
    // Also grab raw user:pass@ pattern from malformed URLs so nothing leaks.
    const match = /:\/\/[^:@/\s]+:([^@/\s]+)@/.exec(trimmed)
    if (match?.[1]) out.add(match[1])
  }
}

function redactSecrets(message: string, secrets: Iterable<string>): string {
  // A URI tem a senha redigida pela própria forma: `redis://user:***@host`.
  let safe = message.replace(/(redis(?:s)?):\/\/([^:@/\s]+):([^@/\s]+)@/gi, '$1://$2:***@')
  // Segredos de 1 ou 2 caracteres também são redigidos: uma senha curta é válida no Redis, e
  // devolvê-la em claro numa mensagem de erro seria vazamento. A ordem é do mais longo para o
  // mais curto, para que um segredo que contém outro não seja cortado pela metade.
  const list = [...new Set([...secrets].filter((s) => typeof s === 'string' && s.length >= 1))]
    .sort((a, b) => b.length - a.length)
  for (const secret of list) {
    safe = safe.split(secret).join('[REDACTED]')
  }
  return safe
}

function extractErrorMessage(error: unknown): string {
  if (error instanceof AggregateError) {
    const parts = [
      typeof error.message === 'string' ? error.message.trim() : '',
      ...error.errors.map((sub) => (sub instanceof Error ? sub.message.trim() : String(sub).trim())),
    ].filter((part) => part !== '')
    if (parts.length > 0) return parts[0]
  }
  if (error instanceof Error) {
    if (error.message.trim() !== '') return error.message
    return error.name || 'Falha na conexão'
  }
  const str = String(error).trim()
  return str !== '' ? str : 'Falha na conexão'
}

function validateOriginHeader(origin: string, expectedRawHost: string): void {
  if (origin === 'dsh-app://app') return
  let source: URL
  try {
    source = new URL(origin)
  } catch {
    throw new RedisSettingsError('Execute esta ação a partir da página de configurações do DSH atual.', 403, 'origin')
  }
  if (!['http:', 'https:'].includes(source.protocol) || source.username || source.password || source.origin !== origin) {
    throw new RedisSettingsError('Execute esta ação a partir da página de configurações do DSH atual.', 403, 'origin')
  }
  let expected: URL
  try {
    expected = new URL(source.protocol + '//' + expectedRawHost.trim())
  } catch {
    throw new RedisSettingsError('Execute esta ação a partir da página de configurações do DSH atual.', 403, 'origin')
  }
  if (expected.username || expected.password || expected.pathname !== '/' || expected.search || expected.hash) {
    throw new RedisSettingsError('Execute esta ação a partir da página de configurações do DSH atual.', 403, 'origin')
  }
  if (source.host !== expected.host) {
    throw new RedisSettingsError('Execute esta ação a partir da página de configurações do DSH atual.', 403, 'origin')
  }
}

function validateCommonSecurityHeaders(params: {
  method: string
  header: string | undefined
  secFetchSite: string | undefined
  origin: string | undefined
  expectedHost: string
  contentType: string | undefined
}): void {
  if (params.method !== 'GET' && params.method !== 'POST') {
    throw new RedisSettingsError('Somente GET e POST são suportados.', 405, 'method')
  }
  if (params.header !== '1') {
    throw new RedisSettingsError('Execute esta ação a partir da página de configurações do DSH atual.', 403, 'origin')
  }
  const site = params.secFetchSite?.trim()
  if (site && site !== 'same-origin' && site !== 'none') {
    throw new RedisSettingsError('Execute esta ação a partir da página de configurações do DSH atual.', 403, 'origin')
  }
  const origin = params.origin?.trim()
  if (origin) {
    validateOriginHeader(origin, params.expectedHost)
  }
  if (params.method === 'POST') {
    const mediaType = (params.contentType ?? '').split(';')[0].trim().toLowerCase()
    if (mediaType !== 'application/json') {
      throw new RedisSettingsError('O pedido deve usar application/json.', 415, 'unsupported_media_type')
    }
  }
}

function carrierGuard(request: Request): void {
  let fallbackHost = ''
  try {
    fallbackHost = new URL(request.url).host
  } catch {
    fallbackHost = ''
  }
  const expectedHost = (request.headers.get('host') || fallbackHost).trim()
  validateCommonSecurityHeaders({
    method: request.method.toUpperCase(),
    header: request.headers.get('x-dsh-redis') ?? undefined,
    secFetchSite: request.headers.get('sec-fetch-site') ?? undefined,
    origin: request.headers.get('origin') ?? undefined,
    expectedHost,
    contentType: request.headers.get('content-type') ?? undefined,
  })
}

function strictSingleHeader(raw: string | string[] | undefined, headerName: string): string | undefined {
  if (raw === undefined) return undefined
  if (typeof raw === 'string') return raw
  if (Array.isArray(raw) && raw.length === 1) return raw[0]
  throw new RedisSettingsError('Cabeçalho de requisição duplicado: ' + headerName, 403, 'origin')
}

function loopbackRequestGuard(req: IncomingMessage): void {
  const remote = (req.socket?.remoteAddress ?? '').toLowerCase()
  if (!LOOPBACK_ADDRS.has(remote)) {
    throw new RedisSettingsError('O painel de configurações só permite acesso local.', 403, 'local_only')
  }
  const host = strictSingleHeader(req.headers.host, 'host')?.trim() ?? ''
  if (host === '') {
    throw new RedisSettingsError('O painel de configurações só permite acesso local.', 403, 'local_only')
  }
  let target: URL
  try {
    target = new URL('http://' + host)
  } catch {
    throw new RedisSettingsError('Endereço da requisição inválido.', 403, 'local_only')
  }
  if (
    !LOOPBACK_HOSTS.has(target.hostname.toLowerCase())
    || target.username
    || target.password
    || target.pathname !== '/'
    || target.search
    || target.hash
  ) {
    throw new RedisSettingsError('O painel de configurações só permite acesso local.', 403, 'local_only')
  }
  validateCommonSecurityHeaders({
    method: (req.method ?? '').toUpperCase(),
    header: strictSingleHeader(req.headers['x-dsh-redis'], 'x-dsh-redis'),
    secFetchSite: strictSingleHeader(req.headers['sec-fetch-site'], 'sec-fetch-site'),
    origin: strictSingleHeader(req.headers.origin, 'origin'),
    expectedHost: host,
    contentType: strictSingleHeader(req.headers['content-type'], 'content-type'),
  })
}

function parseJsonObjectBody(rawText: string): Record<string, unknown> {
  let value: unknown
  try {
    value = JSON.parse(rawText)
  } catch {
    throw new RedisSettingsError('O conteúdo da requisição não é um JSON válido.', 400, 'invalid_json')
  }
  if (!isPlainObject(value)) {
    throw new RedisSettingsError('O conteúdo da requisição deve ser um objeto JSON.', 400, 'invalid_json')
  }
  return value
}

async function readWebBody(request: Request): Promise<Record<string, unknown>> {
  const reader = request.body?.getReader()
  if (!reader) {
    throw new RedisSettingsError('O conteúdo da requisição não é um JSON válido.', 400, 'invalid_json')
  }
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      request.signal?.throwIfAborted?.()
      const { value, done } = await reader.read()
      if (done) break
      if (value) {
        total += value.byteLength
        if (total > MAX_BODY_BYTES) {
          await reader.cancel().catch(() => {})
          throw new RedisSettingsError('O conteúdo da requisição excede o limite de 256 KiB.', 413, 'body_too_large')
        }
        chunks.push(value)
      }
    }
  } finally {
    try {
      reader.releaseLock()
    } catch {
      // Stream may already be cancelled/closed.
    }
  }
  return parseJsonObjectBody(Buffer.concat(chunks).toString('utf8'))
}

function readNodeBody(req: IncomingMessage, signal: AbortSignal): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let length = 0
    const chunks: Buffer[] = []
    const cleanup = () => {
      req.off('data', onData)
      req.off('end', onEnd)
      req.off('error', onError)
      signal.removeEventListener('abort', onAbort)
    }
    const fail = (reason: unknown) => {
      cleanup()
      reject(reason)
    }
    const onData = (chunk: Buffer | Uint8Array | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      length += buf.length
      if (length > MAX_BODY_BYTES) {
        chunks.length = 0
        fail(new RedisSettingsError('O conteúdo da requisição excede o limite de 256 KiB.', 413, 'body_too_large'))
        req.resume()
        return
      }
      chunks.push(buf)
    }
    const onError = (err: Error) => fail(err)
    const onAbort = () => fail(signal.reason ?? new Error('Requisição cancelada'))
    const onEnd = () => {
      cleanup()
      try {
        resolve(parseJsonObjectBody(Buffer.concat(chunks).toString('utf8')))
      } catch (err) {
        reject(err)
      }
    }
    if (signal.aborted) {
      fail(signal.reason ?? new Error('Requisição cancelada'))
      return
    }
    req.on('data', onData)
    req.on('end', onEnd)
    req.on('error', onError)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

function parseOptionalPort(rawPort: unknown): number | undefined {
  if (rawPort === undefined || rawPort === null || rawPort === '') return undefined
  if (typeof rawPort === 'number') {
    if (!Number.isInteger(rawPort) || rawPort < 1 || rawPort > 65535) {
      throw new RedisSettingsError('A porta da conexão deve ser um número inteiro entre 1–65535.', 400, 'invalid')
    }
    return rawPort
  }
  if (typeof rawPort === 'string') {
    const trimmed = rawPort.trim()
    if (trimmed === '') return undefined
    if (!/^\d+$/.test(trimmed)) {
      throw new RedisSettingsError('A porta da conexão deve ser um número inteiro entre 1–65535.', 400, 'invalid')
    }
    const parsed = Number(trimmed)
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
      throw new RedisSettingsError('A porta da conexão deve ser um número inteiro entre 1–65535.', 400, 'invalid')
    }
    return parsed
  }
  throw new RedisSettingsError('A porta da conexão deve ser um número inteiro entre 1–65535.', 400, 'invalid')
}

function parseOptionalDb(rawDb: unknown): number | undefined {
  if (rawDb === undefined || rawDb === null || rawDb === '') return undefined
  const value = typeof rawDb === 'number' ? rawDb : Number(String(rawDb).trim())
  if (!Number.isInteger(value) || value < 0) {
    throw new RedisSettingsError('O banco lógico (db) deve ser um inteiro maior ou igual a 0.', 400, 'invalid')
  }
  return value
}

function optionalTextField(obj: Record<string, unknown>, key: string): string | undefined {
  const val = obj[key]
  if (val === undefined || val === null) return undefined
  if (typeof val !== 'string') {
    throw new RedisSettingsError('O campo de conexão ' + key + ' deve ser uma string.', 400, 'invalid')
  }
  const trimmed = val.trim()
  return trimmed !== '' ? trimmed : undefined
}

function normalizeDraftConnection(
  rawInput: Record<string, unknown>,
  options: {
    existingPassword: string
    clearPassword: boolean
    fallbackName?: string
  },
): { validationCandidate: RedisConnectionConfig; clearPassword: boolean } {
  const rawName = rawInput.name
  if (rawName !== undefined && rawName !== null && typeof rawName !== 'string') {
    throw new RedisSettingsError('O nome da conexão (name) deve ser uma string.', 400, 'invalid')
  }
  const trimmedName = typeof rawName === 'string' ? rawName.trim() : ''
  const name = trimmedName !== '' ? trimmedName : (options.fallbackName ?? '')

  const url = optionalTextField(rawInput, 'url')
  const host = optionalTextField(rawInput, 'host')
  const port = parseOptionalPort(rawInput.port)
  const username = optionalTextField(rawInput, 'username')
  const db = parseOptionalDb(rawInput.db)
  const keyPrefix = optionalTextField(rawInput, 'keyPrefix') ?? ''
  const directPassword = optionalTextField(rawInput, 'password') ?? ''

  if (rawInput.readOnly !== undefined && typeof rawInput.readOnly !== 'boolean') {
    throw new RedisSettingsError('O campo de conexão readOnly deve ser booleano.', 400, 'invalid')
  }

  let tls: boolean | RedisTlsOptions | undefined
  if (rawInput.tls !== undefined && rawInput.tls !== null && rawInput.tls !== '') {
    if (typeof rawInput.tls === 'boolean') {
      tls = rawInput.tls
    } else if (isPlainObject(rawInput.tls)) {
      tls = rawInput.tls as RedisTlsOptions
    } else {
      throw new RedisSettingsError('O campo de conexão tls deve ser booleano ou um objeto.', 400, 'invalid')
    }
  }

  const candidate: RedisConnectionConfig = {
    name,
    ...(url !== undefined ? { url } : {}),
    ...(host !== undefined ? { host } : {}),
    ...(port !== undefined ? { port } : {}),
    ...(username !== undefined ? { username } : {}),
    ...(db !== undefined ? { db } : {}),
    ...(keyPrefix !== '' ? { keyPrefix } : {}),
    ...(rawInput.readOnly === true ? { readOnly: true } : {}),
    ...(tls !== undefined ? { tls } : {}),
  }

  if (!options.clearPassword) {
    if (directPassword !== '') {
      candidate.password = directPassword
    } else if (options.existingPassword !== '') {
      candidate.password = options.existingPassword
    }
  }

  return { validationCandidate: candidate, clearPassword: options.clearPassword }
}

/** Converte a conexão validada na forma persistida (sem a url original e sem credenciais embutidas). */
function toPersistedConnection(
  validationCandidate: RedisConnectionConfig,
  clearPassword: boolean,
): RedisConnectionConfig {
  // Resolve com um env VAZIO: as variáveis de ambiente do runtime nunca são copiadas para a
  // configuração persistida.
  const resolvedNoEnv = resolveConfig({ connections: [validationCandidate] }, {}).connections[0]
  const password = clearPassword ? '' : (resolvedNoEnv.password ?? '')
  return {
    name: resolvedNoEnv.name,
    host: resolvedNoEnv.host,
    port: resolvedNoEnv.port,
    ...(resolvedNoEnv.username ? { username: resolvedNoEnv.username } : {}),
    ...(password !== '' ? { password } : {}),
    db: resolvedNoEnv.db,
    tls: resolvedNoEnv.tls,
    ...(resolvedNoEnv.keyPrefix !== '' ? { keyPrefix: resolvedNoEnv.keyPrefix } : {}),
    ...(resolvedNoEnv.readOnly === true ? { readOnly: true } : {}),
  }
}

function toJsonResponse(status: number, body: unknown, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(extraHeaders ?? {}),
    },
  })
}

/** Aplica uma lista de operações de caminho aninhado sobre um objeto. */
function applyOps(base: Record<string, unknown>, ops: RedisSettingsMutateOp[]): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base }
  for (const op of ops) {
    let cursor = out
    for (let i = 0; i < op.path.length - 1; i++) {
      const key = op.path[i]
      const next = cursor[key]
      cursor[key] = isPlainObject(next) ? { ...next } : {}
      cursor = cursor[key] as Record<string, unknown>
    }
    const last = op.path[op.path.length - 1]
    cursor[last] = op.value
  }
  return out
}

/**
 * Constrói o backend do painel de configurações do dsh-redis: expõe snapshot(), fetch(Request) e
 * handle(req, res).
 */
export function createRedisSettingsBackend(
  ctx: RedisSettingsContext | null | undefined,
  config?: RedisConfig | null | (() => RedisConfig | null | undefined),
  options: RedisSettingsBackendOptions = {},
): RedisSettingsBackend {
  const env = options.env ?? process.env
  const entryId = entryIdOf(ctx, options.entryId ?? 'redis')
  const testTimeoutMs = Math.max(50, options.testTimeoutMs ?? DEFAULT_TEST_TIMEOUT_MS)
  const staticLive = typeof config === 'function' ? undefined : liveConfig((config ?? {}) as RedisConfig)

  const readLiveRawConfig = (): RedisConfig => {
    const source = typeof config === 'function'
      ? liveConfig((config() ?? {}) as RedisConfig)
      : (staticLive as RedisConfig)
    const raw: RedisConfig = {}
    if (source.connections !== undefined) raw.connections = source.connections
    if (source.pool !== undefined) raw.pool = source.pool
    if (source.executor !== undefined) raw.executor = source.executor
    if (source.codec !== undefined) raw.codec = source.codec
    if (source.lock !== undefined) raw.lock = source.lock
    if (source.tools !== undefined) raw.tools = source.tools
    if (source.readOnly !== undefined) raw.readOnly = source.readOnly
    if (source.writeApproval !== undefined) raw.writeApproval = source.writeApproval
    if (source.maxKeys !== undefined) raw.maxKeys = source.maxKeys
    return raw
  }

  const rawConnectionsOf = (raw: RedisConfig): RedisConnectionConfig[] => {
    if (!Array.isArray(raw.connections)) return []
    return raw.connections
      .filter((item): item is RedisConnectionConfig => typeof item === 'object' && item !== null)
      .map((item) => cloneConnection(item))
  }

  const getProvider = (): RedisHostSettingsProvider | undefined => settingsProviderOf(ctx, options.getProvider)

  const isWritable = (): boolean => {
    if (options.writable !== undefined) return options.writable() !== false
    return providerCanWrite(getProvider())
  }

  const computeRevision = (raw: RedisConfig): string => {
    const hostRev = hostRevisionOf(getProvider(), entryId)
    return createHash('sha256')
      .update(stableStringify({ hostRev: hostRev ?? null, config: raw }))
      .digest('hex')
      .slice(0, 24)
  }

  const collectKnownSecrets = (extraConn?: Record<string, unknown>): Set<string> => {
    const secrets = new Set<string>()
    try {
      const raw = readLiveRawConfig()
      for (const conn of rawConnectionsOf(raw)) {
        if (typeof conn.password === 'string' && conn.password.trim() !== '') {
          secrets.add(conn.password.trim())
        }
        collectRawUrlPasswords(conn.url, secrets)
        if (typeof conn.name === 'string' && conn.name.trim() !== '') {
          const envPw = env[passwordEnvName(conn.name.trim())]?.trim()
          if (envPw) secrets.add(envPw)
        }
      }
    } catch {
      // Best-effort secret collection.
    }
    if (extraConn) {
      if (typeof extraConn.password === 'string' && extraConn.password.trim() !== '') {
        secrets.add(extraConn.password.trim())
      }
      collectRawUrlPasswords(extraConn.url, secrets)
      if (typeof extraConn.name === 'string' && extraConn.name.trim() !== '') {
        const envPw = env[passwordEnvName(extraConn.name.trim())]?.trim()
        if (envPw) secrets.add(envPw)
      }
    }
    return secrets
  }

  const snapshot = (): RedisSettingsSnapshot => {
    const raw = readLiveRawConfig()
    const resolved = resolveConfig(raw, env)
    const resolvedNoEnv = resolveConfig(raw, {})
    const implicitLocalDefault = resolved.implicitLocalDefault === true

    const connections: RedisSettingsConnectionView[] = implicitLocalDefault
      ? []
      : resolved.connections.map((conn, idx) => {
        const noEnvConn = resolvedNoEnv.connections[idx]
        const envVar = passwordEnvName(conn.name)
        const hasConfigPassword = (noEnvConn?.password ?? '') !== ''
        const hasEnvPassword = (env[envVar]?.trim() ?? '') !== ''
        const passwordSource: 'config' | 'env' | 'none' = hasConfigPassword
          ? 'config'
          : (hasEnvPassword ? 'env' : 'none')
        return {
          name: conn.name,
          host: conn.host,
          port: conn.port,
          username: conn.username,
          db: conn.db,
          tls: conn.tls !== false,
          keyPrefix: conn.keyPrefix,
          readOnly: conn.readOnly === true,
          hasPassword: passwordSource !== 'none',
          passwordSource,
          passwordEnvVar: envVar,
        }
      })

    return {
      revision: computeRevision(raw),
      writable: isWritable(),
      implicitLocalDefault,
      connections,
      guardrails: {
        readOnly: resolved.readOnly,
        writeApproval: resolved.writeApproval,
        toolsEnabled: resolved.tools.enabled,
        allowDestructive: resolved.tools.allowDestructive,
        maxKeys: resolved.maxKeys,
        poolMin: resolved.pool.min,
        poolMax: resolved.pool.max,
        commandTimeoutMs: resolved.executor.timeoutMs,
      },
    }
  }

  const persistOps = async (ops: RedisSettingsMutateOp[], currentRaw: RedisConfig): Promise<void> => {
    const provider = getProvider()
    if (!providerCanWrite(provider)) {
      throw new RedisSettingsError('A configuração atual é somente leitura; não é possível salvar as configurações.', 403, 'readonly')
    }
    const p = provider!
    const hostRev = hostRevisionOf(p, entryId)
    try {
      if (typeof p.mutate === 'function' && hostRev !== undefined) {
        await p.mutate(entryId, ops, hostRev)
      } else if (typeof p.update === 'function') {
        // A revisão vai junto: sem ela, uma escrita concorrente de outro processo seria apagada
        // em silêncio (a atualização por caminho do host é o caminho preferido, mas esta rota é o
        // reserva para hosts que não expõem `mutate`).
        await p.update(entryId, applyOps({}, ops), hostRev)
      } else if (typeof p.replace === 'function') {
        const descriptor = findDescriptor(p, entryId)
        const baseDoc: Record<string, unknown> = isPlainObject(descriptor?.user) ? { ...descriptor.user } : {}
        for (const key of CONFIG_KEYS) {
          if (currentRaw[key] !== undefined) baseDoc[key] = currentRaw[key]
        }
        await p.replace(entryId, applyOps(baseDoc, ops), hostRev ?? 0)
      } else if (typeof p.mutate === 'function') {
        await p.mutate(entryId, ops, 0)
      } else {
        throw new RedisSettingsError('O host atual não suporta salvar configurações.', 403, 'readonly')
      }
    } catch (error) {
      if (error instanceof RedisSettingsError) throw error
      const code = (error as { code?: unknown })?.code
      if (code === 'SETTINGS_CONFLICT' || code === 'conflict') {
        throw new RedisSettingsError('A configuração foi alterada por outra operação. Recarregue antes de salvar.', 409, 'conflict')
      }
      throw error
    }
  }

  // Serializa as mutações concorrentes para que duas gravações simultâneas não contornem o
  // bloqueio otimista de revisão.
  let writeTail: Promise<void> = Promise.resolve()
  const runSerializedWrite = async <T>(signal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> => {
    const prev = writeTail
    let release!: () => void
    writeTail = new Promise<void>((resolve) => {
      release = resolve
    })
    await prev
    try {
      signal?.throwIfAborted()
      return await work()
    } finally {
      release()
    }
  }

  const assertWritableAndRevision = (body: Record<string, unknown>, currentRaw: RedisConfig): void => {
    if (!isWritable()) {
      throw new RedisSettingsError('A configuração atual é somente leitura; não é possível salvar as alterações.', 403, 'readonly')
    }
    const revision = typeof body.revision === 'string' ? body.revision.trim() : ''
    const currentRevision = computeRevision(currentRaw)
    if (revision === '' || revision !== currentRevision) {
      throw new RedisSettingsError('A configuração mudou. Recarregue antes de salvar.', 409, 'conflict')
    }
  }

  const handleSaveConnection = async (
    body: Record<string, unknown>,
    signal: AbortSignal | undefined,
  ): Promise<{ saved: string }> => {
    return await runSerializedWrite(signal, async () => {
      const currentRaw = readLiveRawConfig()
      assertWritableAndRevision(body, currentRaw)
      if (!isPlainObject(body.connection)) {
        throw new RedisSettingsError('Falta a configuração da conexão (connection).', 400, 'invalid')
      }
      const existingList = rawConnectionsOf(currentRaw)
      const originalName = typeof body.originalName === 'string' && body.originalName.trim() !== ''
        ? body.originalName.trim()
        : undefined
      let existingIndex = -1
      if (originalName !== undefined) {
        existingIndex = existingList.findIndex(
          (item) => typeof item.name === 'string' && item.name.trim().toLowerCase() === originalName.toLowerCase(),
        )
        if (existingIndex === -1) {
          throw new RedisSettingsError('Conexão não encontrada: ' + originalName, 404, 'not_found')
        }
      }
      const existingConn = existingIndex >= 0 ? existingList[existingIndex] : undefined
      const existingPassword = extractConfigPassword(existingConn)
      const clearPassword = body.clearPassword === true

      const { validationCandidate } = normalizeDraftConnection(body.connection, {
        existingPassword,
        clearPassword,
      })

      const validationList = existingIndex >= 0
        ? existingList.map((item, idx) => (idx === existingIndex ? validationCandidate : item))
        : [...existingList, validationCandidate]

      // Valida a configuração resultante completa ANTES de persistir qualquer coisa.
      try {
        resolveConfig({ ...currentRaw, connections: validationList }, env)
      } catch (error) {
        throw new RedisSettingsError(extractErrorMessage(error), 400, 'invalid')
      }

      const persistedConn = toPersistedConnection(validationCandidate, clearPassword)
      const nextConnections = existingIndex >= 0
        ? existingList.map((item, idx) => (idx === existingIndex ? persistedConn : item))
        : [...existingList, persistedConn]

      try {
        resolveConfig({ ...currentRaw, connections: nextConnections }, env)
      } catch (error) {
        throw new RedisSettingsError(extractErrorMessage(error), 400, 'invalid')
      }

      signal?.throwIfAborted()
      await persistOps([{ op: 'set', path: ['connections'], value: nextConnections }], currentRaw)
      return { saved: persistedConn.name }
    })
  }

  const handleRemoveConnection = async (
    body: Record<string, unknown>,
    signal: AbortSignal | undefined,
  ): Promise<{ removed: string }> => {
    return await runSerializedWrite(signal, async () => {
      const currentRaw = readLiveRawConfig()
      assertWritableAndRevision(body, currentRaw)
      const targetName = typeof body.name === 'string' ? body.name.trim() : ''
      if (targetName === '') {
        throw new RedisSettingsError('Informe o nome da conexão a remover.', 400, 'invalid')
      }
      const existingList = rawConnectionsOf(currentRaw)
      const idx = existingList.findIndex(
        (item) => typeof item.name === 'string' && item.name.trim().toLowerCase() === targetName.toLowerCase(),
      )
      if (idx === -1) {
        throw new RedisSettingsError('Conexão não encontrada', 404, 'not_found')
      }
      const removedName = existingList[idx].name
      const nextConnections = existingList.filter((_, i) => i !== idx)
      try {
        resolveConfig({ ...currentRaw, connections: nextConnections }, env)
      } catch (error) {
        throw new RedisSettingsError(extractErrorMessage(error), 400, 'invalid')
      }
      signal?.throwIfAborted()
      await persistOps([{ op: 'set', path: ['connections'], value: nextConnections }], currentRaw)
      return { removed: removedName }
    })
  }

  const handleTestConnection = async (
    body: Record<string, unknown>,
    outerSignal: AbortSignal | undefined,
  ): Promise<{ test: RedisSettingsTestResult }> => {
    const currentRaw = readLiveRawConfig()
    const existingList = rawConnectionsOf(currentRaw)
    const secrets = collectKnownSecrets(isPlainObject(body.connection) ? body.connection : undefined)
    const currentResolved = resolveConfig(currentRaw, env)

    let targetConn: ResolvedRedisConnection
    if (isPlainObject(body.connection)) {
      const lookupName = (typeof body.originalName === 'string' && body.originalName.trim() !== ''
        ? body.originalName.trim()
        : undefined)
        ?? (typeof body.name === 'string' && body.name.trim() !== '' ? body.name.trim() : undefined)
      const existingConn = lookupName !== undefined
        ? existingList.find(
          (item) => typeof item.name === 'string' && item.name.trim().toLowerCase() === lookupName.toLowerCase(),
        )
        : undefined
      const existingPassword = extractConfigPassword(existingConn)
      if (existingPassword !== '') secrets.add(existingPassword)
      const clearPassword = body.clearPassword === true
      const { validationCandidate } = normalizeDraftConnection(body.connection, {
        existingPassword,
        clearPassword,
        fallbackName: lookupName ?? '__draft__',
      })
      try {
        targetConn = resolveConfig({ connections: [validationCandidate] }, env).connections[0]
      } catch (error) {
        throw new RedisSettingsError(redactSecrets(extractErrorMessage(error), secrets), 400, 'invalid')
      }
    } else {
      const targetName = typeof body.name === 'string' ? body.name.trim() : ''
      if (targetName === '') {
        throw new RedisSettingsError('Informe o nome da conexão a testar ou um rascunho de conexão.', 400, 'invalid')
      }
      const matched = currentResolved.connections.find(
        (item) => item.name.toLowerCase() === targetName.toLowerCase(),
      )
      if (matched === undefined) {
        throw new RedisSettingsError('Conexão não encontrada', 404, 'not_found')
      }
      targetConn = matched
    }

    if (typeof targetConn.password === 'string' && targetConn.password !== '') {
      secrets.add(targetConn.password)
    }

    outerSignal?.throwIfAborted()
    const t0 = performance.now()
    // Serviço temporário, com um único comando em voo: o teste não abre um pool permanente.
    const probe = createRedis({
      connection: targetConn,
      pool: { min: 0, max: 1, idleTimeoutMs: 1_000, healthCheckMs: 0 },
      executor: {
        coreSize: 1,
        maxSize: 1,
        queueCapacity: 1,
        timeoutMs: testTimeoutMs,
        rejectPolicy: 'abort',
        retry: { maxAttempts: 1, backoffMs: 0 },
      },
      codec: currentResolved.codec,
      lock: currentResolved.lock,
    })
    try {
      await probe.ping()
      const durationMs = Math.max(0, Math.round(performance.now() - t0))
      return { test: { ok: true, durationMs } }
    } catch (error) {
      const durationMs = Math.max(0, Math.round(performance.now() - t0))
      const annotated = annotateRedisError(new Error(extractErrorMessage(error))).message
      return { test: { ok: false, durationMs, error: redactSecrets(annotated, secrets) } }
    } finally {
      await probe.dispose().catch(() => {})
    }
  }

  const handleSaveGuardrails = async (
    body: Record<string, unknown>,
    signal: AbortSignal | undefined,
  ): Promise<{ saved: true }> => {
    return await runSerializedWrite(signal, async () => {
      const currentRaw = readLiveRawConfig()
      assertWritableAndRevision(body, currentRaw)
      const currentResolved = resolveConfig(currentRaw, env)

      if (body.readOnly !== undefined && typeof body.readOnly !== 'boolean') {
        throw new RedisSettingsError('readOnly deve ser booleano.', 400, 'invalid')
      }
      if (body.writeApproval !== undefined && typeof body.writeApproval !== 'boolean') {
        throw new RedisSettingsError('writeApproval deve ser booleano.', 400, 'invalid')
      }
      if (body.allowDestructive !== undefined && typeof body.allowDestructive !== 'boolean') {
        throw new RedisSettingsError('allowDestructive deve ser booleano.', 400, 'invalid')
      }
      if (body.toolsEnabled !== undefined && typeof body.toolsEnabled !== 'boolean') {
        throw new RedisSettingsError('toolsEnabled deve ser booleano.', 400, 'invalid')
      }

      const rawMaxKeys = body.maxKeys !== undefined ? body.maxKeys : currentResolved.maxKeys
      const rawPoolMin = body.poolMin !== undefined ? body.poolMin : currentResolved.pool.min
      const rawPoolMax = body.poolMax !== undefined ? body.poolMax : currentResolved.pool.max
      const rawTimeoutMs = body.commandTimeoutMs !== undefined ? body.commandTimeoutMs : currentResolved.executor.timeoutMs

      const candidateConfig: RedisConfig = {
        ...currentRaw,
        maxKeys: rawMaxKeys as number,
        readOnly: body.readOnly !== undefined ? body.readOnly : currentResolved.readOnly,
        writeApproval: body.writeApproval !== undefined ? body.writeApproval : currentResolved.writeApproval,
        tools: {
          ...currentRaw.tools,
          enabled: body.toolsEnabled !== undefined
            ? body.toolsEnabled
            : currentResolved.tools.enabled,
          allowDestructive: body.allowDestructive !== undefined
            ? body.allowDestructive
            : currentResolved.tools.allowDestructive,
        },
        pool: { ...currentRaw.pool, min: rawPoolMin as number, max: rawPoolMax as number },
        executor: { ...currentRaw.executor, timeoutMs: rawTimeoutMs as number },
      }

      let resolvedCandidate
      try {
        resolvedCandidate = resolveConfig(candidateConfig, env)
      } catch (error) {
        throw new RedisSettingsError(extractErrorMessage(error), 400, 'invalid')
      }

      const ops: RedisSettingsMutateOp[] = [
        { op: 'set', path: ['readOnly'], value: resolvedCandidate.readOnly },
        { op: 'set', path: ['writeApproval'], value: resolvedCandidate.writeApproval },
        { op: 'set', path: ['tools', 'enabled'], value: resolvedCandidate.tools.enabled },
        { op: 'set', path: ['tools', 'allowDestructive'], value: resolvedCandidate.tools.allowDestructive },
        { op: 'set', path: ['maxKeys'], value: resolvedCandidate.maxKeys },
        { op: 'set', path: ['pool', 'min'], value: resolvedCandidate.pool.min },
        { op: 'set', path: ['pool', 'max'], value: resolvedCandidate.pool.max },
        { op: 'set', path: ['executor', 'timeoutMs'], value: resolvedCandidate.executor.timeoutMs },
      ]

      signal?.throwIfAborted()
      await persistOps(ops, currentRaw)
      return { saved: true }
    })
  }

  const dispatch = async (
    body: Record<string, unknown>,
    signal: AbortSignal | undefined,
  ): Promise<Record<string, unknown>> => {
    const action = typeof body.action === 'string' ? body.action.trim() : ''
    if (action === 'saveConnection') return await handleSaveConnection(body, signal)
    if (action === 'removeConnection') return await handleRemoveConnection(body, signal)
    if (action === 'testConnection') return await handleTestConnection(body, signal)
    if (action === 'saveGuardrails') return await handleSaveGuardrails(body, signal)
    throw new RedisSettingsError('Operação desconhecida.', 400, 'invalid_action')
  }

  const formatErrorPayload = (error: unknown, includeSnapshot: boolean): { status: number; payload: Record<string, unknown>; extraHeaders?: Record<string, string> } => {
    const status = error instanceof RedisSettingsError ? error.status : 400
    const code = error instanceof RedisSettingsError ? error.code : 'invalid'
    const secrets = collectKnownSecrets()
    const message = redactSecrets(extractErrorMessage(error), secrets)
    let state: RedisSettingsSnapshot | undefined
    if (includeSnapshot) {
      try {
        state = snapshot()
      } catch {
        // Malformed saved config must not hide the original error.
      }
    }
    const payload: Record<string, unknown> = {
      error: message,
      code,
      ...(state !== undefined ? { snapshot: state } : {}),
    }
    return {
      status,
      payload,
      ...(status === 405 ? { extraHeaders: { Allow: 'GET, POST' } } : {}),
    }
  }

  return {
    snapshot,

    /** Chamado pelo pipeline de conexão autenticada do host (/api/dsh-redis/settings). */
    async fetch(request: Request): Promise<Response> {
      try {
        carrierGuard(request)
      } catch (error) {
        const { status, payload, extraHeaders } = formatErrorPayload(error, false)
        return toJsonResponse(status, payload, extraHeaders)
      }
      try {
        request.signal?.throwIfAborted?.()
        if (request.method.toUpperCase() === 'GET') {
          return toJsonResponse(200, { snapshot: snapshot() })
        }
        const body = await readWebBody(request)
        const result = await dispatch(body, request.signal)
        request.signal?.throwIfAborted?.()
        return toJsonResponse(200, { ...result, snapshot: snapshot() })
      } catch (error) {
        if (request.signal?.aborted) throw error
        const { status, payload, extraHeaders } = formatErrorPayload(error, true)
        return toJsonResponse(status, payload, extraHeaders)
      }
    },

    /** Chamado pelo wrapper de webServer já autenticado pela conexão do host. */
    async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
      const controller = new AbortController()
      const onAbort = () => {
        if (!res.writableFinished) controller.abort(new Error('Requisição cancelada'))
      }
      req.on('aborted', onAbort)
      res.on('close', onAbort)
      const send = (status: number, value: unknown, extraHeaders?: Record<string, string>) => {
        if (res.destroyed) return
        res.writeHead(status, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          ...(extraHeaders ?? {}),
        })
        res.end(JSON.stringify(value))
      }
      let guarded = false
      try {
        loopbackRequestGuard(req)
        guarded = true
        if ((req.method ?? '').toUpperCase() === 'GET') {
          send(200, { snapshot: snapshot() })
        } else {
          const body = await readNodeBody(req, controller.signal)
          const result = await dispatch(body, controller.signal)
          if (!controller.signal.aborted) {
            send(200, { ...result, snapshot: snapshot() })
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          const { status, payload, extraHeaders } = formatErrorPayload(error, guarded)
          send(status, payload, extraHeaders)
        }
      } finally {
        req.off('aborted', onAbort)
        res.off('close', onAbort)
      }
    },
  }
}

/**
 * Monta as rotas de configurações na connection (/api/dsh-redis/settings) e no webServer
 * (/_dsh/dsh-redis/settings) do host. Devolve a função de limpeza que desmonta todas as rotas.
 */
export function installRedisSettingsWeb(
  ctx: { inject?: Function } | null | undefined,
  backend: RedisSettingsBackend,
): () => void {
  const disposers: Array<() => void> = []
  const track = (handle: unknown): void => {
    if (typeof handle === 'function') {
      let done = false
      disposers.push(() => {
        if (done) return
        done = true
        ;(handle as () => void)()
      })
    } else if (handle !== null && typeof handle === 'object' && typeof (handle as { dispose?: unknown }).dispose === 'function') {
      let done = false
      disposers.push(() => {
        if (done) return
        done = true
        ;(handle as { dispose(): void }).dispose()
      })
    }
  }

  if (typeof ctx?.inject === 'function') {
    track(ctx.inject(['connection'], (host: any) => {
      const mount = () => host?.connection?.fetch?.register?.({
        path: REDIS_API_ROUTE,
        methods: ['GET', 'POST'],
        requestBody: 'buffered',
        fetch: (request: Request) => backend.fetch(request),
      })
      if (typeof host?.effect === 'function') {
        host.effect(() => {
          const off = mount()
          return typeof off === 'function' ? off : undefined
        }, 'dsh-redis: api route')
      } else {
        track(mount())
      }
    }))

    track(ctx.inject(['webServer', 'connection'], (webCtx: any) => {
      const handleAuthenticated = (req: IncomingMessage, res: ServerResponse): Promise<void> | void => {
        // O loopback e o cabeçalho X-DSH-REDIS protegem a origem da requisição, mas não provam que
        // quem chama está autenticado no host. As rotas cruas do webServer furam o pipeline de
        // conexão /api, por isso o mesmo verificador do host roda aqui.
        let rejection: unknown = 403
        try {
          const connection = webCtx?.connection
          if (typeof connection?.requestRejection === 'function') {
            rejection = connection.requestRejection({ headers: req.headers ?? {} })
          }
        } catch {
          // Um verificador ausente ou com falha nunca pode cair para acesso só por loopback.
        }
        if (rejection !== undefined) {
          res.writeHead(rejection === 401 ? 401 : 403, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          })
          res.end(JSON.stringify({ error: 'Autentique-se primeiro no host DSH.', code: 'unauthorized' }))
          return
        }
        return backend.handle(req, res)
      }
      const mount = () => webCtx?.webServer?.register?.({
        kind: 'exact',
        path: REDIS_SETTINGS_ROUTE,
        handler: handleAuthenticated,
      })
      if (typeof webCtx?.effect === 'function') {
        webCtx.effect(() => {
          const off = mount()
          return typeof off === 'function' ? off : undefined
        }, 'dsh-redis: settings route')
      } else {
        track(mount())
      }
    }))
  }

  return () => {
    for (const off of disposers.splice(0)) off()
  }
}
