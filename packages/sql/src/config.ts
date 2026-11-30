/**
 * Resolução de configuração do mcode-sql: definição de múltiplas conexões, limite de linhas,
 * modo somente leitura, política de aprovação de escrita e mascaramento de colunas sensíveis.
 *
 * @module mcode-sql/config
 */

/** Opções de TLS/SSL da conexão de banco de dados. */
export type SqlSslOption =
  | boolean
  | 'disable'
  | 'allow'
  | 'prefer'
  | 'require'
  | 'verify-ca'
  | 'verify-full'
  | { rejectUnauthorized?: boolean; ca?: string }

/** Padrões internos de correspondência de colunas sensíveis usados com redactColumns: true (correspondência de substring sem diferenciar maiúsculas de minúsculas). */
export const DEFAULT_REDACT_COLUMN_PATTERNS: readonly string[] = Object.freeze([
  'password',
  'passwd',
  'pwd',
  'secret',
  'token',
  'api_key',
  'apikey',
  'access_key',
  'private_key',
  'credential',
  'auth_key',
  'session_key',
])

/** Uma conexão de banco de dados (configuração em linha). */
export interface SqlConnectionConfig {
  name: string
  engine: 'sqlite' | 'mysql' | 'postgres'
  file?: string
  url?: string
  host?: string
  port?: number
  user?: string
  password?: string
  database?: string
  readOnly?: boolean
  ssl?: SqlSslOption
}

/** Referência de tabela resolvida (schema opcional + nome da tabela). */
export interface ParsedTableRef {
  schema?: string
  table: string
}

/** Configuração em linha do plugin. */
export interface SqlConfig {
  connections?: SqlConnectionConfig[]
  maxRows?: number
  readOnly?: boolean
  writeApproval?: boolean
  queryTimeoutMs?: number
  execTimeoutMs?: number
  redactColumns?: boolean | string[]
}

/** Configuração resolvida. */
export interface ResolvedSqlConfig {
  connections: SqlConnectionConfig[]
  maxRows: number
  readOnly: boolean
  writeApproval: boolean
  queryTimeoutMs: number
  execTimeoutMs: number
  redactColumns: string[]
  /** true quando connections não é configurado explicitamente (fallback automático para o SQLite interno :memory:). */
  implicitMemoryDefault?: boolean
}

const ENGINES = ['sqlite', 'mysql', 'postgres'] as const
const SSL_MODES = ['disable', 'allow', 'prefer', 'require', 'verify-ca', 'verify-full'] as const
const SSL_MODES_TEXT = SSL_MODES.join(' / ')
type SqlSslMode = (typeof SSL_MODES)[number]
const REDACT_REGEX_SYNTAX = /^\/(.*)\/([a-zA-Z]*)$/

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function isSslMode(value: string): value is SqlSslMode {
  return (SSL_MODES as readonly string[]).includes(value)
}

function normalizeSslOption(rawSsl: unknown, name: string): SqlSslOption {
  if (typeof rawSsl === 'boolean') return rawSsl
  if (typeof rawSsl === 'string') {
    const mode = rawSsl.trim().toLowerCase()
    if (isSslMode(mode)) return mode
    throw new Error('Configuração ssl inválida na conexão ' + name + ': a string aceita apenas ' + SSL_MODES_TEXT + '.')
  }
  if (isPlainObject(rawSsl)) {
    const out: { rejectUnauthorized?: boolean; ca?: string } = {}
    for (const key of Object.keys(rawSsl)) {
      if (key !== 'rejectUnauthorized' && key !== 'ca') {
        throw new Error('O objeto ssl da conexão ' + name + ' contém campo não suportado: ' + key + '.')
      }
    }
    if (rawSsl.rejectUnauthorized !== undefined) {
      if (typeof rawSsl.rejectUnauthorized !== 'boolean') {
        throw new Error('ssl.rejectUnauthorized da conexão ' + name + ' deve ser um booleano.')
      }
      out.rejectUnauthorized = rawSsl.rejectUnauthorized
    }
    if (rawSsl.ca !== undefined) {
      if (typeof rawSsl.ca !== 'string' || rawSsl.ca.trim() === '') {
        throw new Error('ssl.ca da conexão ' + name + ' deve ser uma string não vazia.')
      }
      out.ca = rawSsl.ca
    }
    return out
  }
  throw new Error('Configuração ssl inválida na conexão ' + name + ': aceita apenas booleano, ' + SSL_MODES_TEXT + ' ou um objeto { rejectUnauthorized, ca }.')
}

