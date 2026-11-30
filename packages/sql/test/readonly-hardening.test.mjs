import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  apply,
  assertReadQuery,
  buildSqlTools,
  createAdapter,
  postgresPoolConfig,
  resolveConfig,
  summarizeWriteScript,
} from '../lib/index.js'
import {
  analyzeWriteRisks,
  isCursorEligibleQuery,
} from '../lib/sql-lexer.js'

const dir = mkdtempSync(join(tmpdir(), 'mcode-sql-ro-'))
const file = join(dir, 'app.db')
process.on('exit', () => { try { rmSync(dir, { recursive: true, force: true }) } catch {} })

// O servidor enxerga: SELECT '\'; DELETE FROM users; --'
// PostgreSQL (standard_conforming_strings=on) e SQLite tratam isso como duas instruções.
const BACKSLASH_PAYLOAD = "SELECT '\\'; DELETE FROM users; --'"
// Em identificadores entre aspas duplas a barra invertida não escapa em nenhum dos três motores.
const IDENT_PAYLOAD = `SELECT 1 AS "x\\"; UPDATE users SET secret = 'pwned'; --"`

test('#3 payload com barra invertida: PostgreSQL / SQLite tratam como duas instruções, conforme a semântica do servidor, e rejeitam', () => {
  assert.throws(() => assertReadQuery(BACKSLASH_PAYLOAD, 'postgres'), /permite apenas uma instrução por vez/)
  assert.throws(() => assertReadQuery(BACKSLASH_PAYLOAD, 'sqlite'), /permite apenas uma instrução por vez/)
  // Sem engine informado vale a semântica literal mais conservadora: também rejeita.
  assert.throws(() => assertReadQuery(BACKSLASH_PAYLOAD), /permite apenas uma instrução por vez/)
})

test('#3 payload com barra invertida: MySQL trata \\ como escape por padrão, então a string inteira é uma só (igual a mysql2 multipleStatements=false)', () => {
  const sql = assertReadQuery(BACKSLASH_PAYLOAD, 'mysql')
  assert.equal(sql, BACKSLASH_PAYLOAD)
})

test('#3 barra invertida dentro de identificador entre aspas duplas não escapa (os três motores rejeitam a segunda instrução)', () => {
  for (const engine of ['postgres', 'sqlite', 'mysql', undefined]) {
    assert.throws(() => assertReadQuery(IDENT_PAYLOAD, engine), /permite apenas uma instrução por vez/, 'engine=' + engine)
  }
})

test('#3 PostgreSQL ainda aceita strings de escape E\'…\' válidas e rejeita a segunda instrução depois delas', () => {
  // Na string E, \\' é aspas escapadas: há uma única instrução.
  const escapeString = "SELECT E'it\\'s'"
  assert.equal(assertReadQuery(escapeString, 'postgres'), escapeString)
  // A string E só termina depois de \\', então o DELETE seguinte é realmente uma segunda instrução.
  assert.throws(() => assertReadQuery("SELECT E'it\\'s'; DELETE FROM users", 'postgres'), /permite apenas uma instrução por vez/)
})

test('#3 a forma funcional de PRAGMA não fura mais a lista permitida', () => {
  const blocked = [
    'PRAGMA journal_mode(wal)',
    'PRAGMA user_version(4242)',
    'PRAGMA foreign_keys(0)',
    'PRAGMA ignore_check_constraints(1)',
    'PRAGMA writable_schema(1)',
    'PRAGMA synchronous(0)',
    'PRAGMA secure_delete(0)',
    'PRAGMA cell_size_check(0)',
    'PRAGMA cache_size(-200000)',
    'PRAGMA temp_store(2)',
    'PRAGMA foreign_keys = 0',
    'PRAGMA journal_mode=WAL',
    'PRAGMA user_version = 7',
  ]
  for (const sql of blocked) {
    assert.throws(() => assertReadQuery(sql, 'sqlite'), /PRAGMA/, sql)
  }
})

