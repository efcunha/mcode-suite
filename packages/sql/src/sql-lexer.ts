/**
 * Remoção de ruído léxico de SQL, divisão de instruções, asserção de somente leitura
 * e resumo de scripts de escrita.
 *
 * Percorre comentários, strings, identificadores entre aspas e separadores de ponto e vírgula
 * conforme as regras léxicas reais dos engines SQLite / MySQL / PostgreSQL, evitando que
 * concatenação de comentários ou escapes de aspas desalinhados escondam instruções seguintes.
 *
 * @module mcode-sql/sql-lexer
 */

/** Os três engines que a validação léxica precisa distinguir. */
export type SqlEngine = 'sqlite' | 'mysql' | 'postgres'

/** Tipo de risco crítico de operação de escrita. */
export type WriteRiskKind = 'drop' | 'truncate' | 'delete_without_where' | 'update_without_where'

/** Aviso de risco crítico correspondente a uma única instrução de escrita. */
export interface WriteRiskWarning {
  statementIndex: number // 1-based index among effective statements
  kind: WriteRiskKind
  message: string
}

interface ScanOptions {
  /**
   * No modo padrão do MySQL (sem ANSI_QUOTES), `\"` dentro de uma string entre aspas duplas
   * é escape; com false, aplica a semântica de ANSI_QUOTES e trata a barra invertida dentro
   * das aspas duplas como literal.
   */
  mysqlDoubleQuoteBackslash?: boolean
}

interface ScanResult {
  stripped: string
  statements: string[]
}

/** Allowlist de palavras-chave de instruções somente leitura. */
const READ_KEYWORDS = /^(select|pragma|explain|show|describe|desc|with)\b/i

/** Palavras-chave de consulta somente leitura que aceitam parênteses externos (por exemplo `(SELECT 1) UNION (SELECT 2)`). */
const PAREN_READ_KEYWORDS = /^(select|with)\b/i

/** Palavras-chave iniciais de consultas de conjunto de resultados elegíveis a paginação por cursor/subconsulta. */
const CURSOR_ELIGIBLE_KEYWORDS = /^(select|with|values|table)\b/i

/**
 * Palavras-chave de escrita: basta aparecerem em uma instrução SELECT/EXPLAIN/WITH para haver recusa.
 *
 * `replace(?!\s*\()` libera a função de string `REPLACE(a, b, c)` e
 * continua bloqueando instruções de escrita como `REPLACE INTO ...` / `REPLACE tbl SET ...`.
 */
const WRITE_KEYWORDS = /\b(?:insert|update|delete|replace(?!\s*\()|merge|drop|alter|create|truncate|call|execute|copy|grant|revoke|attach|detach|vacuum|reindex|refresh|set|reset|begin|commit|rollback|savepoint|release|analyze|load_extension)\b/i

/** Cláusula de bloqueio de linha: recusada tanto em consultas somente leitura quanto em consultas com cursor. */
const ROW_LOCK_CLAUSES = /\bfor\s+(?:update|no\s+key\s+update|share|key\s+share)\b|\block\s+in\s+share\s+mode\b/i

/** Verbos da instrução principal que podem aparecer depois de um CTE `WITH`. */
const MAIN_AFTER_WITH_VERBS = new Set([
  'select',
  'insert',
  'update',
  'delete',
  'merge',
  'replace',
  'values',
  'table',
])

/** Número máximo de avisos críticos exibidos diretamente no resumo de aprovação. */
const MAX_WRITE_RISK_DISPLAY = 20

/** Sintaxe da lista de opções `EXPLAIN (ANALYZE, BUFFERS, ...)` do PostgreSQL. */
const EXPLAIN_OPTION_LIST = /^(explain\s*\()(\s*[a-z_]+(?:\s+(?:on|off|true|false|text|xml|json|yaml|none|binary|1|0))?(?:\s*,\s*[a-z_]+(?:\s+(?:on|off|true|false|text|xml|json|yaml|none|binary|1|0))?)*\s*)(\))(?=\s*\S)/i

/** PRAGMAs somente leitura permitidos sem parâmetros (consultas de introspecção e de estado da sessão). */
const READONLY_PRAGMAS = new Set([
  'application_id',
  'auto_vacuum',
  'cell_size_check',
  'collation_list',
  'compile_options',
  'data_version',
  'database_list',
  'encoding',
  'freelist_count',
  'function_list',
  'journal_mode',
  'legacy_file_format',
  'mmap_size',
  'module_list',
  'page_count',
  'page_size',
  'pragma_list',
  'schema_version',
  'sqlite_version',
  'user_version',
])

/** PRAGMAs de introspecção somente leitura que aceitam um parâmetro identificador. */
const READONLY_PRAGMAS_WITH_ARG = new Set([
  'foreign_key_check',
  'foreign_key_list',
  'index_info',
  'index_list',
  'index_xinfo',
  'integrity_check',
  'quick_check',
  'table_info',
  'table_list',
  'table_xinfo',
])

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Za-z0-9_$]/.test(ch)
}

