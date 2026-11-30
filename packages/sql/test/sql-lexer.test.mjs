import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeWriteRisks,
  assertReadQuery,
  isCursorEligibleQuery,
  splitSqlStatements,
  stripSqlNoise,
  summarizeWriteScript,
} from '../lib/sql-lexer.js'

test('stripSqlNoise, ao remover comentários e literais, nunca concatena tokens vizinhos', () => {
  assert.equal(stripSqlNoise('DELETE/*x*/FROM items'), 'DELETE FROM items')
  assert.equal(stripSqlNoise('SELECT/*a*/1'), 'SELECT 1')
  assert.equal(stripSqlNoise('FOR/*x*/UPDATE'), 'FOR UPDATE')
  assert.match(stripSqlNoise("INTO/*x*/OUTFILE '/tmp/x'"), /\bINTO\s+OUTFILE\b/)
  assert.match(stripSqlNoise('DELETE--x\nFROM items'), /\bDELETE\s+FROM\b/)
  assert.match(stripSqlNoise('DELETE#x\nFROM items', 'mysql'), /\bDELETE\s+FROM\b/)
  assert.equal(stripSqlNoise("SELECT'a'FROM t"), 'SELECT FROM t')
  assert.equal(stripSqlNoise('SELECT"a"FROM t'), 'SELECT FROM t')
  assert.equal(stripSqlNoise('SELECT`a`FROM t'), 'SELECT FROM t')
  assert.equal(stripSqlNoise('SELECT[a]FROM t', 'sqlite'), 'SELECT FROM t')
  assert.equal(stripSqlNoise('SELECT $$a$$FROM t', 'postgres'), 'SELECT  FROM t')
  assert.equal(stripSqlNoise('SELECT 1--eof'), 'SELECT 1 ')
})

test('comentário condicional do MySQL /*!50000 ... */ mantém o corpo executável e é detectado nos modos mysql/padrão', () => {
  for (const engine of ['mysql', undefined]) {
    assert.match(stripSqlNoise("SELECT 1 /*!50000 INTO OUTFILE '/tmp/x' */", engine), /\bINTO\s+OUTFILE\b/)
    assert.throws(() => assertReadQuery("SELECT 1 /*!50000 INTO OUTFILE '/tmp/x' */", engine), /INTO/)
    assert.throws(() => assertReadQuery('SELECT 1 /*! FOR UPDATE */', engine), /FOR UPDATE/)
    assert.throws(() => assertReadQuery('SELECT 1 /*!50000 ; DELETE FROM users */', engine), /permite apenas uma instrução por vez/)
    assert.throws(() => assertReadQuery("SELECT /*!50000 '*/' INTO OUTFILE '/tmp/x' */", engine), /INTO/)
    assert.throws(() => assertReadQuery('/*!50000 DELETE FROM users */', engine), /aceita apenas instruções somente leitura/)
    assert.doesNotThrow(() => assertReadQuery('SELECT 1 /*!50000 + 2 */', engine))
  }
  // PostgreSQL / SQLite tratam /*!50000 ... */ como comentário de bloco comum
  assert.doesNotThrow(() => assertReadQuery("SELECT 1 /*!50000 INTO OUTFILE '/tmp/x' */", 'postgres'))
  assert.doesNotThrow(() => assertReadQuery("SELECT 1 /*!50000 INTO OUTFILE '/tmp/x' */", 'sqlite'))
})

test('PostgreSQL emparelha comentários de bloco aninhados; motores sem aninhamento terminam no primeiro */', () => {
  assert.equal(
    stripSqlNoise('SELECT /* outer /* inner */ still comment */ 1', 'postgres'),
    'SELECT   1',
  )
  assert.doesNotThrow(() =>
    assertReadQuery('SELECT /* outer /* inner ; DELETE FROM t */ still comment */ 1', 'postgres'),
  )
  assert.deepEqual(
    splitSqlStatements('UPDATE t SET a = 1 /* outer /* inner ; */ still ; */; DROP TABLE u', 'postgres'),
    ['UPDATE t SET a = 1 /* outer /* inner ; */ still ; */', 'DROP TABLE u'],
  )
  // SQLite / MySQL não suportam comentário de bloco aninhado: o conteúdo após o primeiro */ vira SQL
  assert.throws(() => assertReadQuery('SELECT /* outer /* inner */ DELETE */ 1', 'sqlite'), /DELETE/)
  assert.throws(() => assertReadQuery('SELECT /* outer /* inner */ DELETE */ 1', 'mysql'), /DELETE/)
  // Comentário aninhado não fechado não entra em loop infinito
  assert.equal(stripSqlNoise('SELECT /* outer /* inner */ unclosed', 'postgres'), 'SELECT  ')
})