test('#3 introspecção PRAGMA somente leitura continua disponível', () => {
  const allowed = [
    "PRAGMA table_info('users')",
    'PRAGMA table_info(users)',
    'PRAGMA index_list(users)',
    'PRAGMA foreign_key_list(users)',
    'PRAGMA foreign_key_check',
    'PRAGMA foreign_key_check(users)',
    'PRAGMA page_count',
    'PRAGMA page_size',
    'PRAGMA user_version',
    'PRAGMA database_list',
    'PRAGMA integrity_check',
    'PRAGMA compile_options',
  ]
  for (const sql of allowed) {
    assert.doesNotThrow(() => assertReadQuery(sql, 'sqlite'), sql)
  }
})

test('#3 com readOnly, a conexão PostgreSQL mantém o padrão de inicialização somente leitura', () => {
  const connection = { name: 'pg', engine: 'postgres', host: 'h', database: 'd', user: 'u' }
  assert.equal(postgresPoolConfig(connection, false).options, undefined)
  assert.equal(postgresPoolConfig(connection, true).options, '-c default_transaction_read_only=on')
})

test('#3 com readOnly, o próprio motor SQLite rejeita as operações de escrita', async () => {
  const writable = createAdapter({ name: 'w', engine: 'sqlite', file })
  await writable.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')
  await writable.exec("INSERT INTO users (name) VALUES ('a')")
  await writable.close()

  const readOnly = createAdapter({ name: 'r', engine: 'sqlite', file }, { readOnly: true })
  const rows = await readOnly.query('SELECT COUNT(*) FROM users', 10)
  assert.equal(rows.rows[0][0], 1)
  await assert.rejects(() => readOnly.exec("DELETE FROM users"), /readonly|read-only|attempt to write/i)
  await assert.rejects(() => readOnly.exec('PRAGMA user_version(4242)'), /readonly|read-only|attempt to write/i)
  await readOnly.close()
})

test('#3 sql_query bloqueia payload de múltiplas instruções já na camada léxica', async () => {
  const cfg = resolveConfig({
    connections: [{ name: 'ro', engine: 'sqlite', file }],
    readOnly: true,
  })
  const { tools, adapters } = buildSqlTools(cfg)
  const query = tools.find((tool) => tool.name === 'sql_query')
  const exec = tools.find((tool) => tool.name === 'sql_exec')
  const ok = await query.execute({ sql: 'SELECT name FROM users' }, {})
  assert.equal(ok.rowCount, 1)
  await assert.rejects(() => query.execute({ sql: BACKSLASH_PAYLOAD }, {}), /permite apenas uma instrução por vez/)
  await assert.rejects(() => query.execute({ sql: 'PRAGMA writable_schema(1)' }, {}), /PRAGMA/)
  await assert.rejects(() => exec.execute({ sql: 'DELETE FROM users' }, {}), /readOnly=true/)
  for (const adapter of adapters.values()) await adapter.close()
})

test('#3 o SQL rejeitado não abre (nem cria) o arquivo do banco', async () => {
  const target = join(dir, 'never-created.db')
  const cfg = resolveConfig({ connections: [{ name: 'fresh', engine: 'sqlite', file: target }] })
  const { tools } = buildSqlTools(cfg)
  const query = tools.find((tool) => tool.name === 'sql_query')
  await assert.rejects(() => query.execute({ sql: BACKSLASH_PAYLOAD }, {}), /permite apenas uma instrução por vez/)
  assert.equal(existsSync(target), false, 'a validação léxica deve acontecer antes de abrir a conexão')
})

test('#3 o resumo de aprovação lista cada instrução e o DROP após 200 caracteres não fica escondido', async () => {
  const sql = "UPDATE t SET v='" + 'A'.repeat(190) + "' -- \n; DROP TABLE t"
  const summary = summarizeWriteScript(sql)
  assert.match(summary, /Total de 2 instruções/)
  assert.match(summary, /DROP TABLE t/)
  assert.match(summary, /Tipos de instrução: UPDATE×1, DROP×1/)

  const { ctx, listeners } = makeFakeCtx()
  ctx.get = name => name === 'approval' ? { config: { policy: 'ask' } } : undefined
  apply(ctx, { writeApproval: true })
  const reason = await listeners['tools/pre-execute'][0]({ name: 'sql_exec', arguments: { sql } }, async () => ({ kind: 'allow' }))
  assert.equal(reason.kind, 'ask')
  assert.ok(reason.reason.includes('DROP TABLE t'), reason.reason)
})