/**
 * No PostgreSQL, somente `E'…'` / `e'…'` tratam a barra invertida como escape de aspa simples;
 * `'…'` comum e `U&'…'` (a string com escape Unicode aceita apenas `''` como escape de aspa
 * simples, e `UESCAPE '!'` pode tornar o literal `\` válido) nunca tratam `\'` como aspa escapada.
 */
function isPostgresEscapeString(sql: string, quoteIndex: number): boolean {
  const prev = sql[quoteIndex - 1]
  return (prev === 'E' || prev === 'e') && !isWordChar(sql[quoteIndex - 2])
}

/**
 * No MySQL, `--` só forma comentário de linha quando seguido de espaço em branco, caractere
 * de controle ou fim da entrada; caso contrário `--1` é lido como dupla negação.
 */
function isMysqlDashComment(sql: string, dashIndex: number): boolean {
  const after = dashIndex + 2
  if (after >= sql.length) return true
  const code = sql.charCodeAt(after)
  return code <= 0x20 || code === 0x7f
}

/** Casa a etiqueta de abertura de dollar-quote `$$` ou `$tag$` do PostgreSQL. */
function matchDollarTag(sql: string, start: number): string | undefined {
  if (isWordChar(sql[start - 1])) return undefined
  if (sql[start + 1] === '$') return '$$'
  const first = sql[start + 1]
  if (first === undefined || !/[A-Za-z_]/.test(first)) return undefined
  let j = start + 2
  while (j < sql.length && /[A-Za-z0-9_]/.test(sql[j])) j += 1
  if (sql[j] === '$') return sql.slice(start, j + 1)
  return undefined
}

/**
 * Varredura léxica em passada única com reconhecimento de dialeto: produz ao mesmo tempo o
 * “SQL sem ruído” e o “array de instruções originais divididas no ponto e vírgula de nível superior”.
 *
 * Pontos das regras:
 * - Todo comentário, string ou identificador removido emite ao menos um espaço (ou preserva a quebra de linha); nunca concatena tokens adjacentes.
 * - No MySQL / sem engine especificado, comentários condicionais (`/*!50000 ...`) têm apenas os delimitadores removidos, preservando o SQL executável interno.
 * - O PostgreSQL aceita comentários de bloco aninhados, pareando os delimitadores de abertura e fechamento por profundidade.
 * - `#` só é comentário de linha no MySQL; PostgreSQL / SQLite / sem engine especificado preservam `#` (como PG `#` / `#>` / `#>>` / `#-`).
 * - Aspas simples sempre aceitam escape `''`; a barra invertida só escapa no MySQL ou em PostgreSQL `E'…'` / `e'…'`.
 * - Aspas duplas sempre aceitam escape `""`; no MySQL, `mysqlDoubleQuoteBackslash` alterna a semântica padrão/ANSI_QUOTES.
 * - A crase aceita escape de crase dupla `` `` ``, nunca escape por barra invertida.
 * - Colchetes `[...]` só valem como identificador entre aspas no SQLite / sem engine especificado; PG / MySQL os tratam como caracteres comuns.
 * - Dollar-quote `$tag$...$tag$` só tem efeito no PostgreSQL / sem engine especificado.
 */