test('comentário de linha # só vale no MySQL; PG/SQLite/sem engine mantêm o operador #', () => {
  assert.doesNotThrow(() => assertReadQuery('SELECT 1#comment\n', 'mysql'))
  assert.doesNotThrow(() => assertReadQuery('SELECT 1 # ; DELETE FROM users', 'mysql'))
  assert.equal(stripSqlNoise('SELECT 1#comment\nFROM t', 'mysql'), 'SELECT 1\nFROM t')

  for (const engine of ['postgres', 'sqlite', undefined]) {
    assert.throws(
      () => assertReadQuery('SELECT 5 # 3; DELETE FROM users', engine),
      /permite apenas uma instrução por vez/,
      'engine=' + engine,
    )
  }
  assert.doesNotThrow(() => assertReadQuery('SELECT 5 # 3', 'postgres'))
  assert.doesNotThrow(() => assertReadQuery("SELECT data #>> '{a,b}' FROM t", 'postgres'))
})

test('no MySQL o comentário -- exige espaço/caractere de controle ou EOF depois, para --1 não engolir as instruções seguintes', () => {
  assert.doesNotThrow(() => assertReadQuery('SELECT 1 -- delete\n', 'mysql'))
  assert.doesNotThrow(() => assertReadQuery('SELECT 1--1', 'mysql'))
  assert.throws(() => assertReadQuery('SELECT 1--1; DELETE FROM users', 'mysql'), /permite apenas uma instrução por vez/)
})

test('strings entre aspas simples: as regras de escape com barra invertida variam por motor', () => {
  assert.doesNotThrow(() => assertReadQuery("SELECT 'it''s; DELETE FROM users'", 'sqlite'))
  assert.doesNotThrow(() => assertReadQuery("SELECT 'it''s; DELETE FROM users'", 'postgres'))
  assert.doesNotThrow(() => assertReadQuery("SELECT 'it''s; DELETE FROM users'", 'mysql'))

  // No PostgreSQL só E'...' / e'...' isolados reconhecem escape com barra invertida; U&'...' só aceita escape '', nunca \' como aspas escapadas
  assert.doesNotThrow(() => assertReadQuery("SELECT E'it\\'s; DELETE FROM users'", 'postgres'))
  assert.doesNotThrow(() => assertReadQuery("SELECT e'it\\'s; DELETE FROM users'", 'postgres'))
  assert.doesNotThrow(() => assertReadQuery("SELECT U&'it''s; DELETE FROM users'", 'postgres'))
  assert.throws(
    () => assertReadQuery("WITH x AS (SELECT U&'a\\' UESCAPE '!') DELETE FROM users WHERE a = 'x'", 'postgres'),
    /DELETE/,
  )
  assert.throws(
    () => assertReadQuery("WITH x AS (SELECT u&'a\\' UESCAPE '!') DELETE FROM users WHERE a = 'x'", 'postgres'),
    /DELETE/,
  )
  assert.throws(() => assertReadQuery("SELECT U&'it\\'s; DELETE FROM users'", 'postgres'), /permite apenas uma instrução por vez/)
  assert.throws(() => assertReadQuery("SELECT E'a\\\\'; DELETE FROM users; --'", 'postgres'), /permite apenas uma instrução por vez/)
  assert.throws(() => assertReadQuery("SELECT TABLEE'\\'; DELETE FROM users; --'", 'postgres'), /permite apenas uma instrução por vez/)
})

test('aspas duplas aceitam escape ""; MySQL valida ANSI_QUOTES e também o modo de escape padrão', () => {
  for (const engine of ['sqlite', 'postgres', 'mysql', undefined]) {
    assert.doesNotThrow(() => assertReadQuery('SELECT "a""b; DELETE FROM t" FROM u', engine), 'engine=' + engine)
  }

  // Payloads de ataque bloqueados em cada um dos dois modos do MySQL
  assert.throws(
    () => assertReadQuery(`SELECT 1 AS "x\\"; UPDATE users SET secret = 'pwned'; --"`, 'mysql'),
    /permite apenas uma instrução por vez/,
  )
  assert.throws(
    () => assertReadQuery(`SELECT "a\\" , " INTO OUTFILE '/tmp/x' -- "`, 'mysql'),
    /INTO/,
  )
  assert.throws(
    () => assertReadQuery(`SELECT "a\\"b" ; DELETE FROM users`, 'mysql'),
    /permite apenas uma instrução por vez/,
  )
  // String MySQL entre aspas duplas válida continua liberada
  assert.doesNotThrow(() => assertReadQuery('SELECT "hello\\"world"', 'mysql'))
  assert.doesNotThrow(() => assertReadQuery('SELECT "a\\\\"', 'mysql'))
})