test('Regressão léxica: comentário não pode colar palavras-chave vizinhas para burlar a checagem somente leitura', () => {
  assert.throws(() => assertReadQuery('WITH a AS (SELECT 1) DELETE/*x*/FROM items'), /DELETE/)
  assert.throws(() => assertReadQuery("SELECT * FROM t INTO/*x*/OUTFILE '/tmp/x'"), /INTO/)
  assert.throws(() => assertReadQuery('SELECT * FROM t FOR/*x*/UPDATE'), /FOR UPDATE/)
})

test('Regressão léxica: comentários condicionais do MySQL e payloads de escape com barra invertida entre aspas duplas são rejeitados', () => {
  assert.throws(() => assertReadQuery("SELECT 1 /*!50000 INTO OUTFILE '/tmp/x' */", 'mysql'), /INTO/)
  assert.throws(() => assertReadQuery("SELECT 1 /*!50000 INTO OUTFILE '/tmp/x' */"), /INTO/)
  assert.throws(() => assertReadQuery('SELECT 1 /*! FOR UPDATE */', 'mysql'), /FOR UPDATE/)
  assert.throws(() => assertReadQuery(`SELECT "a\\" , " INTO OUTFILE '/tmp/x' -- "`, 'mysql'), /INTO/)
})

test('Regressão léxica: o operador # do PostgreSQL não é mais confundido com comentário de linha engolindo as instruções seguintes', () => {
  assert.throws(() => assertReadQuery('SELECT 5 # 3; DELETE FROM users', 'postgres'), /permite apenas uma instrução por vez/)
  const pgXor = summarizeWriteScript('UPDATE t SET m = m # 1; DROP TABLE users', 'postgres')
  assert.match(pgXor, /DROP TABLE users/)
  assert.match(pgXor, /DROP×1/)
})

test('Regressão léxica: aspas de escape são interpretadas por motor e o resumo de aprovação não perde o DROP seguinte', () => {
  const pgSummary = summarizeWriteScript("E'a\\'b'; DROP TABLE users; SELECT E'c'", 'postgres')
  assert.match(pgSummary, /DROP TABLE users/)
  assert.match(pgSummary, /DROP×1/)

  const mysqlSummary = summarizeWriteScript("'a\\'b'; DROP TABLE users; SELECT 'c'", 'mysql')
  assert.match(mysqlSummary, /DROP TABLE users/)
  assert.match(mysqlSummary, /DROP×1/)
})

test('Regressão léxica: comentário de bloco aninhado do PostgreSQL, colchetes de array e sintaxe somente leitura válida', () => {
  assert.doesNotThrow(() => assertReadQuery('SELECT /* outer /* inner ; DELETE FROM t */ still */ 1', 'postgres'))
  assert.throws(() => assertReadQuery('SELECT ARRAY[(DELETE FROM users)]', 'postgres'), /DELETE/)
  assert.doesNotThrow(() => assertReadQuery('(SELECT 1) UNION (SELECT 2)'))
  assert.doesNotThrow(() => assertReadQuery("SELECT REPLACE(name, 'a', 'b') FROM users"))
  assert.throws(() => assertReadQuery('EXPLAIN REPLACE users SET id = 1'), /REPLACE/)
  assert.doesNotThrow(() => assertReadQuery('EXPLAIN ANALYZE SELECT 1', 'postgres'))
  assert.doesNotThrow(() => assertReadQuery('EXPLAIN (ANALYZE, BUFFERS) SELECT 1', 'postgres'))
  assert.throws(() => assertReadQuery('EXPLAIN ANALYZE DELETE FROM users', 'postgres'), /DELETE/)
  assert.throws(() => assertReadQuery('ANALYZE users', 'postgres'), /aceita apenas instruções somente leitura/)
  assert.throws(
    () => assertReadQuery("WITH x AS (SELECT U&'a\\' UESCAPE '!') DELETE FROM users WHERE a = 'x'", 'postgres'),
    /DELETE/,
  )
  const pgUnicode = summarizeWriteScript("SELECT U&'a\\' UESCAPE '!'; DROP TABLE users; SELECT 'ok'", 'postgres')
  assert.match(pgUnicode, /Total de 3 instruções:/)
  assert.match(pgUnicode, /DROP TABLE users/)
  assert.match(pgUnicode, /DROP×1/)
  assert.doesNotThrow(() => assertReadQuery('DESCRIBE users', 'mysql'))
  assert.doesNotThrow(() => assertReadQuery('DESCRIBE `create`', 'mysql'))
  assert.doesNotThrow(() => assertReadQuery('DESC ANALYZE SELECT 1', 'mysql'))
  assert.throws(() => assertReadQuery('DESCRIBE DELETE FROM users', 'mysql'), /DELETE/)
  assert.throws(() => assertReadQuery('DESC ANALYZE DELETE FROM users', 'mysql'), /DELETE/)
})