function scanSql(sql: string, engine?: SqlEngine, options?: ScanOptions): ScanResult {
  const mysqlDoubleQuoteBackslash = options?.mysqlDoubleQuoteBackslash ?? true
  const supportsMysqlConditional = engine === 'mysql' || engine === undefined
  const supportsNestedBlockComment = engine === 'postgres'
  const supportsHashComment = engine === 'mysql'
  const supportsBracketIdent = engine === 'sqlite' || engine === undefined
  const supportsDollarQuote = engine === 'postgres' || engine === undefined

  let out = ''
  const statements: string[] = []
  let stmtStart = 0
  let segmentHasToken = false
  let mysqlConditionalDepth = 0
  let i = 0

  while (i < sql.length) {
    const ch = sql[i]
    const next = sql[i + 1]

    if (ch === '-' && next === '-' && (engine !== 'mysql' || isMysqlDashComment(sql, i))) {
      i += 2
      while (i < sql.length && sql[i] !== '\n') i += 1
      if (i < sql.length && sql[i] === '\n') {
        out += '\n'
        i += 1
      } else {
        out += ' '
      }
      continue
    }

    if (supportsHashComment && ch === '#') {
      i += 1
      while (i < sql.length && sql[i] !== '\n') i += 1
      if (i < sql.length && sql[i] === '\n') {
        out += '\n'
        i += 1
      } else {
        out += ' '
      }
      continue
    }

    if (ch === '/' && next === '*') {
      if (supportsMysqlConditional && sql[i + 2] === '!') {
        mysqlConditionalDepth += 1
        i += 3
        while (i < sql.length && sql[i] >= '0' && sql[i] <= '9') i += 1
        out += ' '
        continue
      }
      if (supportsNestedBlockComment) {
        let depth = 1
        i += 2
        while (i < sql.length && depth > 0) {
          if (sql[i] === '/' && sql[i + 1] === '*') {
            depth += 1
            i += 2
          } else if (sql[i] === '*' && sql[i + 1] === '/') {
            depth -= 1
            i += 2
          } else {
            i += 1
          }
        }
        out += ' '
        continue
      }
      i += 2
      while (i < sql.length) {
        if (sql[i] === '*' && sql[i + 1] === '/') {
          i += 2
          break
        }
        i += 1
      }
      out += ' '
      continue
    }

    if (mysqlConditionalDepth > 0 && ch === '*' && next === '/') {
      mysqlConditionalDepth -= 1
      i += 2
      out += ' '
      continue
    }

    if (ch === "'") {
      segmentHasToken = true
      out += ' '
      const backslashEscapes = engine === 'mysql' || (engine === 'postgres' && isPostgresEscapeString(sql, i))
      i += 1
      while (i < sql.length) {
        if (backslashEscapes && sql[i] === '\\') {
          i += 2
          continue
        }
        if (sql[i] === "'" && sql[i + 1] === "'") {
          i += 2
          continue
        }
        if (sql[i] === "'") {
          i += 1
          break
        }
        i += 1
      }
      continue
    }

    if (ch === '"') {
      segmentHasToken = true
      out += ' '
      const backslashEscapes = engine === 'mysql' && mysqlDoubleQuoteBackslash
      i += 1
      while (i < sql.length) {
        if (backslashEscapes && sql[i] === '\\') {
          i += 2
          continue
        }
        if (sql[i] === '"' && sql[i + 1] === '"') {
          i += 2
          continue
        }
        if (sql[i] === '"') {
          i += 1
          break
        }
        i += 1
      }
      continue
    }

    if (ch === '`') {
      segmentHasToken = true
      out += ' '
      i += 1
      while (i < sql.length) {
        if (sql[i] === '`' && sql[i + 1] === '`') {
          i += 2
          continue
        }
        if (sql[i] === '`') {
          i += 1
          break
        }
        i += 1
      }
      continue
    }

    if (supportsBracketIdent && ch === '[') {
      segmentHasToken = true
      out += ' '
      i += 1
      while (i < sql.length && sql[i] !== ']') i += 1
      if (i < sql.length) i += 1
      continue
    }

    if (supportsDollarQuote && ch === '$') {
      const tag = matchDollarTag(sql, i)
      if (tag !== undefined) {
        segmentHasToken = true
        out += ' '
        i += tag.length
        const end = sql.indexOf(tag, i)
        i = end === -1 ? sql.length : end + tag.length
        continue
      }
    }

    if (ch === ';') {
      if (segmentHasToken) {
        const piece = sql.slice(stmtStart, i).trim()
        if (piece !== '') statements.push(piece)
      }
      stmtStart = i + 1
      segmentHasToken = false
      out += ch
      i += 1
      continue
    }

    if (!/\s/.test(ch)) segmentHasToken = true
    out += ch
    i += 1
  }

  if (segmentHasToken) {
    const piece = sql.slice(stmtStart).trim()
    if (piece !== '') statements.push(piece)
  }

  return { stripped: out, statements }
}