test('crase aceita escape com crase dupla e nunca reconhece escape com barra invertida', () => {
  for (const engine of ['sqlite', 'mysql', 'postgres', undefined]) {
    assert.doesNotThrow(() => assertReadQuery('SELECT `a``b; DELETE FROM t` FROM u', engine), 'engine=' + engine)
    assert.throws(
      () => assertReadQuery('SELECT `x\\`; DELETE FROM users; --`', engine),
      /permite apenas uma instrução por vez/,
      'engine=' + engine,
    )
  }
})

test('colchetes [...] contam como identificador entre aspas apenas no SQLite e sem engine', () => {
  assert.doesNotThrow(() => assertReadQuery('SELECT [col; DELETE FROM u] FROM t', 'sqlite'))
  assert.doesNotThrow(() => assertReadQuery('SELECT [col; DELETE FROM u] FROM t'))

  // PostgreSQL / MySQL tratam [ ] como token comum e não engolem palavras de escrita dentro deles
  assert.equal(stripSqlNoise('SELECT ARRAY[1, 2]', 'postgres'), 'SELECT ARRAY[1, 2]')
  assert.throws(() => assertReadQuery('SELECT ARRAY[(DELETE FROM users)]', 'postgres'), /DELETE/)
  assert.throws(() => assertReadQuery('SELECT [1; DELETE FROM users]', 'postgres'), /permite apenas uma instrução por vez/)
  assert.throws(() => assertReadQuery('SELECT [1; DELETE FROM users]', 'mysql'), /permite apenas uma instrução por vez/)
})

test('dollar-quote só vale no PostgreSQL e sem engine, sem afetar $ dentro de identificadores', () => {
  assert.doesNotThrow(() => assertReadQuery('SELECT $$a; DELETE FROM u$$', 'postgres'))
  assert.doesNotThrow(() => assertReadQuery('SELECT $tag$a; DELETE FROM u$tag$', 'postgres'))
  assert.doesNotThrow(() => assertReadQuery('SELECT $tag$a; DELETE FROM u$tag$'))

  // Um $a$ dentro de identificador não pode abrir dollar-quote e engolir as instruções seguintes
  assert.throws(
    () => assertReadQuery('SELECT x$a$ FROM t; DELETE FROM users; -- $a$', 'postgres'),
    /permite apenas uma instrução por vez/,
  )
  // SQLite / MySQL não reconhecem dollar-quote
  assert.throws(() => assertReadQuery('SELECT $$; DELETE FROM users; -- $$', 'sqlite'), /permite apenas uma instrução por vez/)
  assert.throws(() => assertReadQuery('SELECT $$; DELETE FROM users; -- $$', 'mysql'), /permite apenas uma instrução por vez/)
})

test('splitSqlStatements divide com precisão por ponto e vírgula de topo e ignora segmentos vazios e só com comentários', () => {
  assert.deepEqual(splitSqlStatements(''), [])
  assert.deepEqual(splitSqlStatements('   ; ; -- only comment\n /* block */ '), [])

  const mixed = [
    "SELECT 'a; b'",
    'SELECT "c; d"',
    'SELECT `e; f`',
    'SELECT $t$g; h$t$',
    'SELECT 1 -- a; b\nFROM t',
    'SELECT /* c; d */ 2',
  ].join('; ') + '; -- trailing comment'
  assert.deepEqual(splitSqlStatements(mixed, 'postgres'), [
    "SELECT 'a; b'",
    'SELECT "c; d"',
    'SELECT `e; f`',
    'SELECT $t$g; h$t$',
    'SELECT 1 -- a; b\nFROM t',
    'SELECT /* c; d */ 2',
  ])

  assert.deepEqual(
    splitSqlStatements('SELECT 1; /* mid */ ; SELECT 2;', 'sqlite'),
    ['SELECT 1', 'SELECT 2'],
  )
  assert.deepEqual(
    splitSqlStatements('SELECT "a\\"b;c"; DROP TABLE users; SELECT "d""e;f"', 'mysql'),
    ['SELECT "a\\"b;c"', 'DROP TABLE users', 'SELECT "d""e;f"'],
  )
  assert.deepEqual(
    splitSqlStatements("E'a\\'b'; DROP TABLE users; SELECT E'c'", 'postgres'),
    ["E'a\\'b'", 'DROP TABLE users', "SELECT E'c'"],
  )
  assert.deepEqual(
    splitSqlStatements("'a\\'b'; DROP TABLE users; SELECT 'c'", 'mysql'),
    ["'a\\'b'", 'DROP TABLE users', "SELECT 'c'"],
  )
  assert.deepEqual(
    splitSqlStatements('UPDATE t SET m = m # 1; DROP TABLE users', 'postgres'),
    ['UPDATE t SET m = m # 1', 'DROP TABLE users'],
  )
})