interface ParsedConnectionUrl {
  file?: string
  host?: string
  port?: number
  user?: string
  password?: string
  database?: string
  ssl?: SqlSslOption
}

function decodeUrlComponentSafe(value: string, name: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    throw new Error('A url da conexão ' + name + ' contém codificação percentual inválida; verifique a string de conexão.')
  }
}

function parseUrlSslParams(searchParams: URLSearchParams, name: string): SqlSslOption | undefined {
  let sslModeValue: string | undefined
  let sslValue: string | undefined
  for (const [k, v] of searchParams.entries()) {
    const lowerKey = k.toLowerCase()
    if (lowerKey === 'sslmode') sslModeValue = v
    else if (lowerKey === 'ssl') sslValue = v
  }
  if (sslModeValue !== undefined && sslModeValue.trim() !== '') {
    const normalized = sslModeValue.trim().toLowerCase()
    if (isSslMode(normalized)) return normalized
    throw new Error('Parâmetro sslmode inválido na url da conexão ' + name + ': aceita apenas ' + SSL_MODES_TEXT + '.')
  }
  if (sslValue !== undefined && sslValue.trim() !== '') {
    const normalized = sslValue.trim().toLowerCase()
    if (normalized === 'true' || normalized === '1') return true
    if (normalized === 'false' || normalized === '0') return false
    if (isSslMode(normalized)) return normalized
    throw new Error('Parâmetro ssl inválido na url da conexão ' + name + ': aceita apenas true / false / 1 / 0 ou ' + SSL_MODES_TEXT + '.')
  }
  return undefined
}

function parseSqliteUrl(trimmedUrl: string, name: string): ParsedConnectionUrl {
  const match = /^(sqlite|file):(.*)$/i.exec(trimmedUrl)
  if (match === null) {
    throw new Error('A conexão ' + name + ' usa o motor sqlite; a url deve começar com sqlite: ou file:.')
  }
  const rest = match[2]
  const withoutFragment = rest.split('#')[0]
  const queryIndex = withoutFragment.indexOf('?')
  let pathPart = queryIndex === -1 ? withoutFragment : withoutFragment.slice(0, queryIndex)

  if (/^\/\/localhost\//i.test(pathPart)) {
    pathPart = pathPart.slice('//localhost'.length)
  } else if (pathPart.startsWith('//')) {
    pathPart = pathPart.slice(2)
  }

  const decoded = decodeUrlComponentSafe(pathPart, name)
  if (decoded.trim() === '' || /[\x00-\x1f\x7f]/.test(decoded)) {
    throw new Error('A url da conexão ' + name + ' não contém um caminho de arquivo SQLite válido.')
  }

  const normalizedPath = /^\/[A-Za-z]:[\\/]/.test(decoded) ? decoded.slice(1) : decoded
  if (normalizedPath === '/') {
    throw new Error('A url da conexão ' + name + ' não contém um caminho de arquivo SQLite válido.')
  }
  if (normalizedPath === '/:memory:' || normalizedPath === ':memory:') {
    return { file: ':memory:' }
  }
  return { file: normalizedPath }
}