/**
 * Remove strings, identificadores entre aspas e comentários, preservando as palavras-chave SQL reais e os pontos e vírgulas.
 * Os trechos removidos sempre são substituídos por espaço em branco, evitando que tokens adjacentes se colem.
 */
export function stripSqlNoise(sql: string, engine?: SqlEngine): string {
  return scanSql(sql, engine).stripped
}

/**
 * Divide o script SQL nos pontos e vírgulas de nível superior conforme a léxica do engine e retorna
 * a lista de instruções originais sem espaços nas pontas (segmentos vazios e de puro comentário
 * são ignorados automaticamente).
 */
export function splitSqlStatements(sql: string, engine?: SqlEngine): string[] {
  return scanSql(sql, engine).statements
}

/**
 * Allowlist de PRAGMA: libera apenas introspecção somente leitura.
 *
 * No SQLite, `PRAGMA name(value)` e `PRAGMA name = value` são totalmente equivalentes;
 * bloquear apenas o sinal de igual deixaria passar chamadas como `PRAGMA foreign_keys(0)` /
 * `PRAGMA writable_schema(1)`, que alteram o estado da conexão ou do arquivo do banco,
 * por isso a liberação é feita por allowlist de nomes.
 */
function assertReadOnlyPragma(statement: string): void {
  const match = /^pragma\s+(?:[a-z_][a-z0-9_]*\.)?([a-z_][a-z0-9_]*)\s*(.*)$/i.exec(statement)
  if (match === null) throw new Error('Não foi possível analisar este PRAGMA; sql_query aceita apenas instruções PRAGMA de introspecção somente leitura.')
  const pragmaName = match[1].toLowerCase()
  const rest = match[2].trim()
  if (rest !== '' && /^[=(]/.test(rest)) {
    if (!READONLY_PRAGMAS_WITH_ARG.has(pragmaName)) {
      throw new Error('sql_query não aceita o PRAGMA ' + pragmaName.toUpperCase() + ' com parâmetro (PRAGMA name(value) é equivalente a name=value e altera o estado da conexão ou do banco). Use sql_exec.')
    }
    return
  }
  if (!READONLY_PRAGMAS.has(pragmaName) && !READONLY_PRAGMAS_WITH_ARG.has(pragmaName)) {
    throw new Error('sql_query libera apenas a allowlist de PRAGMA somente leitura (table_info / index_list / page_count / user_version etc.); ' + pragmaName.toUpperCase() + ' não está na allowlist. Para alterar, use sql_exec.')
  }
}

/**
 * Remove apenas a opção `ANALYZE` do cabeçalho de `EXPLAIN/DESCRIBE/DESC ANALYZE ...` e de
 * `EXPLAIN (ANALYZE, BUFFERS) ...`, preservando o corpo da instrução explicada e o `ANALYZE`
 * em outras posições, garantindo que `EXPLAIN/DESC ANALYZE DELETE ...` e o `ANALYZE`
 * isolado continuem sendo bloqueados.
 */
function normalizeExplainHeader(statement: string): string {
  const withOptions = EXPLAIN_OPTION_LIST.exec(statement)
  if (withOptions !== null) {
    const cleanedOptions = withOptions[2].replace(/\banalyze\b/gi, ' ')
    return withOptions[1] + cleanedOptions + withOptions[3] + statement.slice(withOptions[0].length)
  }
  return statement.replace(/^((?:explain|describe|desc)\s+)analyze(?=\s+\S)/i, '$1 ')
}

function validateReadQueryPass(trimmed: string, engine?: SqlEngine, options?: ScanOptions): void {
  const scan = scanSql(trimmed, engine, options)
  const cleanTrimmed = scan.stripped.trim()
  const leadingParens = cleanTrimmed.startsWith('(')
  const head = leadingParens ? cleanTrimmed.replace(/^(?:\(\s*)+/, '') : cleanTrimmed
  const allowedHead = leadingParens ? PAREN_READ_KEYWORDS.test(head) : READ_KEYWORDS.test(head)
  if (!allowedHead) {
    throw new Error('sql_query aceita apenas instruções somente leitura (SELECT / PRAGMA / EXPLAIN / SHOW / DESCRIBE / WITH). Para operações de escrita, use sql_exec.')
  }
  if (scan.statements.length > 1) {
    throw new Error('sql_query permite apenas uma instrução por vez.')
  }
  const single = scan.stripped.split(';').map((part) => part.trim()).find((part) => part !== '') ?? ''
  const first = /^[a-z]+/i.exec(head)?.[0]?.toLowerCase() ?? ''
  if (first === 'pragma') {
    assertReadOnlyPragma(single)
  } else if (first === 'show') {
    // SHOW já é somente leitura; não varre palavras-chave de escrita (evita bloquear SHOW CREATE TABLE por engano).
  } else {
    const target = first === 'explain' || first === 'describe' || first === 'desc'
      ? normalizeExplainHeader(single)
      : single
    if (/\binto\b/i.test(target)) throw new Error('sql_query não aceita SELECT INTO (escrita em tabela ou OUTFILE). Use sql_exec.')
    if (ROW_LOCK_CLAUSES.test(target)) {
      throw new Error('sql_query não aceita consultas com bloqueio de linha FOR UPDATE/FOR SHARE. Use sql_exec.')
    }
    const hit = WRITE_KEYWORDS.exec(target)
    if (hit !== null) {
      throw new Error('Palavra-chave de escrita detectada: ' + hit[0].toUpperCase() + '; sql_query aceita apenas consultas somente leitura. Para operações de escrita, use sql_exec.')
    }
  }
}

/**
 * Valida uma consulta somente leitura: início na allowlist após a remoção de ruído léxico,
 * varredura de palavras-chave de escrita, instrução única e allowlist de PRAGMA.
 *
 * `engine` define as regras de dialeto para barra invertida, comentários e aspas; quando omitido,
 * a validação usa a semântica mais conservadora. No engine MySQL, como não é possível prever se a
 * sessão habilitou `ANSI_QUOTES`, trechos entre aspas duplas que contenham `\"` são validados nos
 * dois modos; se qualquer modo detectar múltiplas instruções ou palavra-chave de escrita, a consulta é recusada.
 */
export function assertReadQuery(sql: string, engine?: SqlEngine): string {
  const trimmed = sql.trim()
  if (engine === 'mysql') {
    validateReadQueryPass(trimmed, engine, { mysqlDoubleQuoteBackslash: false })
    if (trimmed.includes('"') && trimmed.includes('\\')) {
      validateReadQueryPass(trimmed, engine, { mysqlDoubleQuoteBackslash: true })
    }
  } else {
    validateReadQueryPass(trimmed, engine)
  }
  return trimmed.replace(/;+\s*$/, '').trim()
}

function isCursorEligibleQueryPass(trimmed: string, engine?: SqlEngine, options?: ScanOptions): boolean {
  const scan = scanSql(trimmed, engine, options)
  if (scan.statements.length !== 1) return false
  const cleanTrimmed = scan.stripped.trim()
  if (cleanTrimmed === '') return false
  const head = cleanTrimmed.startsWith('(') ? cleanTrimmed.replace(/^(?:\(\s*)+/, '') : cleanTrimmed
  if (!CURSOR_ELIGIBLE_KEYWORDS.test(head)) return false
  const single = scan.stripped.split(';').map((part) => part.trim()).find((part) => part !== '') ?? ''
  if (single === '') return false
  if (/\binto\b/i.test(single)) return false
  if (ROW_LOCK_CLAUSES.test(single)) return false
  if (WRITE_KEYWORDS.test(single)) return false
  return true
}

/**
 * Indica se uma consulta somente leitura é elegível à paginação por cursor/subconsulta
 * (`SELECT` / `WITH` / `VALUES` / `TABLE`).
 *
 * Retorna `true` apenas para uma única consulta de conjunto de resultados somente leitura; para
 * `EXPLAIN` / `SHOW` / `DESCRIBE` / `DESC` / `PRAGMA`, string vazia, múltiplas instruções e qualquer
 * SQL que contenha palavra-chave de escrita, `INTO` ou cláusula de bloqueio de linha, retorna `false` por precaução.
 */
export function isCursorEligibleQuery(sql: string, engine?: SqlEngine): boolean {
  const trimmed = sql.trim()
  if (trimmed === '') return false
  if (engine === 'mysql') {
    if (!isCursorEligibleQueryPass(trimmed, engine, { mysqlDoubleQuoteBackslash: false })) return false
    if (trimmed.includes('"') && trimmed.includes('\\')) {
      return isCursorEligibleQueryPass(trimmed, engine, { mysqlDoubleQuoteBackslash: true })
    }
    return true
  }
  return isCursorEligibleQueryPass(trimmed, engine)
}

type TopLevelToken =
  | { type: 'word'; value: string; dotPrefixed: boolean }
  | { type: 'paren' }
  | { type: 'comma' }

/**
 * Extrai do SQL já sem ruído a sequência de tokens de nível superior (profundidade de parênteses 0)
 * e colapsa cada bloco `(...)` de nível superior em um único marcador `paren`.
 *
 * Assim, o `WHERE` dentro de um CTE ou de uma subconsulta como `SET col = (SELECT ... WHERE ...)`
 * nunca se mistura ao nível superior, evitando que seja confundido com o `WHERE` externo de
 * `DELETE` / `UPDATE`.
 */
function extractTopLevelTokens(cleaned: string): TopLevelToken[] {
  const tokens: TopLevelToken[] = []
  let depth = 0
  let i = 0
  while (i < cleaned.length) {
    const ch = cleaned[i]
    if (ch === '(') {
      if (depth === 0) tokens.push({ type: 'paren' })
      depth += 1
      i += 1
      continue
    }
    if (ch === ')') {
      if (depth > 0) depth -= 1
      i += 1
      continue
    }
    if (depth > 0) {
      i += 1
      continue
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' })
      i += 1
      continue
    }
    if (isWordChar(ch)) {
      const start = i
      while (i < cleaned.length && isWordChar(cleaned[i])) i += 1
      tokens.push({
        type: 'word',
        value: cleaned.slice(start, i).toLowerCase(),
        dotPrefixed: start > 0 && cleaned[start - 1] === '.',
      })
      continue
    }
    i += 1
  }
  return tokens
}

function isWordToken(token: TopLevelToken | undefined, expected?: string): boolean {
  if (token === undefined || token.type !== 'word') return false
  return expected === undefined || token.value === expected
}

/**
 * Localiza o índice do verbo da instrução principal de nível superior em `tokens`.
 *
 * Se a instrução começa com `WITH`, pula `[RECURSIVE]` e cada definição de CTE
 * (`[name] [(cols)] AS [[NOT] MATERIALIZED] (...)` e as cláusulas opcionais `SEARCH`/`CYCLE`
 * do PostgreSQL), retornando o índice do verbo da instrução principal depois dos CTEs.
 */
function findMainVerbIndex(tokens: TopLevelToken[]): number {
  const first = tokens[0]
  if (first === undefined || first.type !== 'word') return -1
  if (first.value !== 'with') return 0
  let idx = 1
  if (isWordToken(tokens[idx], 'recursive')) idx += 1
  while (idx < tokens.length) {
    if (isWordToken(tokens[idx]) && !isWordToken(tokens[idx], 'as')) idx += 1
    if (tokens[idx]?.type === 'paren') idx += 1
    if (!isWordToken(tokens[idx], 'as')) break
    idx += 1
    if (isWordToken(tokens[idx], 'not')) idx += 1
    if (isWordToken(tokens[idx], 'materialized')) idx += 1
    if (tokens[idx]?.type !== 'paren') break
    idx += 1
    while (idx < tokens.length) {
      const token = tokens[idx]
      if (token.type === 'comma') break
      if (token.type === 'word' && !token.dotPrefixed && MAIN_AFTER_WITH_VERBS.has(token.value)) break
      idx += 1
    }
    if (tokens[idx]?.type === 'comma') {
      idx += 1
      continue
    }
    break
  }
  return idx < tokens.length && tokens[idx].type === 'word' ? idx : -1
}

function analyzeStatementRisk(cleaned: string, statementIndex: number): WriteRiskWarning | undefined {
  const tokens = extractTopLevelTokens(cleaned)
  const first = tokens[0]
  if (first === undefined || first.type !== 'word') return undefined

  if (first.value === 'drop') {
    let objIdx = 1
    const second = tokens[objIdx]
    if (second?.type === 'word' && (second.value === 'temporary' || second.value === 'temp')) {
      objIdx += 1
    }
    const obj = tokens[objIdx]
    if (obj?.type === 'word' && obj.value === 'database') {
      return {
        statementIndex,
        kind: 'drop',
        message: `A instrução ${statementIndex} contém uma operação DROP DATABASE irreversível (o banco será excluído permanentemente)`,
      }
    }
    if (obj?.type === 'word' && obj.value === 'schema') {
      return {
        statementIndex,
        kind: 'drop',
        message: `A instrução ${statementIndex} contém uma operação DROP SCHEMA irreversível (o esquema será excluído permanentemente)`,
      }
    }
    if (obj?.type === 'word' && obj.value === 'table') {
      return {
        statementIndex,
        kind: 'drop',
        message: `A instrução ${statementIndex} contém uma operação DROP TABLE irreversível (o objeto será excluído permanentemente)`,
      }
    }
    return {
      statementIndex,
      kind: 'drop',
      message: `A instrução ${statementIndex} contém uma operação DROP irreversível (o objeto será excluído permanentemente)`,
    }
  }

  if (first.value === 'truncate') {
    return {
      statementIndex,
      kind: 'truncate',
      message: `A instrução ${statementIndex} contém uma operação TRUNCATE irreversível (toda a tabela será esvaziada)`,
    }
  }

  const verbIdx = findMainVerbIndex(tokens)
  if (verbIdx === -1) return undefined
  const verbToken = tokens[verbIdx]
  if (verbToken.type !== 'word') return undefined

  if (verbToken.value === 'delete' || verbToken.value === 'update') {
    const hasTopLevelWhere = tokens
      .slice(verbIdx + 1)
      .some((token) => token.type === 'word' && !token.dotPrefixed && token.value === 'where')
    if (!hasTopLevelWhere) {
      if (verbToken.value === 'delete') {
        return {
          statementIndex,
          kind: 'delete_without_where',
          message: `A instrução ${statementIndex} é um DELETE sem condição WHERE (todas as linhas da tabela serão excluídas)`,
        }
      }
      return {
        statementIndex,
        kind: 'update_without_where',
        message: `A instrução ${statementIndex} é um UPDATE sem condição WHERE (todas as linhas da tabela serão alteradas)`,
      }
    }
  }

  return undefined
}

/**
 * Varre instruções de alto risco em um script de escrita: `DROP`, `TRUNCATE` e `DELETE` / `UPDATE`
 * sem condição `WHERE` de nível superior.
 *
 * Primeiro divide as instruções conforme o dialeto e remove comentários, strings e identificadores
 * entre aspas; em seguida colapsa os blocos de parênteses de nível superior, evitando que comentários,
 * literais forjados ou um `WHERE` dentro de CTE/subconsulta mascarem uma alteração ou exclusão da tabela inteira.
 */
export function analyzeWriteRisks(sql: string, engine?: SqlEngine): WriteRiskWarning[] {
  const statements = splitSqlStatements(sql.trim(), engine)
  const warnings: WriteRiskWarning[] = []
  statements.forEach((statement, index) => {
    const cleaned = stripSqlNoise(statement, engine)
    if (cleaned.trim() === '') return
    const warning = analyzeStatementRisk(cleaned, index + 1)
    if (warning !== undefined) warnings.push(warning)
  })
  return warnings
}

/**
 * Condensa um script de escrita em um resumo legível para o cartão de aprovação.
 *
 * Ponto-chave: depois de dividir conforme o dialeto, lista cada instrução individualmente e destaca
 * no início os avisos de risco crítico e a contagem por tipo de instrução. Mesmo que o corpo do
 * script seja omitido, um DROP / DELETE na segunda instrução ou na enésima não desaparece do texto de aprovação.
 */
export function summarizeWriteScript(sql: string, engine?: SqlEngine): string {
  const trimmed = sql.trim()
  const statements = splitSqlStatements(trimmed, engine)
    .map((statement) => {
      const cleaned = stripSqlNoise(statement, engine).replace(/\s+/g, ' ').trim()
      return cleaned !== '' ? cleaned : statement.replace(/\s+/g, ' ').trim()
    })
    .filter((part) => part !== '')
  const effective = statements.length === 0 ? ['(nenhuma instrução)'] : statements
  const tally = new Map<string, number>()
  for (const statement of effective) {
    const keyword = /^[(\s]*([a-z]+)/i.exec(statement)?.[1]?.toUpperCase() ?? '?'
    tally.set(keyword, (tally.get(keyword) ?? 0) + 1)
  }
  const lines: string[] = []
  const risks = analyzeWriteRisks(trimmed, engine)
  if (risks.length > 0) {
    lines.push('⚠️ Avisos de risco crítico:')
    for (const risk of risks.slice(0, MAX_WRITE_RISK_DISPLAY)) {
      lines.push('  - ' + risk.message)
    }
    if (risks.length > MAX_WRITE_RISK_DISPLAY) {
      lines.push('  …e mais ' + (risks.length - MAX_WRITE_RISK_DISPLAY) + ' avisos de risco crítico')
    }
  }
  lines.push('Total de ' + effective.length + ' instruções:')
  effective.slice(0, 100).forEach((statement, index) => {
    lines.push('  ' + (index + 1) + '. ' + (statement.length > 120 ? statement.slice(0, 120) + '…' : statement))
  })
  if (effective.length > 100) lines.push('  …e mais ' + (effective.length - 100) + ' instruções')
  lines.push('Tipos de instrução: ' + [...tally.entries()].map(([keyword, count]) => keyword + '×' + count).join(', '))
  if (trimmed.length <= 800) {
    lines.push('', 'SQL completo: ' + trimmed)
  } else {
    lines.push('', 'O SQL completo tem ' + trimmed.length + ' caracteres; consulte os parâmetros desta chamada de ferramenta.')
  }
  return lines.join('\n')
}