test('Auditoria de escrita de alto risco: o cartão de aprovação destaca DROP / TRUNCATE e DELETE/UPDATE sem WHERE, sem falso positivo em escrita segura', async () => {
  const { ctx, listeners } = makeFakeCtx()
  ctx.get = name => name === 'approval' ? { config: { policy: 'ask' } } : undefined
  apply(ctx, { writeApproval: true })

  const riskySql = [
    'WITH dead AS (SELECT id FROM t WHERE x = 1) DELETE FROM users;',
    'UPDATE users SET score = (SELECT max(s) FROM scores WHERE ok = 1);',
    'DELETE FROM audit_logs -- WHERE id = 1',
    '; TRUNCATE TABLE sessions;',
    'DROP DATABASE legacy_db',
  ].join('\n')
  const riskyDecision = await listeners['tools/pre-execute'][0](
    { name: 'sql_exec', arguments: { sql: riskySql } },
    async () => ({ kind: 'allow' }),
  )
  assert.equal(riskyDecision.kind, 'ask')
  assert.match(riskyDecision.reason, /⚠️ Avisos de risco crítico:/)
  assert.match(riskyDecision.reason, /A instrução 1 é um DELETE sem condição WHERE/)
  assert.match(riskyDecision.reason, /A instrução 2 é um UPDATE sem condição WHERE/)
  assert.match(riskyDecision.reason, /A instrução 3 é um DELETE sem condição WHERE/)
  assert.match(riskyDecision.reason, /A instrução 4.*toda a tabela será esvaziada/)
  assert.match(riskyDecision.reason, /A instrução 5.*DROP DATABASE/)

  const safeSql = "INSERT INTO logs VALUES ('DROP TABLE users; DELETE FROM t'); UPDATE users SET active = 1 WHERE id = 1"
  assert.deepEqual(analyzeWriteRisks(safeSql), [])
  const safeDecision = await listeners['tools/pre-execute'][0](
    { name: 'sql_exec', arguments: { sql: safeSql } },
    async () => ({ kind: 'allow' }),
  )
  assert.equal(safeDecision.kind, 'ask')
  assert.doesNotMatch(safeDecision.reason, /⚠️ Avisos de risco crítico:/)
})

test('Validação de elegibilidade a cursor fail-closed: só libera consulta de resultado única e somente leitura', () => {
  assert.equal(isCursorEligibleQuery('SELECT * FROM users'), true)
  assert.equal(isCursorEligibleQuery('WITH c AS (SELECT 1) SELECT * FROM c'), true)
  assert.equal(isCursorEligibleQuery('(SELECT 1) UNION (SELECT 2)'), true)
  assert.equal(isCursorEligibleQuery('VALUES (1)'), true)
  assert.equal(isCursorEligibleQuery('EXPLAIN SELECT 1'), false)
  assert.equal(isCursorEligibleQuery('SHOW TABLES', 'mysql'), false)
  assert.equal(isCursorEligibleQuery('DESCRIBE users', 'mysql'), false)
  assert.equal(isCursorEligibleQuery('PRAGMA table_info(t)', 'sqlite'), false)
  assert.equal(isCursorEligibleQuery('SELECT 1; DELETE FROM users'), false)
  assert.equal(isCursorEligibleQuery("SELECT * FROM users INTO OUTFILE '/tmp/x'", 'mysql'), false)
  assert.equal(isCursorEligibleQuery('SELECT * FROM users FOR UPDATE', 'postgres'), false)
  assert.equal(isCursorEligibleQuery('WITH d AS (DELETE FROM users RETURNING *) SELECT * FROM d', 'postgres'), false)
})

function makeFakeCtx() {
  const listeners = {}
  const ctx = {
    tools: { register: () => () => {} },
    on(event, listener) { (listeners[event] ??= []).push(listener); return () => {} },
  }
  return { ctx, listeners }
}