function parseConnectionUrl(rawUrl: string, engine: SqlConnectionConfig['engine'], name: string): ParsedConnectionUrl {
  const trimmed = rawUrl.trim()
  if (/[\x00-\x1f\x7f]/.test(trimmed)) {
    throw new Error('Formato de url inválido na conexão ' + name + ' (não pode conter caracteres de controle).')
  }
  if (engine === 'sqlite') {
    return parseSqliteUrl(trimmed, name)
  }

  const schemeMatch = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed)
  if (schemeMatch === null) {
    throw new Error('Formato de url inválido na conexão ' + name + '; verifique protocolo, host e porta.')
  }
  const scheme = schemeMatch[1].toLowerCase()
  if (engine === 'postgres' && scheme !== 'postgres' && scheme !== 'postgresql') {
    throw new Error('A conexão ' + name + ' usa o motor postgres; a url deve começar com postgres:// ou postgresql://.')
  }
  if (engine === 'mysql' && scheme !== 'mysql') {
    throw new Error('A conexão ' + name + ' usa o motor mysql; a url deve começar com mysql://.')
  }
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    throw new Error('Formato de url inválido na conexão ' + name + '; use o formato ' + engine + '://host/banco.')
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error('Formato de url inválido na conexão ' + name + '; verifique host, porta ou a codificação das credenciais.')
  }

  const out: ParsedConnectionUrl = {}
  if (parsed.hostname !== '') {
    out.host = parsed.hostname.startsWith('[') && parsed.hostname.endsWith(']')
      ? parsed.hostname.slice(1, -1)
      : parsed.hostname
  }
  if (parsed.port !== '') {
    const portNum = Number(parsed.port)
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      throw new Error('Número de porta inválido na url da conexão ' + name + ' (deve ser um inteiro de 1 a 65535).')
    }
    out.port = portNum
  }
  if (parsed.username !== '') {
    out.user = decodeUrlComponentSafe(parsed.username, name)
  }
  if (parsed.password !== '') {
    out.password = decodeUrlComponentSafe(parsed.password, name)
  }
  const rawDb = parsed.pathname.startsWith('/') ? parsed.pathname.slice(1) : parsed.pathname
  if (rawDb !== '') {
    const decodedDb = decodeUrlComponentSafe(rawDb, name).trim()
    if (decodedDb !== '') out.database = decodedDb
  }
  const urlSsl = parseUrlSslParams(parsed.searchParams, name)
  if (urlSsl !== undefined) out.ssl = urlSsl
  return out
}

function compileRedactRegex(pattern: string): RegExp | undefined {
  const match = REDACT_REGEX_SYNTAX.exec(pattern)
  if (match === null) return undefined
  const [, body, flags] = match
  if (body === '') {
    throw new Error('redactColumns contém expressão regular inválida: ' + pattern + ' (o padrão não pode ser vazio).')
  }
  if (/[^iu]/.test(flags)) {
    throw new Error('Flags de expressão regular inválidas em redactColumns (aceita apenas i / u): ' + pattern + '.')
  }
  try {
    return new RegExp(body, flags || 'i')
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error('redactColumns contém expressão regular inválida: ' + pattern + ' (' + detail + ').')
  }
}

function resolveRedactColumns(raw: unknown): string[] {
  if (raw === undefined || raw === false) return []
  if (raw === true) return [...DEFAULT_REDACT_COLUMN_PATTERNS]
  if (!Array.isArray(raw)) {
    throw new Error('redactColumns deve ser um booleano ou um array de strings não vazias.')
  }
  const resolved: string[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (typeof item !== 'string' || item.trim() === '') {
      throw new Error('redactColumns deve ser um booleano ou um array de strings não vazias.')
    }
    const trimmed = item.trim()
    compileRedactRegex(trimmed)
    if (!seen.has(trimmed)) {
      seen.add(trimmed)
      resolved.push(trimmed)
    }
  }
  return resolved
}

/**
 * Corresponde as colunas do resultado com a lista de padrões de mascaramento e retorna o conjunto
 * dos índices de coluna (base 0) que corresponderam. Aceita expressões regulares `/pattern/` e
 * `/pattern/flags` (flags `i` / `u`) e correspondência de substring sem diferenciar maiúsculas
 * de minúsculas.
 */
