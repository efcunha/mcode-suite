/**
 * Seis ferramentas de banco de dados voltadas ao modelo: sql_list / sql_query / sql_exec / sql_schema / sql_stats / sql_health.
 *
 * @module mcode-sql/tools
 */
import { performance } from 'node:perf_hooks'
import { createAdapter, type DatabaseAdapter, type ExecOptions, type QueryOptions } from './adapters.js'
import { matchRedactedColumns, parseTableRef, type ResolvedSqlConfig, type SqlConnectionConfig } from './config.js'
import { assertReadQuery } from './sql-lexer.js'

export {
  analyzeWriteRisks,
  assertReadQuery,
  isCursorEligibleQuery,
  summarizeWriteScript,
  splitSqlStatements,
  stripSqlNoise,
  type SqlEngine,
  type WriteRiskKind,
  type WriteRiskWarning,
} from './sql-lexer.js'

/** Bloco de conteúdo visível para o modelo. */
export interface ContentBlock {
  type: 'text'
  text: string
}

/** Definição bruta de ferramenta registrada em ctx.tools.register. */
export interface SqlToolDefinition {
  name: string
  description: string
  parameters: { type: 'object'; properties: Record<string, unknown>; required?: string[] }
  output: {
    schema: Record<string, unknown>
    render(args: unknown, value: unknown): ContentBlock[]
  }
  isConcurrencySafe?(args?: unknown): boolean
  execute(args: unknown, exec: unknown): Promise<unknown>
  timeoutMs?: number
}

function compileParameters(spec: Record<string, any>): { type: 'object'; properties: Record<string, unknown>; required?: string[] } {
  const properties: Record<string, unknown> = {}
  const required: string[] = []
  for (const [key, prop] of Object.entries(spec)) {
    if (prop?.required === true) required.push(key)
    const node: Record<string, unknown> = {}
    if (typeof prop?.type === 'string') node.type = prop.type
    if (typeof prop?.description === 'string') node.description = prop.description
    if (Array.isArray(prop?.enum)) node.enum = prop.enum
    if (prop?.items !== undefined && typeof prop.items === 'object' && prop.items !== null && !Array.isArray(prop.items)) node.items = prop.items
    // O host @deepseek-ai/dsh-tools aceita apenas um subconjunto restrito de JSON Schema e não emitimos palavras-chave como minimum / maximum (o validador de parâmetros aplica o intervalo em tempo de execução).
    properties[key] = node
  }
  return { type: 'object', properties, ...(required.length > 0 ? { required } : {}) }
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
}

function optionalString(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key]
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

function requiredString(args: Record<string, unknown>, key: string, label: string): string {
  const value = optionalString(args, key)
  if (value === undefined) throw new Error(label + ' (parâmetro ' + key + '): obrigatório, informe uma string não vazia.')
  return value
}

function optionalPositiveInteger(args: Record<string, unknown>, key: string): number | undefined {
  const value = args[key]
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new Error('O parâmetro ' + key + ' deve ser um número inteiro maior ou igual a 1.')
  }
  return value
}

function optionalParams(args: Record<string, unknown>): unknown[] | undefined {
  const value = args.params
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value)) {
    throw new Error('O parâmetro params deve ser um array (SQLite/MySQL vinculam na ordem de ?, PostgreSQL na ordem de $1/$2).')
  }
  return value
}

const MAX_SCHEMA_BATCH_TABLES = 20

function optionalTableList(args: Record<string, unknown>): string[] | undefined {
  const value = args.tables
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value)) {
    throw new Error('O parâmetro tables deve ser um array de strings não vazias (1–' + MAX_SCHEMA_BATCH_TABLES + ' tabelas).')
  }
  if (value.length === 0) {
    throw new Error('O parâmetro tables não pode ser um array vazio: informe ao menos 1 nome de tabela (no máximo ' + MAX_SCHEMA_BATCH_TABLES + ').')
  }
  if (value.length > MAX_SCHEMA_BATCH_TABLES) {
    throw new Error('O parâmetro tables aceita no máximo ' + MAX_SCHEMA_BATCH_TABLES + ' tabelas por consulta; foram recebidas ' + value.length + '. Consulte em lotes.')
  }
  const tables: string[] = []
  for (const item of value) {
    if (typeof item !== 'string' || item.trim() === '') {
      throw new Error('Cada item do parâmetro tables deve ser um nome de tabela não vazio.')
    }
    tables.push(item.trim())
  }
  return tables
}

function parseQueryFormat(args: Record<string, unknown>): 'table' | 'markdown' | 'csv' | 'json' {
  const raw = args.format
  if (raw === undefined || raw === null) return 'table'
  if (typeof raw !== 'string') {
    throw new Error('Formato não suportado em format: ' + String(raw) + '. Opções: table / markdown / csv / json.')
  }
  const trimmed = raw.trim()
  if (trimmed === '') return 'table'
  const lower = trimmed.toLowerCase()
  if (lower === 'table' || lower === 'markdown' || lower === 'csv' || lower === 'json') return lower
  throw new Error('Formato não suportado em format: ' + trimmed + '. Opções: table / markdown / csv / json.')
}

function executionSignal(exec: unknown): AbortSignal | undefined {
  if (typeof exec !== 'object' || exec === null) return undefined
  const signal = (exec as { signal?: unknown }).signal
  return signal instanceof AbortSignal ? signal : undefined
}

/** Cria um escopo de tempo limite descartável na hora (compatível com a manutenção do event loop no Node 22/24 e sem timers residuais). */
function createTimeoutScope(signal: AbortSignal | undefined, timeoutMs: number): { signal: AbortSignal; dispose(): void } {
  signal?.throwIfAborted()
  const controller = new AbortController()
  const onOuterAbort = (): void => {
    controller.abort(signal!.reason)
  }
  signal?.addEventListener('abort', onOuterAbort, { once: true })
  const timer = setTimeout(() => {
    const err = new Error('The operation was aborted due to timeout')
    err.name = 'TimeoutError'
    controller.abort(err)
  }, Math.max(1, timeoutMs))
  return {
    signal: controller.signal,
    dispose() {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onOuterAbort)
    },
  }
}

/**
 * Converte o erro bruto do driver/conexão em uma linha acionável de "próximo passo".
 *
 * Antes, sql_list / sql_health / sql_query entregavam o texto original do driver
 * (ECONNREFUSED, ER_ACCESS_DENIED_ERROR, SQLITE_CANTOPEN…) ao usuário: quem sabia
 * corrigir entendia, quem não sabia apenas tentava repetidamente. Aqui acrescentamos
 * só uma linha de dica; o texto original do erro é sempre preservado.
 */
export function connectionErrorHint(message: string): string | undefined {
  if (/ECONNREFUSED/i.test(message)) return 'O endereço de destino recusou a conexão: confirme se o serviço de banco de dados está em execução, se host e port estão corretos e se o firewall libera a porta.'
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(message)) return 'Falha ao resolver o nome do host: verifique a grafia de host na configuração da conexão e se o DNS/rede local está disponível.'
  if (/ETIMEDOUT|timed out|timeout exceeded|connection timeout|due to timeout|statement timeout|TimeoutError/i.test(message)) return 'Tempo limite de conexão ou consulta esgotado: confirme a alcançabilidade da rede e a carga do servidor; se necessário, aumente queryTimeoutMs / execTimeoutMs e tente novamente.'
  if (/(?:^|[^a-z])(?:ssl|tls)|self-signed|certificate|no encryption|insecure transport/i.test(message)) return 'Falha no handshake TLS/SSL ou na validação da criptografia: revise a opção ssl na configuração da conexão (bancos em nuvem normalmente usam ssl: "require" ou "verify-full"; para certificado autoassinado, configure { rejectUnauthorized: false } ou informe o certificado ca; só use "disable" em rede local confiável).'
  if (/password authentication failed|Access denied for user|authentication failed/i.test(message)) return 'Falha de autenticação: confira user e password no arquivo de configuração do plugin (~/.mcode-suite/sql.json ou MCODESUITE_SQL_CONFIG), ou informe a senha pela variável de ambiente MCODESUITE_SQL_PASSWORD_<NOME_DA_CONEXÃO_EM_MAIÚSCULAS>, evitando senha em texto puro na configuração.'
  if (/Unknown database|ER_BAD_DB_ERROR|database .* does not exist|\b3D000\b/i.test(message)) return 'Banco de dados inexistente: confira database na configuração da conexão ou crie o banco no servidor antes.'
  if (/no such table|SQLITE_ERROR: no such table|relation .* does not exist|\b42P01\b/i.test(message)) return 'Tabela inexistente: use sql_schema (sem table) para ver a lista de tabelas dessa conexão e observe maiúsculas/minúsculas e o schema real.'
  if (/SQLITE_CANTOPEN|unable to open database file|EACCES|EPERM|readonly database/i.test(message)) return 'Não foi possível abrir o arquivo SQLite ou falta permissão: verifique se o caminho do arquivo existe, se o diretório é gravável e se a conta do processo tem permissão de leitura e escrita.'
  if (/ECONNRESET|EPIPE|Connection terminated|server closed the connection/i.test(message)) return 'A conexão foi encerrada pelo outro lado: pode ser reinício do servidor ou queda de um proxy intermediário; tente mais uma vez e, se persistir, revise o pool de conexões e as configurações do proxy.'
  if (/no pg_hba\.conf entry|unsupported startup parameter|\b28000\b/i.test(message)) return 'O servidor recusou esta conexão: confira o pg_hba.conf e as restrições de origem da conta, garantindo que este host e este usuário possam autenticar.'
  return undefined
}