test('assertReadQuery libera consulta somente leitura entre parênteses, a função REPLACE() e EXPLAIN ANALYZE', () => {
  assert.equal(assertReadQuery('(SELECT 1) UNION (SELECT 2)'), '(SELECT 1) UNION (SELECT 2)')
  assert.equal(assertReadQuery('((SELECT 1))'), '((SELECT 1))')
  assert.equal(
    assertReadQuery('(WITH a AS (SELECT 1) SELECT * FROM a)'),
    '(WITH a AS (SELECT 1) SELECT * FROM a)',
  )

  assert.equal(
    assertReadQuery("SELECT REPLACE(name, 'a', 'b') FROM users"),
    "SELECT REPLACE(name, 'a', 'b') FROM users",
  )
  assert.equal(
    assertReadQuery("SELECT replace (name, 'a', 'b') FROM users"),
    "SELECT replace (name, 'a', 'b') FROM users",
  )
  assert.equal(
    assertReadQuery("SELECT REPLACE/*c*/(name, 'a', 'b') FROM users"),
    "SELECT REPLACE/*c*/(name, 'a', 'b') FROM users",
  )

  assert.equal(assertReadQuery('EXPLAIN ANALYZE SELECT 1', 'postgres'), 'EXPLAIN ANALYZE SELECT 1')
  assert.equal(
    assertReadQuery('EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM users', 'postgres'),
    'EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM users',
  )
  assert.equal(
    assertReadQuery('EXPLAIN (ANALYZE true, FORMAT JSON) SELECT * FROM users', 'postgres'),
    'EXPLAIN (ANALYZE true, FORMAT JSON) SELECT * FROM users',
  )
  assert.equal(
    assertReadQuery('EXPLAIN (ANALYZE) WITH cte AS (SELECT 1) SELECT * FROM cte', 'postgres'),
    'EXPLAIN (ANALYZE) WITH cte AS (SELECT 1) SELECT * FROM cte',
  )
  assert.equal(assertReadQuery('EXPLAIN ANALYZE SELECT 1', 'mysql'), 'EXPLAIN ANALYZE SELECT 1')
  assert.equal(assertReadQuery('DESCRIBE users', 'mysql'), 'DESCRIBE users')
  assert.equal(assertReadQuery('DESC users', 'mysql'), 'DESC users')
  assert.equal(assertReadQuery('DESCRIBE `create`', 'mysql'), 'DESCRIBE `create`')
  assert.equal(assertReadQuery('DESCRIBE SELECT 1', 'mysql'), 'DESCRIBE SELECT 1')
  assert.equal(assertReadQuery('DESC ANALYZE SELECT 1', 'mysql'), 'DESC ANALYZE SELECT 1')
  assert.equal(assertReadQuery('DESCRIBE ANALYZE SELECT 1', 'mysql'), 'DESCRIBE ANALYZE SELECT 1')
})