export function matchRedactedColumns(columns: readonly string[], patterns: readonly string[]): Set<number> {
  const matched = new Set<number>()
  if (patterns.length === 0 || columns.length === 0) return matched

  const matchers: Array<{ regex: RegExp } | { needle: string }> = []
  for (const raw of patterns) {
    if (typeof raw !== 'string') continue
    const trimmed = raw.trim()
    if (trimmed === '') continue
    const regex = compileRedactRegex(trimmed)
    if (regex !== undefined) {
      matchers.push({ regex })
    } else {
      matchers.push({ needle: trimmed.toLowerCase() })
    }
  }
  if (matchers.length === 0) return matched

  for (let i = 0; i < columns.length; i++) {
    const col = columns[i]
    let lowerCol: string | undefined
    for (const matcher of matchers) {
      if ('regex' in matcher) {
        if (matcher.regex.test(col)) {
          matched.add(i)
          break
        }
      } else {
        lowerCol ??= col.toLowerCase()
        if (lowerCol.includes(matcher.needle)) {
          matched.add(i)
          break
        }
      }
    }
  }
  return matched
}

/** Sufixo normalizado do nome da conexão, usado nas variáveis de ambiente da senha. */
function passwordEnvSuffix(name: string): string {
  return name.toUpperCase().replace(/[^A-Z0-9_]/g, '_')
}

/** Nome da variável de ambiente da senha da conexão: MCODESUITE_SQL_PASSWORD_<NAME em maiúsculas>. */
export function passwordEnvName(name: string): string {
  return 'MCODESUITE_SQL_PASSWORD_' + passwordEnvSuffix(name)
}

/** Nomes candidatos da variável de ambiente da senha, em ordem de precedência: o do MiniMax Code e o fallback do host original. */
export function passwordEnvNames(name: string): string[] {
  const suffix = passwordEnvSuffix(name)
  return ['MCODESUITE_SQL_PASSWORD_' + suffix, 'DSH_SQL_PASSWORD_' + suffix]
}

/** Lê a senha da conexão do ambiente: MCODESUITE_SQL_PASSWORD_<NOME> tem prioridade sobre DSH_SQL_PASSWORD_<NOME>. */
function passwordFromEnv(env: NodeJS.ProcessEnv, name: string): string | undefined {
  for (const key of passwordEnvNames(name)) {
    const value = env[key]?.trim()
    if (value !== undefined && value !== '') return value
  }
  return undefined
}

/**
 * Resolve e valida a configuração; sem conexões, fornece uma conexão SQLite em memória como padrão.
 */