/** Acrescenta uma linha de "próximo passo" ao erro; se não reconhecer, devolve como está para não transformar erro de asserção em problema de conexão. */
export function annotateError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error)
  const hint = connectionErrorHint(message)
  if (hint === undefined || message.includes('Próximo passo: ')) return error instanceof Error ? error : new Error(message)
  return new Error(message + '\nPróximo passo: ' + hint)
}

const querySchema = {
  type: 'object',
  properties: {
    connection: { type: 'string' },
    columns: { type: 'array', items: { type: 'string' } },
    rows: { type: 'array', items: { type: 'array', items: {} } },
    rowCount: { type: 'integer' },
    truncated: { type: 'boolean' },
    maxRows: { type: 'integer' },
    durationMs: { type: 'integer' },
    redactedColumns: { type: 'array', items: { type: 'string' } },
    format: { type: 'string' },
    formatted: { type: 'string' },
  },
  additionalProperties: true,
}

const execSchema = {
  type: 'object',
  properties: {
    connection: { type: 'string' },
    changes: { type: 'integer' },
    readOnly: { type: 'boolean' },
    durationMs: { type: 'integer' },
  },
  additionalProperties: true,
}

const listSchema = {
  type: 'object',
  properties: {
    connections: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          engine: { type: 'string' },
          host: { type: 'string' },
          port: { type: 'integer' },
          database: { type: 'string' },
          file: { type: 'string' },
          readOnly: { type: 'boolean' },
          ssl: { type: 'boolean' },
          ok: { type: 'boolean' },
          error: { type: 'string' },
        },
        additionalProperties: true,
      },
    },
  },
  additionalProperties: true,
}

const schemaColumnItemSchema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    type: { type: 'string' },
    notNull: { type: 'boolean' },
    primaryKey: { type: 'boolean' },
    defaultValue: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    comment: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    enumValues: { type: 'array', items: { type: 'string' } },
  },
  additionalProperties: true,
}

const schemaIndexItemSchema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    unique: { type: 'boolean' },
    columns: { type: 'array', items: { type: 'string' } },
  },
  additionalProperties: true,
}

const schemaForeignKeyItemSchema = {
  type: 'object',
  properties: {
    column: { type: 'string' },
    refTable: { type: 'string' },
    refColumn: { type: 'string' },
  },
  additionalProperties: true,
}

const schemaToolSchema = {
  type: 'object',
  properties: {
    connection: { type: 'string' },
    table: { type: 'string' },
    schema: { type: 'string' },
    comment: { type: 'string' },
    tables: { type: 'array', items: { type: 'string' } },
    columns: {
      type: 'array',
      items: schemaColumnItemSchema,
    },
    indexes: {
      type: 'array',
      items: schemaIndexItemSchema,
    },
    foreignKeys: {
      type: 'array',
      items: schemaForeignKeyItemSchema,
    },
    tableDetails: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          table: { type: 'string' },
          schema: { type: 'string' },
          comment: { type: 'string' },
          columns: { type: 'array', items: schemaColumnItemSchema },
          indexes: { type: 'array', items: schemaIndexItemSchema },
          foreignKeys: { type: 'array', items: schemaForeignKeyItemSchema },
          error: { type: 'string' },
        },
        additionalProperties: true,
      },
    },
  },
  additionalProperties: true,
}

// ---------- Formatação de saída e auxiliares de estatísticas ----------