test('assertReadQuery ainda bloqueia bypass por concatenação de comentário, REPLACE DML e EXPLAIN ANALYZE perigoso', () => {
  assert.throws(() => assertReadQuery('WITH a AS (SELECT 1) DELETE/*x*/FROM items'), /DELETE/)
  assert.throws(() => assertReadQuery("SELECT * FROM t INTO/*x*/OUTFILE '/tmp/x'"), /INTO/)
  assert.throws(() => assertReadQuery('SELECT * FROM t FOR/*x*/UPDATE'), /FOR UPDATE/)
  assert.throws(() => assertReadQuery('(DELETE FROM users)'), /aceita apenas instruções somente leitura/)
  assert.throws(() => assertReadQuery('(SELECT 1); DELETE FROM users'), /permite apenas uma instrução por vez/)
  assert.throws(() => assertReadQuery('(WITH d AS (DELETE FROM t RETURNING *) SELECT * FROM d)'), /DELETE/)

  assert.throws(() => assertReadQuery("REPLACE INTO users (id) VALUES (1)"), /aceita apenas instruções somente leitura/)
  assert.throws(() => assertReadQuery('REPLACE users SET id = 1'), /aceita apenas instruções somente leitura/)
  assert.throws(() => assertReadQuery('EXPLAIN REPLACE INTO users VALUES (1)'), /INTO|REPLACE/)
  assert.throws(() => assertReadQuery('EXPLAIN REPLACE users SET id = 1'), /REPLACE/)
  assert.throws(() => assertReadQuery('WITH a AS (SELECT 1) REPLACE users SET id = 1'), /REPLACE/)

  assert.throws(() => assertReadQuery('ANALYZE users', 'postgres'), /aceita apenas instruções somente leitura/)
  assert.throws(() => assertReadQuery('SELECT ANALYZE FROM t', 'postgres'), /ANALYZE/)
  assert.throws(() => assertReadQuery('EXPLAIN ANALYZE DELETE FROM users', 'postgres'), /DELETE/)
  assert.throws(() => assertReadQuery('EXPLAIN (ANALYZE, BUFFERS) UPDATE users SET x = 1', 'postgres'), /UPDATE/)
  assert.throws(
    () => assertReadQuery('EXPLAIN (ANALYZE) WITH d AS (DELETE FROM users RETURNING *) SELECT * FROM d', 'postgres'),
    /DELETE/,
  )
  assert.throws(() => assertReadQuery('EXPLAIN ANALYZE SELECT * FROM users FOR UPDATE', 'postgres'), /FOR UPDATE/)
  assert.throws(() => assertReadQuery("EXPLAIN ANALYZE SELECT * FROM users INTO OUTFILE '/tmp/x'", 'mysql'), /INTO/)
  assert.throws(() => assertReadQuery('DESCRIBE DELETE FROM users', 'mysql'), /DELETE/)
  assert.throws(() => assertReadQuery('DESC DELETE FROM users', 'mysql'), /DELETE/)
  assert.throws(() => assertReadQuery('DESC ANALYZE DELETE FROM users', 'mysql'), /DELETE/)
  assert.throws(() => assertReadQuery('DESCRIBE ANALYZE UPDATE users SET x = 1', 'mysql'), /UPDATE/)
  assert.throws(() => assertReadQuery("DESCRIBE SELECT * FROM users INTO OUTFILE '/tmp/x'", 'mysql'), /INTO/)
  assert.throws(() => assertReadQuery('DESC ANALYZE SELECT * FROM users FOR UPDATE', 'mysql'), /FOR UPDATE/)
  assert.throws(() => assertReadQuery('DESCRIBE ANALYZE', 'mysql'), /ANALYZE/)
  assert.throws(() => assertReadQuery('EXPLAIN (ANALYZE)', 'postgres'), /ANALYZE/)
})