export function resolveConfig(config: SqlConfig | undefined | null, env: NodeJS.ProcessEnv = process.env): ResolvedSqlConfig {
  const cfg = config ?? {}
  if (cfg.connections !== undefined && !Array.isArray(cfg.connections)) {
    throw new Error('connections deve ser um array de configurações de conexão.')
  }
  const rawConnections = cfg.connections ?? []
  const connections: SqlConnectionConfig[] = []
  const seen = new Set<string>()
  for (const raw of rawConnections) {
    if (typeof raw !== 'object' || raw === null) continue
    const name = typeof raw.name === 'string' ? raw.name.trim() : ''
    if (name === '') throw new Error('Cada conexão em connections precisa do campo name.')
    if (seen.has(name.toLowerCase())) throw new Error('Nome de conexão duplicado: ' + name + '.')
    seen.add(name.toLowerCase())
    const engine = raw.engine as (typeof ENGINES)[number] | undefined
    if (!ENGINES.includes(engine as (typeof ENGINES)[number])) throw new Error('O engine da conexão ' + name + ' deve ser sqlite / mysql / postgres.')
    if (raw.readOnly !== undefined && typeof raw.readOnly !== 'boolean') {
      throw new Error('readOnly da conexão ' + name + ' deve ser um booleano.')
    }
    if (raw.url !== undefined && typeof raw.url !== 'string') {
      throw new Error('A url da conexão ' + name + ' deve ser uma string.')
    }
    const parsedUrl = typeof raw.url === 'string' && raw.url.trim() !== ''
      ? parseConnectionUrl(raw.url, engine as (typeof ENGINES)[number], name)
      : undefined
    const explicitSsl = raw.ssl !== undefined ? normalizeSslOption(raw.ssl, name) : undefined
    const resolvedSsl = explicitSsl !== undefined ? explicitSsl : parsedUrl?.ssl

    const connection: SqlConnectionConfig = { name, engine: engine as (typeof ENGINES)[number] }
    if (connection.engine === 'sqlite') {
      const explicitFile = typeof raw.file === 'string' && raw.file.trim() !== '' ? raw.file.trim() : undefined
      connection.file = explicitFile ?? parsedUrl?.file ?? ':memory:'
    } else {
      const explicitHost = typeof raw.host === 'string' && raw.host.trim() !== '' ? raw.host.trim() : undefined
      const explicitPort = typeof raw.port === 'number' && Number.isInteger(raw.port) && raw.port > 0 && raw.port <= 65535 ? raw.port : undefined
      const explicitUser = typeof raw.user === 'string' && raw.user.trim() !== '' ? raw.user.trim() : undefined
      const explicitDatabase = typeof raw.database === 'string' && raw.database.trim() !== '' ? raw.database.trim() : undefined
      const directPassword = typeof raw.password === 'string' ? raw.password.trim() : ''

      connection.host = explicitHost ?? parsedUrl?.host ?? 'localhost'
      connection.port = explicitPort ?? parsedUrl?.port ?? (connection.engine === 'postgres' ? 5432 : 3306)
      connection.user = explicitUser ?? parsedUrl?.user ?? ''
      connection.database = explicitDatabase ?? parsedUrl?.database ?? ''
      connection.password = directPassword !== ''
        ? directPassword
        : (parsedUrl?.password !== undefined && parsedUrl.password !== ''
          ? parsedUrl.password
          : (passwordFromEnv(env, name) ?? ''))
      if (connection.database === '') throw new Error('A conexão ' + name + ' não tem o campo database.')
    }
    if (raw.readOnly === true) connection.readOnly = true
    if (resolvedSsl !== undefined) connection.ssl = resolvedSsl
    connections.push(connection)
  }
  let implicitMemoryDefault = false
  if (connections.length === 0) {
    connections.push({ name: 'default', engine: 'sqlite', file: ':memory:' })
    implicitMemoryDefault = true
  }
  let maxRows = 1000
  if (cfg.maxRows !== undefined) {
    if (typeof cfg.maxRows !== 'number' || !Number.isInteger(cfg.maxRows) || cfg.maxRows <= 0) throw new Error('maxRows deve ser um inteiro maior que 0.')
    maxRows = Math.min(10000, cfg.maxRows)
  }
  let queryTimeoutMs = 60000
  if (cfg.queryTimeoutMs !== undefined) {
    if (typeof cfg.queryTimeoutMs !== 'number' || !Number.isFinite(cfg.queryTimeoutMs) || cfg.queryTimeoutMs <= 0) throw new Error('queryTimeoutMs deve ser um número maior que 0 (milissegundos).')
    queryTimeoutMs = Math.min(600000, Math.max(5000, Math.round(cfg.queryTimeoutMs)))
  }
  let execTimeoutMs = 120000
  if (cfg.execTimeoutMs !== undefined) {
    if (typeof cfg.execTimeoutMs !== 'number' || !Number.isFinite(cfg.execTimeoutMs) || cfg.execTimeoutMs <= 0) throw new Error('execTimeoutMs deve ser um número maior que 0 (milissegundos).')
    execTimeoutMs = Math.min(600000, Math.max(5000, Math.round(cfg.execTimeoutMs)))
  }
  const readOnly = cfg.readOnly === true
  const writeApproval = cfg.writeApproval !== false
  const redactColumns = resolveRedactColumns(cfg.redactColumns)
  return { connections, maxRows, readOnly, writeApproval, queryTimeoutMs, execTimeoutMs, redactColumns, implicitMemoryDefault }
}