/** Coloca o identificador entre aspas conforme o motor, evitando que o nome da tabela quebre o SQL. */
function quoteIdent(engine: string, name: string): string {
  if (engine === 'mysql') return '`' + name.replace(/`/g, '``') + '`'
  return '"' + name.replace(/"/g, '""') + '"'
}

function safeToString(value: unknown): string {
  try {
    return String(value)
  } catch {
    return Object.prototype.toString.call(value)
  }
}

/** Formata uma célula de tabela: trata null, serializa objetos/arrays em JSON, elimina quebras de linha e trunca textos longos. */
function formatCell(cell: unknown, maxCellLen = 300): string {
  if (cell === null || cell === undefined) return 'NULL'
  let text: string
  if (Array.isArray(cell) || typeof cell === 'object') {
    try {
      const json = JSON.stringify(cell)
      text = json !== undefined ? json : safeToString(cell)
    } catch {
      text = safeToString(cell)
    }
  } else {
    text = safeToString(cell)
  }
  text = text.replace(/\r\n|\r|\n/g, '\\n')
  if (text.length > maxCellLen) {
    return text.slice(0, maxCellLen) + '…(truncado)'
  }
  return text
}

/** Filtro por nome de tabela: sem `*` filtra por substring sem diferenciar maiúsculas/minúsculas; com `*` usa curinga. */
function filterTablesByPattern(tables: string[], pattern: string | undefined): string[] {
  if (pattern === undefined) return tables
  if (!pattern.includes('*')) {
    const needle = pattern.toLowerCase()
    return tables.filter((table) => table.toLowerCase().includes(needle))
  }
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
  const regex = new RegExp('^' + escaped + '$', 'i')
  const hasDot = pattern.includes('.')
  return tables.filter((table) => {
    if (regex.test(table)) return true
    if (!hasDot) {
      const dot = table.indexOf('.')
      if (dot !== -1 && regex.test(table.slice(dot + 1))) return true
    }
    return false
  })
}

function quoteDoubleIdent(name: string): string {
  return '"' + name.replace(/"/g, '""') + '"'
}

/** Valida um nome de schema de segmento único (rejeita caminho com vários segmentos e caracteres inválidos) e devolve o nome sem aspas. */
function parseSingleSchema(schemaName: string): string {
  const ref = parseTableRef(schemaName, 'schema')
  if (ref.schema !== undefined) {
    throw new Error('esquema inválido (não pode conter caminho com vários segmentos): ' + schemaName)
  }
  return ref.table
}

/**
 * Valida e combina table com o schema opcional:
 * - primeiro valida table e schema com parseTableRef (rejeita esquema com vários segmentos ou caracteres inválidos);
 * - somente quando table não traz um segmento de schema, combina com aspas em `"schema"."table"`,
 *   aceitando nome de tabela entre aspas com ponto (ex.: `"my.table"`) e schema já com aspas (ex.: `"analytics"`).
 */
function qualifyTableRef(table: string, schemaName: string | undefined): string {
  const tableRef = parseTableRef(table, 'nome da tabela')
  if (schemaName === undefined) return table
  const parsedSchema = parseSingleSchema(schemaName)
  if (tableRef.schema !== undefined) return table
  return quoteDoubleIdent(parsedSchema) + '.' + quoteDoubleIdent(tableRef.table)
}

/** Formata uma célula de tabela Markdown: aplica formatCell e escapa o pipe `|`. */
function formatMarkdownCell(cell: unknown, maxCellLen = 300): string {
  return formatCell(cell, maxCellLen).replace(/\|/g, '\\|')
}

/** Converte o resultado da consulta em tabela Markdown no estilo GitHub. */
export function toMarkdownTable(columns: string[], rows: unknown[][], maxCellLen = 300): string {
  if (columns.length === 0) return ''
  const headerLine = '| ' + columns.map((col) => formatMarkdownCell(col, maxCellLen)).join(' | ') + ' |'
  const sepLine = '| ' + columns.map(() => '---').join(' | ') + ' |'
  const lines = [headerLine, sepLine]
  for (const row of rows) {
    const cells = columns.map((_, i) => formatMarkdownCell(Array.isArray(row) ? row[i] : undefined, maxCellLen))
    lines.push('| ' + cells.join(' | ') + ' |')
  }
  return lines.join('\n')
}

/** Formata a descrição de uma coluna do sql_schema (com chave primária/não nulo/valor padrão/valores de enum/comentário). */
function formatSchemaColumnLine(item: unknown): string {
  const c = asRecord(item)
  const attrs: string[] = []
  if (c.primaryKey === true) attrs.push('chave primária')
  if (c.notNull === true) attrs.push('não nulo')
  if (c.defaultValue !== undefined && c.defaultValue !== null && String(c.defaultValue) !== '') {
    attrs.push('valor padrão: ' + String(c.defaultValue))
  }
  const attrText = attrs.length > 0 ? ' (' + attrs.join(', ') + ')' : ''
  const enumValues = Array.isArray(c.enumValues) ? c.enumValues.map(String) : []
  const enumText = enumValues.length > 0
    ? ' (enum: ' + enumValues.slice(0, 12).join(', ') + (enumValues.length > 12 ? ', …' : '') + ')'
    : ''
  const colComment = typeof c.comment === 'string' && c.comment.trim() !== '' ? ' — ' + c.comment.trim() : ''
  return '- ' + c.name + ' ' + c.type + attrText + enumText + colComment
}

/** Converte o resultado da consulta em texto CSV (escape no estilo RFC 4180). */
export function toCsv(columns: string[], rows: unknown[][]): string {
  const escape = (cell: unknown): string => {
    if (cell === null || cell === undefined) return ''
    let text: string
    if (Array.isArray(cell) || typeof cell === 'object') {
      try {
        const json = JSON.stringify(cell)
        text = json !== undefined ? json : safeToString(cell)
      } catch {
        text = safeToString(cell)
      }
    } else {
      text = safeToString(cell)
    }
    return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
  }
  const lines = [columns.map(escape).join(',')]
  for (const row of rows) lines.push(row.map(escape).join(','))
  return lines.join('\n')
}

/** Quantidade de bytes legível por humanos. */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB'
  return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB'
}

/** Tamanho do banco: no SQLite, páginas × tamanho da página; em MySQL/PostgreSQL, funções do sistema; falhas são tratadas pelo chamador. */
async function databaseSize(adapter: DatabaseAdapter, engine: string, signal?: AbortSignal, timeoutMs?: number): Promise<number> {
  const options: QueryOptions | undefined = timeoutMs !== undefined ? { timeoutMs } : undefined
  if (engine === 'sqlite') {
    const pageCount = await adapter.query('PRAGMA page_count', 1, signal, options)
    const pageSize = await adapter.query('PRAGMA page_size', 1, signal, options)
    return Number(pageCount.rows[0]?.[0] ?? 0) * Number(pageSize.rows[0]?.[0] ?? 0)
  }
  if (engine === 'mysql') {
    const result = await adapter.query('SELECT SUM(DATA_LENGTH + INDEX_LENGTH) FROM information_schema.tables WHERE TABLE_SCHEMA = DATABASE()', 1, signal, options)
    return Number(result.rows[0]?.[0] ?? -1)
  }
  const result = await adapter.query('SELECT pg_database_size(current_database())', 1, signal, options)
  return Number(result.rows[0]?.[0] ?? -1)
}

const statsSchema = {
  type: 'object',
  properties: {
    connection: { type: 'string' },
    engine: { type: 'string' },
    tableCount: { type: 'integer' },
    tables: { type: 'array', items: { type: 'object', additionalProperties: true } },
    sizeBytes: { type: 'integer' },
  },
  additionalProperties: true,
}

const healthSchema = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    plugin: { type: 'string' },
    connections: { type: 'array', items: { type: 'object', additionalProperties: true } },
    readOnly: { type: 'boolean' },
    writeApproval: { type: 'boolean' },
    redactColumns: { type: 'boolean' },
    redactPatternCount: { type: 'integer' },
    maxRows: { type: 'integer' },
    queryTimeoutMs: { type: 'integer' },
    execTimeoutMs: { type: 'integer' },
  },
  additionalProperties: true,
}

/** Superfície mínima do contexto de execução para aprovação. */
export interface SqlExecGateContext {
  agent?: unknown
  name?: unknown
  callId?: unknown
  signal?: unknown
}

const MAX_TABLE_RENDER_CHARS = 8000