test('summarizeWriteScript divide múltiplas instruções por motor com precisão e preserva o formato acordado do resumo', () => {
  const pgEscape = summarizeWriteScript("E'a\\'b'; DROP TABLE users; SELECT E'c'", 'postgres')
  assert.match(pgEscape, /Total de 3 instruções:/)
  assert.match(pgEscape, /DROP TABLE users/)
  assert.match(pgEscape, /DROP×1/)

  const pgUnicode = summarizeWriteScript("SELECT U&'a\\' UESCAPE '!'; DROP TABLE users; SELECT 'ok'", 'postgres')
  assert.match(pgUnicode, /Total de 3 instruções:/)
  assert.match(pgUnicode, /DROP TABLE users/)
  assert.match(pgUnicode, /DROP×1/)

  const mysqlEscape = summarizeWriteScript("'a\\'b'; DROP TABLE users; SELECT 'c'", 'mysql')
  assert.match(mysqlEscape, /Total de 3 instruções:/)
  assert.match(mysqlEscape, /DROP TABLE users/)
  assert.match(mysqlEscape, /DROP×1/)

  const pgXor = summarizeWriteScript('UPDATE t SET m = m # 1; DROP TABLE users', 'postgres')
  assert.match(pgXor, /Total de 2 instruções:/)
  assert.match(pgXor, /UPDATE t SET m = m # 1/)
  assert.match(pgXor, /DROP TABLE users/)
  assert.match(pgXor, /Tipos de instrução: UPDATE×1, DROP×1/)
  assert.match(pgXor, /SQL completo: UPDATE t SET m = m # 1; DROP TABLE users/)

  const longSql = "UPDATE t SET v = '" + 'x'.repeat(850) + "'; DROP TABLE users"
  const longSummary = summarizeWriteScript(longSql, 'sqlite')
  assert.match(longSummary, /Total de 2 instruções:/)
  assert.match(longSummary, /DROP TABLE users/)
  assert.match(longSummary, /O SQL completo tem \d+ caracteres; consulte os parâmetros desta chamada de ferramenta\./)

  const emptySummary = summarizeWriteScript('  -- only comment ')
  assert.match(emptySummary, /Total de 1 instruções:/)
  assert.match(emptySummary, /1\. \(nenhuma instrução\)/)
  assert.doesNotMatch(emptySummary, /⚠️ Avisos de risco crítico:/)
})

test('analyzeWriteRisks identifica com precisão DROP / TRUNCATE e DELETE / UPDATE sem WHERE', () => {
  const dropTable = analyzeWriteRisks('DROP TABLE IF EXISTS users')
  assert.equal(dropTable.length, 1)
  assert.equal(dropTable[0].statementIndex, 1)
  assert.equal(dropTable[0].kind, 'drop')
  assert.match(dropTable[0].message, /DROP TABLE/)

  const dropTempTable = analyzeWriteRisks('DROP TEMPORARY TABLE tmp_users', 'mysql')
  assert.equal(dropTempTable.length, 1)
  assert.equal(dropTempTable[0].kind, 'drop')
  assert.match(dropTempTable[0].message, /DROP TABLE/)

  const dropDb = analyzeWriteRisks('DROP DATABASE prod_db')
  assert.equal(dropDb.length, 1)
  assert.equal(dropDb[0].kind, 'drop')
  assert.match(dropDb[0].message, /DROP DATABASE/)

  const dropSchema = analyzeWriteRisks('DROP SCHEMA public CASCADE', 'postgres')
  assert.equal(dropSchema.length, 1)
  assert.equal(dropSchema[0].kind, 'drop')
  assert.match(dropSchema[0].message, /DROP SCHEMA/)

  const dropView = analyzeWriteRisks('DROP VIEW v_users')
  assert.equal(dropView.length, 1)
  assert.equal(dropView[0].kind, 'drop')
  assert.match(dropView[0].message, /DROP/)

  const truncateTable = analyzeWriteRisks('TRUNCATE TABLE audit_logs')
  assert.equal(truncateTable.length, 1)
  assert.equal(truncateTable[0].kind, 'truncate')
  assert.match(truncateTable[0].message, /toda a tabela será esvaziada/)

  const truncateBare = analyzeWriteRisks('TRUNCATE audit_logs', 'postgres')
  assert.equal(truncateBare.length, 1)
  assert.equal(truncateBare[0].kind, 'truncate')

  const bareDelete = analyzeWriteRisks('DELETE FROM users')
  assert.equal(bareDelete.length, 1)
  assert.equal(bareDelete[0].kind, 'delete_without_where')
  assert.deepEqual(analyzeWriteRisks('DELETE FROM users WHERE id = 1'), [])
  assert.deepEqual(analyzeWriteRisks('DELETE FROM users WHERE id IN (SELECT id FROM banned)'), [])
  assert.deepEqual(analyzeWriteRisks('DELETE FROM schema."users" WHERE id = 1', 'postgres'), [])

  const bareUpdate = analyzeWriteRisks('UPDATE users SET active = 0')
  assert.equal(bareUpdate.length, 1)
  assert.equal(bareUpdate[0].kind, 'update_without_where')
  assert.deepEqual(analyzeWriteRisks('UPDATE users SET active = 0 WHERE id = 1'), [])
})

test('analyzeWriteRisks dobra blocos de parênteses de CTE e subconsulta, resistindo a falsificação por comentário e literal', () => {
  // O CTE tem WHERE, mas o DELETE externo não -> deve alertar
  const cteDelete = analyzeWriteRisks('WITH dead AS (SELECT id FROM t WHERE x = 1) DELETE FROM users')
  assert.equal(cteDelete.length, 1)
  assert.equal(cteDelete[0].kind, 'delete_without_where')

  // Tanto o CTE quanto o DELETE externo têm WHERE de topo -> seguro
  assert.deepEqual(
    analyzeWriteRisks('WITH dead AS (SELECT id FROM t WHERE x = 1) DELETE FROM users WHERE id IN (SELECT id FROM dead)'),
    [],
  )

  // Múltiplos CTE + MATERIALIZED + UPDATE sem WHERE externo -> deve alertar
  const multiCteUpdate = analyzeWriteRisks(
    'WITH a AS (SELECT 1 WHERE 1=1), b(x) AS NOT MATERIALIZED (SELECT 2 WHERE 2=2) UPDATE users SET flag = 1',
    'postgres',
  )
  assert.equal(multiCteUpdate.length, 1)
  assert.equal(multiCteUpdate[0].kind, 'update_without_where')

  // A subconsulta do SET tem WHERE, mas o UPDATE externo não -> deve alertar
  const subqUpdate = analyzeWriteRisks('UPDATE users SET score = (SELECT max(s) FROM scores WHERE ok = 1)')
  assert.equal(subqUpdate.length, 1)
  assert.equal(subqUpdate[0].kind, 'update_without_where')

  // A subconsulta do SET tem WHERE e o UPDATE externo também tem WHERE de topo -> seguro
  assert.deepEqual(
    analyzeWriteRisks('UPDATE users SET score = (SELECT max(s) FROM scores WHERE ok = 1) WHERE active = 1'),
    [],
  )

  // WHERE dentro de comentário ou string não pode passar batido
  assert.equal(analyzeWriteRisks('DELETE FROM users -- WHERE id = 1')[0]?.kind, 'delete_without_where')
  assert.equal(analyzeWriteRisks('DELETE FROM users /* WHERE id = 1 */')[0]?.kind, 'delete_without_where')
  assert.equal(analyzeWriteRisks('DELETE FROM users # WHERE id = 1', 'mysql')[0]?.kind, 'delete_without_where')
  assert.equal(analyzeWriteRisks("UPDATE users SET note = 'WHERE id = 1'")[0]?.kind, 'update_without_where')
  assert.equal(analyzeWriteRisks('UPDATE users SET a = b.where')[0]?.kind, 'update_without_where')

  // SQL perigoso dentro de literal de string não pode gerar falso positivo
  assert.deepEqual(analyzeWriteRisks("INSERT INTO logs VALUES ('DROP TABLE users; DELETE FROM t')"), [])
  assert.deepEqual(analyzeWriteRisks('WITH cte AS (SELECT 1) SELECT * FROM users FOR UPDATE'), [])
  assert.deepEqual(
    analyzeWriteRisks('WITH cte AS (SELECT 1) INSERT INTO t (id) SELECT id FROM cte ON CONFLICT (id) DO UPDATE SET v = 1', 'postgres'),
    [],
  )

  // DROP dentro de comentário condicional do MySQL é detectado pela lexa do motor
  assert.equal(analyzeWriteRisks('/*!50000 DROP TABLE users */', 'mysql')[0]?.kind, 'drop')
  assert.deepEqual(analyzeWriteRisks('/*!50000 DROP TABLE users */', 'postgres'), [])

  // Múltiplas instruções mantêm o índice efetivo de instrução começando em 1
  const multi = analyzeWriteRisks('BEGIN; UPDATE users SET a = 1; INSERT INTO log VALUES (1); DROP TABLE users; COMMIT')
  assert.deepEqual(
    multi.map((w) => ({ statementIndex: w.statementIndex, kind: w.kind })),
    [
      { statementIndex: 2, kind: 'update_without_where' },
      { statementIndex: 4, kind: 'drop' },
    ],
  )
})

test('summarizeWriteScript coloca o aviso de alto risco à frente quando há instrução perigosa, não o emite em script seguro e dobra acima de 20', () => {
  const risky = summarizeWriteScript('UPDATE users SET active = 0; DROP TABLE users')
  const warnPos = risky.indexOf('⚠️ Avisos de risco crítico:')
  const countPos = risky.indexOf('Total de 2 instruções:')
  assert.ok(warnPos >= 0, risky)
  assert.ok(countPos > warnPos, risky)
  assert.match(risky, /A instrução 1 é um UPDATE sem condição WHERE/)
  assert.match(risky, /A instrução 2 contém uma operação DROP TABLE irreversível/)

  const safe = summarizeWriteScript("INSERT INTO logs (msg) VALUES ('DROP TABLE x'); UPDATE users SET active = 1 WHERE id = 1")
  assert.doesNotMatch(safe, /⚠️ Avisos de risco crítico:/)
  assert.match(safe, /^Total de 2 instruções:/)

  const massive = Array.from({ length: 25 }, (_, i) => `DROP TABLE t_${i + 1}`).join('; ')
  const massiveSummary = summarizeWriteScript(massive)
  assert.match(massiveSummary, /⚠️ Avisos de risco crítico:/)
  assert.match(massiveSummary, /A instrução 20 contém uma operação DROP TABLE irreversível/)
  assert.doesNotMatch(massiveSummary, /A instrução 21 contém uma operação DROP TABLE irreversível/)
  assert.match(massiveSummary, /…e mais 5 avisos de risco crítico/)
})

test('isCursorEligibleQuery libera apenas consulta de resultado única e somente leitura, com fail-closed estrito', () => {
  // Consulta de resultado permitida com paginação por cursor
  assert.equal(isCursorEligibleQuery('SELECT 1'), true)
  assert.equal(isCursorEligibleQuery('  SELECT * FROM users;  '), true)
  assert.equal(isCursorEligibleQuery('/* lead */ SELECT id FROM users'), true)
  assert.equal(isCursorEligibleQuery('WITH cte AS (SELECT 1) SELECT * FROM cte'), true)
  assert.equal(isCursorEligibleQuery('(SELECT 1) UNION (SELECT 2)'), true)
  assert.equal(isCursorEligibleQuery('((SELECT 1))'), true)
  assert.equal(isCursorEligibleQuery('(WITH a AS (SELECT 1) SELECT * FROM a)'), true)
  assert.equal(isCursorEligibleQuery('VALUES (1), (2)'), true)
  assert.equal(isCursorEligibleQuery('(VALUES (1))'), true)
  assert.equal(isCursorEligibleQuery('TABLE users', 'postgres'), true)
  assert.equal(isCursorEligibleQuery("SELECT REPLACE(name, 'a', 'b') FROM users"), true)
  assert.equal(isCursorEligibleQuery("SELECT 'DELETE FROM users'"), true)

  // Comando somente leitura que não é de resultado, entrada vazia e múltiplas instruções retornam false
  assert.equal(isCursorEligibleQuery('EXPLAIN SELECT 1'), false)
  assert.equal(isCursorEligibleQuery('EXPLAIN (ANALYZE) SELECT 1', 'postgres'), false)
  assert.equal(isCursorEligibleQuery('SHOW TABLES', 'mysql'), false)
  assert.equal(isCursorEligibleQuery('DESCRIBE users', 'mysql'), false)
  assert.equal(isCursorEligibleQuery('DESC users', 'mysql'), false)
  assert.equal(isCursorEligibleQuery('PRAGMA table_info(t)', 'sqlite'), false)
  assert.equal(isCursorEligibleQuery(''), false)
  assert.equal(isCursorEligibleQuery('   -- comment only '), false)
  assert.equal(isCursorEligibleQuery('SELECT 1; SELECT 2'), false)
  assert.equal(isCursorEligibleQuery('; SELECT 1'), false)

  // Escrita, INTO, lock de linha e payloads de fuga por dialeto retornam false com fail-closed
  assert.equal(isCursorEligibleQuery('WITH d AS (DELETE FROM t RETURNING *) SELECT * FROM d', 'postgres'), false)
  assert.equal(isCursorEligibleQuery('SELECT * INTO backup_t FROM users'), false)
  assert.equal(isCursorEligibleQuery("SELECT * FROM users INTO OUTFILE '/tmp/x'", 'mysql'), false)
  assert.equal(isCursorEligibleQuery('SELECT * FROM users FOR UPDATE', 'postgres'), false)
  assert.equal(isCursorEligibleQuery('SELECT * FROM users FOR SHARE', 'postgres'), false)
  assert.equal(isCursorEligibleQuery('SELECT * FROM users LOCK IN SHARE MODE', 'mysql'), false)
  assert.equal(isCursorEligibleQuery('DELETE FROM users'), false)
  assert.equal(isCursorEligibleQuery('UPDATE users SET a = 1'), false)
  assert.equal(isCursorEligibleQuery("SELECT 1 /*!50000 INTO OUTFILE '/tmp/x' */", 'mysql'), false)
  assert.equal(isCursorEligibleQuery(`SELECT 1 AS "x\\"; DELETE FROM users; --"`, 'mysql'), false)
  assert.equal(isCursorEligibleQuery(`SELECT "a\\" , " INTO OUTFILE '/tmp/x' -- "`, 'mysql'), false)
})