/** Valida nome de tabela/identificador para impedir injeção em instruções de schema. */
export function assertIdentifier(name: string, label: string): string {
  const trimmed = name.trim()
  if (!/^[A-Za-z0-9_$]+$/.test(trimmed)) {
    throw new Error(label + ' inválido (apenas letras/números/sublinhado/cifrão): ' + name)
  }
  return trimmed
}

/**
 * Resolve e valida uma referência de tabela (aceita `table`, `schema.table`, hífens, Unicode,
 * identificadores com aspas duplas e crases). Rejeita string vazia, NUL/caracteres de controle,
 * ponto e vírgula ou marcadores de comentário sem aspas, segmentos vazios e caminhos pontilhados
 * com mais de dois segmentos.
 */
export function parseTableRef(input: string, label = 'Nome da tabela'): ParsedTableRef {
  if (typeof input !== 'string') {
    throw new Error(label + ' inválido: deve ser uma string não vazia.')
  }
  if (/[\x00-\x1f\x7f]/.test(input)) {
    throw new Error(label + ' inválido (não pode conter NUL ou caracteres de controle).')
  }
  const trimmed = input.trim()
  if (trimmed === '') {
    throw new Error(label + ' não pode ser vazio.')
  }

  const segments: string[] = []
  let i = 0
  while (i <= trimmed.length) {
    if (i === trimmed.length) {
      throw new Error(label + ' inválido (há um segmento de schema ou nome de tabela vazio): ' + input)
    }
    const ch = trimmed[i]
    if (ch === '"' || ch === '`') {
      const quote = ch
      i += 1
      let value = ''
      let closed = false
      while (i < trimmed.length) {
        if (trimmed[i] === quote) {
          if (trimmed[i + 1] === quote) {
            value += quote
            i += 2
            continue
          }
          closed = true
          i += 1
          break
        }
        value += trimmed[i]
        i += 1
      }
      if (!closed) {
        throw new Error(label + ' inválido (aspas não fechadas): ' + input)
      }
      if (value === '' || value.trim() === '') {
        throw new Error(label + ' inválido (o identificador entre aspas não pode ser vazio): ' + input)
      }
      segments.push(value)
      if (i === trimmed.length) break
      if (trimmed[i] !== '.') {
        throw new Error(label + ' inválido (após as aspas só pode haver ponto ou o fim): ' + input)
      }
      i += 1
    } else {
      const start = i
      while (i < trimmed.length && trimmed[i] !== '.') {
        const c = trimmed[i]
        if (c === ';' || c === '"' || c === '`' || c === "'" || c === '\\' || c === '(' || c === ')' || c === ',' || /\s/.test(c)) {
          throw new Error(label + ' inválido (contém um caractere sem aspas não permitido): ' + input)
        }
        i += 1
      }
      const value = trimmed.slice(start, i)
      if (value === '') {
        throw new Error(label + ' inválido (há um segmento de schema ou nome de tabela vazio): ' + input)
      }
      if (value.includes('--') || value.includes('/*') || value.includes('*/')) {
        throw new Error(label + ' inválido (não pode conter marcadores de comentário SQL): ' + input)
      }
      segments.push(value)
      if (i === trimmed.length) break
      i += 1
    }
    if (segments.length >= 2) {
      throw new Error(label + ' inválido (suporta no máximo dois segmentos: schema.table): ' + input)
    }
  }

  if (segments.length === 2) {
    return { schema: segments[0], table: segments[1] }
  }
  return { table: segments[0] }
}