/** Monta as seis definições de ferramenta; os adapters são criados sob demanda e cacheados pelo nome da conexão em minúsculas, aceitando configuração estática ou getter de referência viva. */
export function buildSqlTools(
  config: ResolvedSqlConfig | (() => ResolvedSqlConfig),
  policyOf: (execution: unknown) => 'ask' | 'never' | 'unknown' = () => 'unknown',
): { tools: SqlToolDefinition[]; adapters: Map<string, DatabaseAdapter> } {
  const getCfg = typeof config === 'function' ? config : () => config
  const adapters = new Map<string, DatabaseAdapter>()
  const adapterFingerprints = new Map<string, string>()

  const adapterFingerprint = (cfg: ResolvedSqlConfig, connection: SqlConnectionConfig): string => {
    const effectiveReadOnly = cfg.readOnly || connection.readOnly === true
    return JSON.stringify({ connection, effectiveReadOnly })
  }

  /**
   * Sincroniza o cache de adapters: descarta pools antigos de conexões removidas/renomeadas
   * ou cujos parâmetros de conexão/readOnly efetivo mudaram, evitando vazamento de pools e
   * descritores de arquivo após hot reload.
   */
  const syncAdapters = (cfg: ResolvedSqlConfig): void => {
    const active = new Map<string, string>()
    for (const connection of cfg.connections) {
      active.set(connection.name.toLowerCase(), adapterFingerprint(cfg, connection))
    }
    for (const [key, adapter] of [...adapters.entries()]) {
      const nextFp = active.get(key)
      const prevFp = adapterFingerprints.get(key)
      if (nextFp === undefined || (prevFp !== undefined && prevFp !== nextFp)) {
        adapters.delete(key)
        adapterFingerprints.delete(key)
        void adapter.close().catch(() => {})
      }
    }
  }

  const findConnectionIn = (cfg: ResolvedSqlConfig, name: string | undefined): SqlConnectionConfig => {
    const target = name ?? cfg.connections[0].name
    const connection = cfg.connections.find((item) => item.name.toLowerCase() === target.toLowerCase())
    if (connection === undefined) {
      throw new Error('Nenhuma conexão de banco de dados chamada ' + target + '. Use sql_list para ver a lista de conexões existentes ou adicione essa conexão no arquivo de configuração do plugin (~/.mcode-suite/sql.json ou MCODESUITE_SQL_CONFIG).')
    }
    return connection
  }

  /** Resolve apenas a configuração da conexão (sem abrir conexão), para escolher as regras léxicas antes de acessar o banco. */
  const findConnection = (name: string | undefined): { cfg: ResolvedSqlConfig; connection: SqlConnectionConfig } => {
    const cfg = getCfg()
    const connection = findConnectionIn(cfg, name)
    return { cfg, connection }
  }

  const getAdapterFor = (cfg: ResolvedSqlConfig, connection: SqlConnectionConfig): DatabaseAdapter => {
    syncAdapters(cfg)
    const key = connection.name.toLowerCase()
    const effectiveReadOnly = cfg.readOnly || connection.readOnly === true
    const fp = adapterFingerprint(cfg, connection)
    let adapter = adapters.get(key)
    if (adapter === undefined) {
      adapter = createAdapter(connection, { readOnly: effectiveReadOnly })
      adapters.set(key, adapter)
      adapterFingerprints.set(key, fp)
    }
    return adapter
  }

  const getAdapter = (name: string | undefined): { adapter: DatabaseAdapter; name: string; cfg: ResolvedSqlConfig; connection: SqlConnectionConfig } => {
    const { cfg, connection } = findConnection(name)
    const adapter = getAdapterFor(cfg, connection)
    return { adapter, name: connection.name, cfg, connection }
  }

  /** Preserva o aviso de resultado de escrita incerto; cancelamento comum é relançado como está e os demais erros recebem o "próximo passo". */
  const guard = async <T>(outerSignal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> => {
    try {
      return await work()
    } catch (error) {
      // Uma escrita cancelada já pode ter sido confirmada. Mantenha o aviso de desfecho e a
      // causa do cancelamento em vez de substituí-los pelo motivo simples informado pelo chamador.
      if (typeof error === 'object' && error !== null && (error as { sqliteOutcome?: unknown }).sqliteOutcome === 'unknown') throw error
      outerSignal?.throwIfAborted()
      throw annotateError(error)
    }
  }

  const pingAllConnections = async (outerSignal?: AbortSignal): Promise<{ cfg: ResolvedSqlConfig; rows: Array<Record<string, unknown>> }> => {
    outerSignal?.throwIfAborted()
    const cfg = getCfg()
    syncAdapters(cfg)
    const pingTimeoutMs = Math.max(1, Math.min(cfg.queryTimeoutMs, 8000))
    const rows = await Promise.all(cfg.connections.map(async (connection) => {
      const effectiveReadOnly = cfg.readOnly || connection.readOnly === true
      const sslEnabled = Boolean(connection.ssl && connection.ssl !== 'disable' && connection.ssl !== 'allow')
      const entry: Record<string, unknown> = {
        name: connection.name,
        engine: connection.engine,
        readOnly: effectiveReadOnly,
        ...(sslEnabled ? { ssl: true } : {}),
      }
      if (connection.engine === 'sqlite') entry.file = connection.file ?? ':memory:'
      else {
        entry.host = connection.host ?? ''
        // A porta precisa ser retornada junto; caso contrário a renderização mostra apenas host:undefined/database.
        entry.port = connection.port
        entry.database = connection.database ?? ''
      }
      const scope = createTimeoutScope(outerSignal, pingTimeoutMs)
      try {
        const adapter = getAdapterFor(cfg, connection)
        await adapter.ping(scope.signal)
        entry.ok = true
        entry.error = ''
      } catch (error) {
        outerSignal?.throwIfAborted()
        entry.ok = false
        entry.error = annotateError(error).message
      } finally {
        scope.dispose()
      }
      return entry
    }))
    return { cfg, rows }
  }

  const sqlList: SqlToolDefinition = {
    name: 'sql_list',
    isConcurrencySafe: () => true,
    description: 'Lista as conexões de banco configuradas e testa a conectividade em paralelo (SELECT 1). Retorna nome da conexão, motor, destino, estado somente leitura/SSL e resultado de saúde.',
    parameters: compileParameters({}),
    output: {
      schema: listSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        const connections = Array.isArray(rec.connections) ? rec.connections : []
        const lines = ['Conexões de banco de dados (' + connections.length + '):']
        const bad: string[] = []
        for (const item of connections) {
          const c = asRecord(item)
          const target = c.file !== undefined && c.file !== '' ? c.file : c.host + ':' + c.port + '/' + c.database
          const tags: string[] = []
          if (c.readOnly === true) tags.push('somente leitura')
          if (c.ssl === true) tags.push('SSL')
          const tagSuffix = tags.length > 0 ? ' [' + tags.join(', ') + ']' : ''
          lines.push('- ' + c.name + ' (' + c.engine + ' @ ' + target + ')' + tagSuffix + (c.ok === true ? ' ✅' : ' ❌ ' + String(c.error ?? '')))
          if (c.ok !== true) bad.push(String(c.name))
        }
        if (bad.length > 0) {
          lines.push('', 'Próximo passo: corrija ' + bad.join(', ') + ' no arquivo de configuração do plugin (~/.mcode-suite/sql.json ou MCODESUITE_SQL_CONFIG); confira host/port, se o serviço está ativo, usuário e senha ou o caminho do arquivo SQLite) e rode sql_list novamente para conferir.')
        } else if (rec.implicitMemoryDefault === true) {
          lines.push('', 'Dica: nenhum banco externo está configurado até agora; está em uso o banco em memória temporário embutido (sqlite @ :memory:). Para conectar seu próprio SQLite / MySQL / PostgreSQL, adicione connections no arquivo de configuração do plugin (~/.mcode-suite/sql.json ou MCODESUITE_SQL_CONFIG) e reinicie o servidor MCP (a senha pode ficar na configuração ou na variável de ambiente MCODESUITE_SQL_PASSWORD_<NOME_DA_CONEXÃO_EM_MAIÚSCULAS>).')
        }
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute(_rawArgs: unknown, exec: unknown) {
      const { cfg, rows } = await pingAllConnections(executionSignal(exec))
      return { connections: rows, ...(cfg.implicitMemoryDefault ? { implicitMemoryDefault: true } : {}) }
    },
    timeoutMs: 30000,
  }

  const sqlQuery: SqlToolDefinition = {
    name: 'sql_query',
    isConcurrencySafe: () => true,
    description: 'Executa consultas SQL somente leitura (SELECT / PRAGMA / EXPLAIN / SHOW / DESCRIBE / WITH). A validação léxica trata escapes de barra invertida conforme o motor e rejeita CTE que modifica dados, SELECT INTO, FOR UPDATE/FOR SHARE, PRAGMA fora da lista permitida e múltiplas instruções. Suporta limit, consulta parametrizada via params, mascaramento de colunas sensíveis (redactColumns) e saída nos formatos table/markdown/csv/json. Em MySQL / PostgreSQL cada consulta usa uma transação somente leitura independente com rollback, independentemente do readOnly; o PostgreSQL ainda recusa múltiplos comandos pelo protocolo estendido. connection é o nome da conexão (padrão: a primeira conexão). Para operações de escrita use sql_exec.',
    parameters: compileParameters({
      sql: { type: 'string', required: true, description: 'Instrução SQL somente leitura (obrigatória, única).' },
      connection: { type: 'string', description: 'Nome da conexão (opcional; padrão: a primeira conexão).' },
      limit: { type: 'integer', description: 'Máximo de linhas retornadas nesta consulta (opcional; inteiro >= 1 e não pode exceder o maxRows global).' },
      params: { type: 'array', items: {}, description: 'Array de valores de vínculo da consulta parametrizada (opcional; SQLite/MySQL usam ?, PostgreSQL usa $1/$2).' },
      format: { type: 'string', enum: ['table', 'markdown', 'csv', 'json'], description: 'Formato de saída: table (tabela, padrão) / markdown / csv / json. markdown / csv / json também retornam o texto em formatted, para exibição, gravação em arquivo ou transferência.' },
    }),
    output: {
      schema: querySchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        const durationNote = typeof rec.durationMs === 'number' ? ', tempo ' + rec.durationMs + 'ms' : ''
        const truncNote = rec.truncated === true
          ? ' (limite de ' + rec.maxRows + ' linhas atingido; há mais resultados — use WHERE/LIMIT ou COUNT(*))'
          : ''
        const redactedCols = Array.isArray(rec.redactedColumns)
          ? rec.redactedColumns.filter((col): col is string => typeof col === 'string' && col !== '')
          : []
        const redactNote = redactedCols.length > 0
          ? ' (colunas mascaradas: ' + redactedCols.join(', ') + ')'
          : ''
        if (typeof rec.formatted === 'string' && (rec.formatted !== '' || rec.format === 'markdown' || rec.format === 'csv' || rec.format === 'json')) {
          const preview = rec.formatted.length > 4000 ? rec.formatted.slice(0, 4000) + '\n… (prévia truncada)' : rec.formatted
          return [{ type: 'text', text: 'Consulta retornou ' + rec.rowCount + ' linhas (formato ' + String(rec.format) + ')' + durationNote + truncNote + redactNote + ':\n' + preview }]
        }
        const columns = Array.isArray(rec.columns) ? rec.columns.map(String) : []
        const rows = Array.isArray(rec.rows) ? rec.rows : []
        const header = 'Consulta retornou ' + rec.rowCount + ' linhas' + durationNote + truncNote + redactNote
        const lines = [header]
        let totalChars = header.length
        if (columns.length > 0) {
          const mdHeader = '| ' + columns.map((col) => formatMarkdownCell(col)).join(' | ') + ' |'
          const mdSep = '| ' + columns.map(() => '---').join(' | ') + ' |'
          lines.push('', mdHeader, mdSep)
          totalChars += 2 + mdHeader.length + 1 + mdSep.length
        }
        let shown = 0
        let charCapped = false
        for (const row of rows.slice(0, 20)) {
          const line = columns.length > 0
            ? '| ' + columns.map((_, i) => formatMarkdownCell(Array.isArray(row) ? row[i] : (i === 0 ? row : undefined))).join(' | ') + ' |'
            : '| ' + (Array.isArray(row) ? row.map((cell) => formatMarkdownCell(cell)).join(' | ') : formatMarkdownCell(row)) + ' |'
          if (shown > 0 && totalChars + 1 + line.length > MAX_TABLE_RENDER_CHARS) {
            charCapped = true
            break
          }
          if (shown === 0 && totalChars + 1 + line.length > MAX_TABLE_RENDER_CHARS) {
            const avail = Math.max(80, MAX_TABLE_RENDER_CHARS - totalChars - 16)
            lines.push(line.slice(0, avail) + '…(truncado)')
            shown += 1
            charCapped = true
            break
          }
          lines.push(line)
          totalChars += 1 + line.length
          shown += 1
        }
        if (charCapped) {
          lines.push('…saída atingiu o limite de tamanho; exibindo somente as primeiras ' + shown + ' linhas (de ' + rows.length + ')')
        } else if (rows.length > 20) {
          lines.push('…exibindo somente as primeiras 20 linhas')
        }
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute(rawArgs: unknown, exec: unknown) {
      const args = asRecord(rawArgs)
      const rawSql = requiredString(args, 'sql', 'instrução SQL')
      const connectionName = optionalString(args, 'connection')
      const requestedLimit = optionalPositiveInteger(args, 'limit')
      const params = optionalParams(args)
      const format = parseQueryFormat(args)
      // Resolve conexão e configuração uma única vez, valida a sintaxe léxica conforme o motor de destino e só então abre o banco (evita TOCTOU e criação de banco inválido).
      const { cfg, connection } = findConnection(connectionName)
      const sql = assertReadQuery(rawSql, connection.engine)
      const effectiveLimit = requestedLimit !== undefined ? Math.min(cfg.maxRows, requestedLimit) : cfg.maxRows
      const outerSignal = executionSignal(exec)
      const scope = createTimeoutScope(outerSignal, cfg.queryTimeoutMs)
      const adapter = getAdapterFor(cfg, connection)
      const useCursor = connection.engine === 'postgres'
        && (params === undefined || params.length === 0)
        && effectiveLimit > 0
      const queryOptions: QueryOptions = {
        ...(params !== undefined ? { params } : {}),
        timeoutMs: cfg.queryTimeoutMs,
        ...(useCursor ? { useCursor: true } : {}),
      }
      let result
      const t0 = performance.now()
      try {
        result = await guard(outerSignal, () => adapter.query(sql, effectiveLimit + 1, scope.signal, queryOptions))
      } finally {
        scope.dispose()
      }
      const durationMs = Math.max(0, Math.round(performance.now() - t0))
      const truncated = result.rows.length > effectiveLimit
      let rows = result.rows.slice(0, effectiveLimit)
      const redactedIdx = matchRedactedColumns(result.columns, cfg.redactColumns)
      const redactedColumns: string[] = []
      if (redactedIdx.size > 0) {
        const seenRedacted = new Set<string>()
        for (let i = 0; i < result.columns.length; i += 1) {
          if (redactedIdx.has(i)) {
            const col = result.columns[i]
            if (!seenRedacted.has(col)) {
              seenRedacted.add(col)
              redactedColumns.push(col)
            }
          }
        }
        rows = rows.map((row) => row.map((cell, i) => (
          redactedIdx.has(i) && cell !== null && cell !== undefined ? '[REDACTED]' : cell
        )))
      }
      const base = {
        connection: connection.name,
        columns: result.columns,
        rows,
        rowCount: rows.length,
        truncated,
        maxRows: effectiveLimit,
        durationMs,
        ...(redactedColumns.length > 0 ? { redactedColumns } : {}),
      }
      if (format === 'markdown') return { ...base, format, formatted: toMarkdownTable(result.columns, rows) }
      if (format === 'csv') return { ...base, format, formatted: toCsv(result.columns, rows) }
      if (format === 'json') {
        if (new Set(result.columns).size !== result.columns.length) {
          return { ...base, format, formatted: JSON.stringify({ columns: result.columns, rows }, null, 2) }
        }
        const objects = rows.map((row) => Object.fromEntries(result.columns.map((column, i) => [column, row[i]])))
        return { ...base, format, formatted: JSON.stringify(objects, null, 2) }
      }
      return base
    },
    get timeoutMs() {
      return getCfg().queryTimeoutMs
    },
  }

  const sqlExec: SqlToolDefinition = {
    name: 'sql_exec',
    description: 'Executa operações de escrita ou DDL (INSERT / UPDATE / DELETE / CREATE / ALTER / DROP etc., com suporte a params e scripts com várias instruções). Protegido pelo modo somente leitura global/por conexão e pela aprovação de escrita. Retorna o número de linhas afetadas.',
    parameters: compileParameters({
      sql: { type: 'string', required: true, description: 'Instrução SQL de escrita/DDL (obrigatória).' },
      connection: { type: 'string', description: 'Nome da conexão (opcional; padrão: a primeira conexão).' },
      params: { type: 'array', items: {}, description: 'Array de valores de vínculo para operação de escrita parametrizada (opcional; SQLite/MySQL usam ?, PostgreSQL usa $1/$2).' },
    }),
    output: {
      schema: execSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        const changes = typeof rec.changes === 'number' ? rec.changes : 0
        const durationNote = typeof rec.durationMs === 'number' ? ', tempo ' + rec.durationMs + 'ms' : ''
        const tail = changes === 0 ? '\nAtenção: 0 linhas afetadas. Normalmente o WHERE não casou com nenhum dado, ou trata-se de DDL/script com várias instruções; use sql_query para conferir.' : ''
        return [{ type: 'text', text: 'Execução concluída (' + rec.connection + '): ' + changes + ' linhas afetadas' + durationNote + '.' + tail }]
      },
    },
    async execute(rawArgs: unknown, exec: unknown) {
      const currentCfg = getCfg()
      if (currentCfg.readOnly) {
        throw new Error('A configuração global atual tem readOnly=true e o sql_exec está desabilitado. Para operações de escrita, altere readOnly para false no arquivo de configuração do plugin (~/.mcode-suite/sql.json ou MCODESUITE_SQL_CONFIG) e reinicie o servidor MCP.')
      }
      const args = asRecord(rawArgs)
      const sql = requiredString(args, 'sql', 'instrução SQL')
      const params = optionalParams(args)
      const connection = findConnectionIn(currentCfg, optionalString(args, 'connection'))
      if (connection.readOnly === true) {
        throw new Error('A conexão ' + connection.name + ' tem bloqueio de escrita por conexão (readOnly=true) e o sql_exec está desabilitado. Para operações de escrita, altere readOnly para false na configuração dessa conexão.')
      }
      const outerSignal = executionSignal(exec)
      const scope = createTimeoutScope(outerSignal, currentCfg.execTimeoutMs)
      const adapter = getAdapterFor(currentCfg, connection)
      const execOptions: ExecOptions = {
        ...(params !== undefined ? { params } : {}),
        timeoutMs: currentCfg.execTimeoutMs,
      }
      let changes: number
      const t0 = performance.now()
      try {
        changes = await guard(outerSignal, () => adapter.exec(sql, scope.signal, execOptions))
      } finally {
        scope.dispose()
      }
      const durationMs = Math.max(0, Math.round(performance.now() - t0))
      return { connection: connection.name, changes, readOnly: false, durationMs }
    },
    get timeoutMs() {
      return getCfg().execTimeoutMs
    },
  }

  const sqlSchema: SqlToolDefinition = {
    name: 'sql_schema',
    isConcurrencySafe: () => true,
    description: 'Consulta a estrutura do banco: sem table / tables, lista as tabelas (filtre por schema / pattern); com table (aceita schema.table), retorna colunas (tipo/não nulo/chave primária/valor padrão/valores de enum/comentário), índices e chaves estrangeiras dessa tabela; com tables (até 20), obtém a estrutura de várias tabelas em paralelo.',
    parameters: compileParameters({
      table: { type: 'string', description: 'Nome da tabela (opcional; aceita schema.table; sem ele, lista todas as tabelas).' },
      tables: { type: 'array', items: { type: 'string' }, description: 'Consulta em lote da estrutura de várias tabelas (opcional, até 20; aceita schema.table; tem prioridade menor que um table individual).' },
      connection: { type: 'string', description: 'Nome da conexão (opcional; padrão: a primeira conexão).' },
      schema: { type: 'string', description: 'Nome do esquema (opcional; no PostgreSQL, filtra a lista de tabelas pelo esquema informado ou qualifica o nome da tabela).' },
      pattern: { type: 'string', description: 'Padrão de filtro por nome de tabela (opcional; aplicado quando não há table; aceita substring sem diferenciar maiúsculas/minúsculas ou curinga *).' },
    }),
    output: {
      schema: schemaToolSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        const columns = Array.isArray(rec.columns) ? rec.columns : []
        // table informada sem colunas: não pode cair em "0 tabelas", o que diria "banco vazio" quando a tabela não existe.
        if (typeof rec.table === 'string' && rec.table !== '') {
          const displayTable = typeof rec.schema === 'string' && rec.schema !== '' && !rec.table.startsWith(rec.schema + '.')
            ? rec.schema + '.' + rec.table
            : rec.table
          if (columns.length === 0) {
            return [{ type: 'text', text: 'Nenhuma coluna obtida para a tabela ' + displayTable + ': a tabela pode não existir, pode haver divergência de maiúsculas/minúsculas ou de esquema, ou a conta atual não tem permissão de leitura.\nPróximo passo: chame sql_schema (sem table) para ver a lista de tabelas da conexão ' + rec.connection + ' e repita usando o nome exato da lista.' }]
          }
          const tableComment = typeof rec.comment === 'string' && rec.comment.trim() !== '' ? ' (' + rec.comment.trim() + ')' : ''
          const lines = ['Colunas da tabela ' + displayTable + tableComment + ':']
          for (const item of columns) {
            lines.push(formatSchemaColumnLine(item))
          }
          const indexes = Array.isArray(rec.indexes) ? rec.indexes : []
          if (indexes.length > 0) {
            lines.push('', 'Índices (' + indexes.length + '):')
            for (const item of indexes) {
              const idx = asRecord(item)
              const cols = Array.isArray(idx.columns) ? idx.columns.map(String).join(', ') : ''
              lines.push('- ' + String(idx.name ?? '') + (idx.unique === true ? ' (UNIQUE)' : '') + ' (' + cols + ')')
            }
          }
          const foreignKeys = Array.isArray(rec.foreignKeys) ? rec.foreignKeys : []
          if (foreignKeys.length > 0) {
            lines.push('', 'Chaves estrangeiras (' + foreignKeys.length + '):')
            for (const item of foreignKeys) {
              const fk = asRecord(item)
              lines.push('- ' + String(fk.column ?? '') + ' -> ' + String(fk.refTable ?? '') + '.' + String(fk.refColumn ?? ''))
            }
          }
          return [{ type: 'text', text: lines.join('\n') }]
        }
        if (Array.isArray(rec.tableDetails)) {
          const details = rec.tableDetails
          const blocks: string[] = ['Estrutura em lote da conexão ' + rec.connection + ' (' + details.length + ' tabelas):']
          for (const item of details) {
            const d = asRecord(item)
            const rawTable = typeof d.table === 'string' ? d.table : ''
            const displayTable = typeof d.schema === 'string' && d.schema !== '' && !rawTable.startsWith(d.schema + '.')
              ? d.schema + '.' + rawTable
              : rawTable
            const tableComment = typeof d.comment === 'string' && d.comment.trim() !== '' ? ' (' + d.comment.trim() + ')' : ''
            const section: string[] = ['### ' + displayTable + tableComment]
            if (typeof d.error === 'string' && d.error !== '') {
              section.push('Falha na leitura: ' + d.error)
            } else {
              const cols = Array.isArray(d.columns) ? d.columns : []
              if (cols.length === 0) {
                section.push('Nenhuma coluna encontrada para esta tabela (ela pode não existir, pode haver divergência de maiúsculas/minúsculas ou de esquema, ou falta permissão de leitura).')
              } else {
                for (const col of cols) section.push(formatSchemaColumnLine(col))
                const indexes = Array.isArray(d.indexes) ? d.indexes : []
                if (indexes.length > 0) {
                  section.push('Índices (' + indexes.length + '):')
                  for (const idxItem of indexes) {
                    const idx = asRecord(idxItem)
                    const idxCols = Array.isArray(idx.columns) ? idx.columns.map(String).join(', ') : ''
                    section.push('- ' + String(idx.name ?? '') + (idx.unique === true ? ' (UNIQUE)' : '') + ' (' + idxCols + ')')
                  }
                }
                const foreignKeys = Array.isArray(d.foreignKeys) ? d.foreignKeys : []
                if (foreignKeys.length > 0) {
                  section.push('Chaves estrangeiras (' + foreignKeys.length + '):')
                  for (const fkItem of foreignKeys) {
                    const fk = asRecord(fkItem)
                    section.push('- ' + String(fk.column ?? '') + ' -> ' + String(fk.refTable ?? '') + '.' + String(fk.refColumn ?? ''))
                  }
                }
              }
            }
            blocks.push('', ...section)
          }
          return [{ type: 'text', text: blocks.join('\n') }]
        }
        const tables = Array.isArray(rec.tables) ? rec.tables : []
        if (tables.length === 0) {
          const filters: string[] = []
          if (typeof rec.schema === 'string' && rec.schema !== '') filters.push('schema=' + rec.schema)
          if (typeof rec.pattern === 'string' && rec.pattern !== '') filters.push('pattern=' + rec.pattern)
          if (filters.length > 0) {
            return [{ type: 'text', text: 'Nenhuma tabela correspondente na conexão ' + rec.connection + ' (filtros: ' + filters.join(', ') + ').' }]
          }
          if (rec.implicitMemoryDefault === true) {
            return [{ type: 'text', text: 'A conexão ' + rec.connection + ' não tem tabelas de usuário (nenhum banco externo está configurado até agora; em uso o banco em memória temporário embutido :memory:. Adicione sua conexão SQLite / MySQL / PostgreSQL no arquivo de configuração do plugin (~/.mcode-suite/sql.json ou MCODESUITE_SQL_CONFIG) e reinicie o servidor MCP).' }]
          }
          return [{ type: 'text', text: 'A conexão ' + rec.connection + ' não tem tabelas de usuário (o banco pode estar vazio ou a conta enxerga apenas parte dos esquemas).' }]
        }
        return [{ type: 'text', text: 'Tabelas (' + tables.length + '): ' + tables.join(', ') }]
      },
    },
    async execute(rawArgs: unknown, exec: unknown) {
      const args = asRecord(rawArgs)
      const table = optionalString(args, 'table')
      const tablesArg = optionalTableList(args)
      const schemaName = optionalString(args, 'schema')
      const pattern = optionalString(args, 'pattern')
      const tableRef = table !== undefined ? qualifyTableRef(table, schemaName) : undefined
      const batchRefs = table === undefined && tablesArg !== undefined
        ? tablesArg.map((rawTable) => ({ rawTable, tableRef: qualifyTableRef(rawTable, schemaName) }))
        : undefined
      if (table === undefined && batchRefs === undefined && schemaName !== undefined) parseSingleSchema(schemaName)
      const { adapter, name, cfg } = getAdapter(optionalString(args, 'connection'))
      const outerSignal = executionSignal(exec)
      const scope = createTimeoutScope(outerSignal, 30000)
      const signal = scope.signal
      try {
        if (tableRef !== undefined && table !== undefined) {
          if (typeof adapter.describeTableDetail === 'function') {
            const detail = await guard(outerSignal, () => adapter.describeTableDetail!(tableRef, signal))
            return {
              connection: name,
              table: detail.table || table,
              ...(detail.schema !== undefined ? { schema: detail.schema } : {}),
              ...(detail.comment !== undefined && detail.comment !== null && detail.comment !== '' ? { comment: detail.comment } : {}),
              columns: detail.columns,
              indexes: detail.indexes,
              foreignKeys: detail.foreignKeys,
              tables: [],
            }
          }
          const columns = await guard(outerSignal, () => adapter.describeTable(tableRef, signal))
          return { connection: name, table, columns, indexes: [], foreignKeys: [], tables: [] }
        }
        if (batchRefs !== undefined) {
          const tableDetails = await Promise.all(batchRefs.map(async ({ rawTable, tableRef: qualified }) => {
            try {
              if (typeof adapter.describeTableDetail === 'function') {
                const detail = await adapter.describeTableDetail(qualified, signal)
                return {
                  table: detail.table || rawTable,
                  ...(detail.schema !== undefined ? { schema: detail.schema } : {}),
                  ...(detail.comment !== undefined && detail.comment !== null && detail.comment !== '' ? { comment: detail.comment } : {}),
                  columns: detail.columns,
                  indexes: detail.indexes,
                  foreignKeys: detail.foreignKeys,
                }
              }
              const columns = await adapter.describeTable(qualified, signal)
              return { table: rawTable, columns, indexes: [], foreignKeys: [] }
            } catch (error) {
              outerSignal?.throwIfAborted()
              if (signal.aborted) throw annotateError(signal.reason)
              return {
                table: rawTable,
                columns: [],
                indexes: [],
                foreignKeys: [],
                error: annotateError(error).message,
              }
            }
          }))
          return {
            connection: name,
            ...(schemaName !== undefined ? { schema: schemaName } : {}),
            tableDetails,
            tables: [],
            columns: [],
          }
        }
        const allTables = await guard(outerSignal, () => adapter.listTables(signal, schemaName))
        const tables = filterTablesByPattern(allTables, pattern)
        return {
          connection: name,
          ...(schemaName !== undefined ? { schema: schemaName } : {}),
          ...(pattern !== undefined ? { pattern } : {}),
          tables,
          columns: [],
          ...(cfg.implicitMemoryDefault ? { implicitMemoryDefault: true } : {}),
        }
      } finally {
        scope.dispose()
      }
    },
    timeoutMs: 30000,
  }

  const sqlStats: SqlToolDefinition = {
    name: 'sql_stats',
    isConcurrencySafe: () => true,
    description: 'Estatísticas gerais do banco: quantidade de tabelas, linhas e espaço ocupado por tabela e volume total do banco (no SQLite calculado por páginas; em MySQL/PostgreSQL por tabelas do sistema). connection é o nome da conexão (padrão: a primeira conexão). Útil para conhecer o volume de dados antes de escrever a consulta.',
    parameters: compileParameters({
      connection: { type: 'string', description: 'Nome da conexão (opcional; padrão: a primeira conexão).' },
    }),
    output: {
      schema: statsSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        const tables = Array.isArray(rec.tables) ? rec.tables : []
        const lines = ['Conexão ' + rec.connection + ' (' + rec.engine + '): ' + tables.length + ' tabelas' + (typeof rec.sizeBytes === 'number' && rec.sizeBytes >= 0 ? ', volume do banco ' + formatBytes(rec.sizeBytes) : '') + '.']
        for (const item of tables.slice(0, 30)) {
          const t = asRecord(item)
          const label = typeof t.name === 'string' && t.name !== '' ? t.name : '(falha ao ler a lista de tabelas)'
          const rowText = typeof t.rowCount === 'number'
            ? (t.estimated === true ? 'aprox. ' : '') + t.rowCount + ' linhas'
            : 'contagem de linhas desconhecida' + (t.error ? ' (' + t.error + ')' : '')
          const sizeText = typeof t.sizeBytes === 'number' && t.sizeBytes >= 0 ? ', ' + formatBytes(t.sizeBytes) : ''
          lines.push('- ' + label + ': ' + rowText + sizeText)
        }
        if (tables.length > 0 && tables.every((item) => typeof asRecord(item).rowCount !== 'number') && tables.every((item) => asRecord(item).error !== undefined)) {
          lines.push('', 'Próximo passo: quando as estatísticas não puderem ser lidas, confirme com sql_schema que a lista de tabelas funciona e que a conta tem permissão de leitura em tabelas do sistema/information_schema; depois faça a contagem manual com COUNT(*) via sql_query.')
        }
        if (tables.length > 30) lines.push('…exibindo somente as primeiras 30 tabelas')
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute(rawArgs: unknown, exec: unknown) {
      const args = asRecord(rawArgs)
      const { adapter, name, cfg } = getAdapter(optionalString(args, 'connection'))
      const engine = adapter.engine
      const outerSignal = executionSignal(exec)
      const scope = createTimeoutScope(outerSignal, cfg.queryTimeoutMs)
      const signal = scope.signal
      const queryOptions: QueryOptions = { timeoutMs: cfg.queryTimeoutMs }
      let sizeBytes = -1
      const tables: Array<Record<string, unknown>> = []
      try {
        try {
          sizeBytes = await databaseSize(adapter, engine, signal, cfg.queryTimeoutMs)
        } catch {
          outerSignal?.throwIfAborted()
          if (signal.aborted) throw annotateError(signal.reason)
          sizeBytes = -1
        }
        if (engine === 'mysql') {
          try {
            const sql = "SELECT TABLE_NAME, TABLE_ROWS, (DATA_LENGTH + INDEX_LENGTH) AS total_bytes FROM information_schema.tables WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME"
            const result = await adapter.query(sql, undefined, signal, queryOptions)
            for (const row of result.rows) {
              const totalBytes = row[2] !== null && row[2] !== undefined ? Number(row[2]) : undefined
              tables.push({
                name: String(row[0]),
                rowCount: typeof row[1] === 'number' ? row[1] : Number(row[1] ?? 0),
                ...(totalBytes !== undefined && Number.isFinite(totalBytes) && totalBytes >= 0 ? { sizeBytes: totalBytes } : {}),
              })
            }
          } catch (error) {
            outerSignal?.throwIfAborted()
            if (signal.aborted) throw annotateError(signal.reason)
            tables.push({ name: '', error: error instanceof Error ? error.message : String(error) })
          }
        } else if (engine === 'postgres') {
          try {
            const sql = 'SELECT schemaname, relname, n_live_tup, pg_total_relation_size(relid) AS total_bytes FROM pg_stat_user_tables ORDER BY schemaname, relname'
            const result = await adapter.query(sql, undefined, signal, queryOptions)
            for (const row of result.rows) {
              const schemaName = String(row[0] ?? '')
              const relName = String(row[1] ?? '')
              const tableName = schemaName === '' || schemaName === 'public' ? relName : schemaName + '.' + relName
              const totalBytes = row[3] !== null && row[3] !== undefined ? Number(row[3]) : undefined
              tables.push({
                name: tableName,
                rowCount: typeof row[2] === 'number' ? row[2] : Number(row[2] ?? 0),
                ...(totalBytes !== undefined && Number.isFinite(totalBytes) && totalBytes >= 0 ? { sizeBytes: totalBytes } : {}),
              })
            }
          } catch (error) {
            outerSignal?.throwIfAborted()
            if (signal.aborted) throw annotateError(signal.reason)
            tables.push({ name: '', error: error instanceof Error ? error.message : String(error) })
          }
        } else {
          const names = await guard(outerSignal, () => adapter.listTables(signal))
          // Com muitas tabelas (>200), prioriza as estimativas do sqlite_stat1 para não bloquear o event loop por muito tempo; com contagem normal de tabelas mantém o COUNT(*) exato.
          let statEstimates: Map<string, number> | undefined
          if (names.length > 200) {
            try {
              const statResult = await adapter.query('SELECT tbl, stat FROM sqlite_stat1', undefined, signal, queryOptions)
              statEstimates = new Map<string, number>()
              for (const row of statResult.rows) {
                const tbl = String(row[0] ?? '')
                const firstNum = Number(String(row[1] ?? '').trim().split(/\s+/)[0])
                if (tbl !== '' && Number.isFinite(firstNum) && !statEstimates.has(tbl)) {
                  statEstimates.set(tbl, firstNum)
                }
              }
            } catch {
              outerSignal?.throwIfAborted()
              if (signal.aborted) throw annotateError(signal.reason)
              statEstimates = undefined
            }
          }
          for (let idx = 0; idx < names.length; idx += 1) {
            if (idx > 0) {
              await new Promise<void>((resolve) => setImmediate(resolve))
              outerSignal?.throwIfAborted()
              if (signal.aborted) throw annotateError(signal.reason)
            }
            const table = names[idx]
            const estimated = statEstimates?.get(table)
            if (estimated !== undefined) {
              tables.push({ name: table, rowCount: estimated, estimated: true })
              continue
            }
            try {
              const result = await adapter.query('SELECT COUNT(*) FROM ' + quoteIdent(engine, table), 1, signal, queryOptions)
              tables.push({ name: table, rowCount: Number(result.rows[0]?.[0] ?? 0) })
            } catch (error) {
              outerSignal?.throwIfAborted()
              if (signal.aborted) throw annotateError(signal.reason)
              tables.push({ name: table, error: error instanceof Error ? error.message : String(error) })
            }
          }
        }
        return { connection: name, engine, tableCount: tables.filter((t) => t.name !== '').length, tables, sizeBytes }
      } finally {
        scope.dispose()
      }
    },
    get timeoutMs() {
      return getCfg().queryTimeoutMs
    },
  }

  const sqlHealth: SqlToolDefinition = {
    name: 'sql_health',
    isConcurrencySafe: () => true,
    description: 'Autoteste do mcode-sql: testa a conectividade em paralelo e resume a configuração de segurança (modo somente leitura, aprovação de escrita, mascaramento de colunas sensíveis, limite de linhas, tempo limite). Em caso de problema, execute esta ferramenta primeiro para localizar a causa.',
    parameters: compileParameters({}),
    output: {
      schema: healthSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        const connections = Array.isArray(rec.connections) ? rec.connections : []
        const bad = connections.filter((c) => asRecord(c).ok !== true)
        const allConnectionsReadOnly = connections.length > 0 && connections.every((c) => asRecord(c).readOnly === true)
        const lines = ['Autoteste do mcode-sql' + (rec.ok === true ? ': normal.' : ': problemas encontrados.')]
        for (const item of connections) {
          const c = asRecord(item)
          const tags: string[] = []
          if (c.readOnly === true) tags.push('somente leitura')
          if (c.ssl === true) tags.push('SSL')
          const tagSuffix = tags.length > 0 ? ' [' + tags.join(', ') + ']' : ''
          lines.push('- ' + c.name + ' (' + c.engine + ')' + tagSuffix + (c.ok === true ? ' ✅' : ' ❌ ' + String(c.error ?? '')))
        }
        lines.push('- Modo somente leitura: ' + (rec.readOnly === true ? 'ativado (sql_exec desabilitado)' : 'desativado'))
        lines.push('- Aprovação de escrita: ' + String(rec.writeApprovalDetail ?? (rec.writeApproval === true ? 'ativada' : 'desativada')))
        lines.push('- Limite de linhas: ' + String(rec.maxRows) + '; tempo limite de consulta ' + String(rec.queryTimeoutMs) + 'ms; tempo limite de escrita ' + String(rec.execTimeoutMs) + 'ms')
        const redactEnabled = rec.redactColumns === true
        const redactCount = typeof rec.redactPatternCount === 'number' ? rec.redactPatternCount : 0
        lines.push('- Mascaramento de colunas sensíveis: ' + (redactEnabled ? 'ativado (' + redactCount + ' regras)' : 'desativado'))
        if (rec.implicitMemoryDefault === true) {
          lines.push('- Aviso de configuração: nenhum banco externo foi adicionado ainda; está em uso o banco em memória temporário embutido (:memory:). Adicione conexões no arquivo de configuração do plugin (~/.mcode-suite/sql.json ou MCODESUITE_SQL_CONFIG) e reinicie o servidor MCP.')
        }
        // O valor do autoteste está em dizer ao usuário o próximo passo em caso de falha, não apenas exibir ❌.
        if (bad.length > 0) {
          lines.push('- Próximo passo: corrija uma a uma as conexões ❌ acima no arquivo de configuração do plugin (~/.mcode-suite/sql.json ou MCODESUITE_SQL_CONFIG); confira host/port, se o serviço de banco está ativo, usuário e senha ou o caminho e as permissões do arquivo SQLite) e rode sql_health novamente para conferir.')
        }
        if (rec.writeApprovalReady === false) {
          lines.push('- Próximo passo: não é possível confirmar a aprovação de escrita agora. Mude a política de aprovação da sessão para o modo que permite perguntar (ask), ou defina explicitamente writeApproval como false no arquivo de configuração do plugin (~/.mcode-suite/sql.json) (a partir daí o sql_exec não pergunta mais; use com cautela).')
        }
        if (rec.readOnly === true) {
          lines.push('- Observação: com readOnly=true, o sql_exec desabilitado é o esperado pela configuração, não é falha.')
        } else if (allConnectionsReadOnly) {
          lines.push('- Observação: todas as conexões estão configuradas como somente leitura (readOnly=true); o sql_exec está desabilitado e não é necessária aprovação de escrita.')
        }
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute(_rawArgs: unknown, exec: unknown) {
      const { cfg, rows: connections } = await pingAllConnections(executionSignal(exec))
      const bad = connections.filter((c) => c.ok !== true)
      const policy = policyOf(exec)
      const allReadOnly = cfg.readOnly || (cfg.connections.length > 0 && cfg.connections.every((c) => c.readOnly === true))
      const writeApprovalReady = allReadOnly || !cfg.writeApproval || policy === 'ask'
      const writeApprovalDetail = cfg.readOnly
        ? 'configuração global somente leitura, escrita não permitida'
        : allReadOnly
          ? 'todas as conexões estão somente leitura, escrita não permitida'
          : !cfg.writeApproval
            ? 'desativada; as demais políticas do host continuam valendo'
            : policy === 'ask'
              ? 'ativada; pergunta via host'
              : policy === 'never'
                ? 'a política atual never não permite perguntar; troque o modo ou defina writeApproval=false explicitamente'
                : 'não foi possível ler a política de aprovação do host'
      return {
        ok: bad.length === 0 && writeApprovalReady,
        plugin: 'mcode-sql',
        connections,
        readOnly: cfg.readOnly,
        writeApproval: cfg.writeApproval,
        approvalPolicy: policy,
        writeApprovalReady,
        writeApprovalDetail,
        redactColumns: cfg.redactColumns.length > 0,
        redactPatternCount: cfg.redactColumns.length,
        maxRows: cfg.maxRows,
        queryTimeoutMs: cfg.queryTimeoutMs,
        execTimeoutMs: cfg.execTimeoutMs,
        ...(cfg.implicitMemoryDefault ? { implicitMemoryDefault: true } : {}),
      }
    },
    timeoutMs: 30000,
  }

  return { tools: [sqlList, sqlQuery, sqlExec, sqlSchema, sqlStats, sqlHealth], adapters }
}
