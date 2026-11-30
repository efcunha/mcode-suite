import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAdapter } from '../lib/index.js'

const dir = mkdtempSync(join(tmpdir(), 'mcode-sql-int-'))
const file = join(dir, 'test.db')
const adapter = createAdapter({ name: 't', engine: 'sqlite', file })

after(async () => {
  try { await adapter.close() } catch {}
  rmSync(dir, { recursive: true, force: true })
})

test('SQLite: criação de tabela/insert/consulta/descrição/lista', async () => {
  await adapter.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, score REAL)')
  await adapter.exec("INSERT INTO users (name, score) VALUES ('Chico', 99.5)")
  await adapter.exec("INSERT INTO users (name, score) VALUES ('Ana', 88)")
  const result = await adapter.query('SELECT id, name, score FROM users ORDER BY id')
  assert.deepEqual(result.columns, ['id', 'name', 'score'])
  assert.equal(result.rows.length, 2)
  assert.deepEqual(result.rows[0], [1, 'Chico', 99.5])
  const tables = await adapter.listTables()
  assert.ok(tables.includes('users'))
  const columns = await adapter.describeTable('users')
  assert.equal(columns.length, 3)
  assert.equal(columns[0].primaryKey, true)
  assert.equal(columns[1].notNull, true)
})

test('SQLite: exec devolve changes e um DDL de instrução única não deixa resíduo da contagem de mudanças do DML anterior', async () => {
  const changes = await adapter.exec("UPDATE users SET score = 100 WHERE name = 'Chico'")
  assert.equal(changes, 1)
  // DDL de instrução única logo após um DML deve retornar 0, e não o resíduo de sqlite3_changes() do DML anterior
  assert.equal(await adapter.exec('ALTER TABLE users ADD COLUMN tag TEXT'), 0)
  assert.equal(await adapter.exec('CREATE TABLE ddl_tmp (id INTEGER PRIMARY KEY, val TEXT)'), 0)
  assert.equal(await adapter.exec("INSERT INTO ddl_tmp (val) VALUES ('x'), ('y'), ('z')"), 3)
  assert.equal(await adapter.exec('DELETE FROM ddl_tmp'), 3)
  assert.equal(await adapter.exec('CREATE TABLE ddl_after_delete (id INTEGER)'), 0)
  assert.equal(await adapter.exec('DROP TABLE ddl_after_delete'), 0)
  assert.equal(await adapter.exec('DROP TABLE ddl_tmp'), 0)
  const multi = await adapter.exec('CREATE TABLE a (x INTEGER); CREATE TABLE b (y INTEGER)')
  assert.equal(multi, 0)
})

test('SQLite: exec retorna a contagem exata de linhas alteradas em string com ponto e vírgula e DML de múltiplas instruções; em falha, rollback automático', async () => {
  await adapter.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT NOT NULL)')
  // Ponto e vírgula dentro do literal de string: continua como instrução única e retorna 1 com precisão
  const singleWithSemi = await adapter.exec("INSERT INTO notes (body) VALUES ('a; b')")
  assert.equal(singleWithSemi, 1)

  // DML com múltiplas instruções: retorna a soma exata de 1 + 2 = 3 linhas alteradas
  const multiDml = await adapter.exec("INSERT INTO notes (body) VALUES ('c'); INSERT INTO notes (body) VALUES ('d'), ('e')")
  assert.equal(multiDml, 3)

  // Se a 2ª instrução falha, a transação envolvida automaticamente reverte o 1º insert
  await assert.rejects(() => adapter.exec("INSERT INTO notes (body) VALUES ('should-rollback'); INSERT INTO nonexistent VALUES (1)"))
  const count = await adapter.query('SELECT COUNT(*) FROM notes')
  assert.equal(count.rows[0][0], 4)

  // Script que já traz BEGIN / COMMIT ou PRAGMA executa normal, sem erro de transação aninhada
  const manualTx = await adapter.exec("BEGIN; INSERT INTO notes (body) VALUES ('manual'); COMMIT;")
  assert.equal(manualTx, 1)

  // Comentário puro ou instrução vazia retorna 0
  assert.equal(await adapter.exec('  -- comment only\n ; '), 0)
})

test('SQLite: script com transação explícita reverte a transação aberta por ele mesmo ao falhar', async () => {
  const mem = createAdapter({ name: 'explicit-tx-failure', engine: 'sqlite', file: ':memory:' })
  try {
    await mem.exec('CREATE TABLE tx_items (id INTEGER PRIMARY KEY)')
    await assert.rejects(() => mem.exec(
      'BEGIN; INSERT INTO tx_items VALUES (1); INSERT INTO missing_table VALUES (2)',
    ))
    assert.deepEqual(await mem.query('SELECT id FROM tx_items'), { columns: ['id'], rows: [] })
    // A new transaction must succeed after the failed script's transaction rolled back.
    await mem.exec('BEGIN; ROLLBACK')
  } finally {
    await mem.close()
  }
})

test('SQLite: falha em múltiplas instruções não reverte a transação já aberta antes da chamada', async () => {
  const mem = createAdapter({ name: 'existing-tx-failure', engine: 'sqlite', file: ':memory:' })
  try {
    await mem.exec('CREATE TABLE tx_items (id INTEGER PRIMARY KEY)')
    await mem.exec('BEGIN')
    await mem.exec('INSERT INTO tx_items VALUES (1)')
    await assert.rejects(mem.exec('INSERT INTO tx_items VALUES (2); INSERT INTO missing_table VALUES (3)'))
    await assert.rejects(mem.exec('BEGIN'), /transaction/i)
    assert.deepEqual((await mem.query('SELECT id FROM tx_items ORDER BY id')).rows, [[1], [2]])
    await mem.exec('ROLLBACK')
    assert.deepEqual((await mem.query('SELECT id FROM tx_items')).rows, [])
  } finally {
    await mem.close()
  }
})

test('SQLite: query(limit) itera só as N primeiras linhas, sem carregar tudo', async () => {
  const capped = await adapter.query('SELECT id, name FROM users ORDER BY id', 1)
  assert.deepEqual(capped.columns, ['id', 'name'])
  assert.equal(capped.rows.length, 1)
  assert.deepEqual(capped.rows[0], [1, 'Chico'])
})

test('SQLite: inteiros de 64 bits, colunas homônimas, codificação compacta de BLOB e nomes de coluna preservados em resultado vazio', async () => {
  for (const limit of [undefined, 10]) {
    const result = await adapter.query('SELECT 9223372036854775807 AS id, -9223372036854775808 AS id, 7 AS small', limit)
    assert.deepEqual(result.columns, ['id', 'id', 'small'])
    assert.deepEqual(result.rows, [['9223372036854775807', '-9223372036854775808', 7]])
    assert.doesNotThrow(() => JSON.stringify(result))
    assert.deepEqual(await adapter.query('SELECT id, name FROM users WHERE 0', limit), { columns: ['id', 'name'], rows: [] })

    const blobRes = await adapter.query("SELECT X'deadbeef' AS small_blob, zeroblob(128) AS big_blob", limit)
    assert.equal(blobRes.rows[0][0], '0xdeadbeef')
    assert.equal(blobRes.rows[0][1], '<BLOB 128 bytes, hex: 0x' + '00'.repeat(16) + '...>')
  }
})

test('SQLite: mesmo com readOnly=false, query() é barrado para escrita por PRAGMA query_only e volta a aceitar escrita depois', async () => {
  const mem = createAdapter({ name: 'rw-mem', engine: 'sqlite', file: ':memory:' })
  try {
    await mem.exec("CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT); INSERT INTO items (name) VALUES ('keep')")
    await assert.rejects(
      () => mem.query('WITH a AS (SELECT 1) DELETE/*x*/FROM items'),
      /readonly|read-only|attempt to write/i,
    )
    await assert.rejects(
      () => mem.query('PRAGMA user_version = 42'),
      /readonly|read-only|attempt to write/i,
    )
    // query_only é restaurado no finally, então o exec normal seguinte continua podendo escrever
    assert.equal(await mem.exec("INSERT INTO items (name) VALUES ('after')"), 1)
    const rows = await mem.query('SELECT name FROM items ORDER BY id')
    assert.deepEqual(rows.rows, [['keep'], ['after']])
  } finally {
    await mem.close()
  }
})

test('SQLite: :memory: com readOnly=true também proíbe exec() e query() de escrita', async () => {
  const memRo = createAdapter({ name: 'ro-mem', engine: 'sqlite', file: ':memory:' }, { readOnly: true })
  try {
    assert.deepEqual((await memRo.query('SELECT 1 AS ok')).rows, [[1]])
    await assert.rejects(() => memRo.exec('CREATE TABLE bad (id INT)'), /readOnly=true/)
    await assert.rejects(() => memRo.query('PRAGMA user_version = 99'), /readonly|read-only|attempt to write/i)
  } finally {
    await memRo.close()
  }
})

test('SQLite: describeTableDetail retorna padrões, índices e chaves estrangeiras, e suporta tabela com hífen e Unicode', async () => {
  const mem = createAdapter({ name: 'meta', engine: 'sqlite', file: ':memory:' })
  try {
    await mem.exec(`
      CREATE TABLE "parent-tbl" (id INTEGER PRIMARY KEY);
      CREATE TABLE "usuário-tabela" (
        id INTEGER PRIMARY KEY,
        parent_id INTEGER REFERENCES "parent-tbl"(id),
        email TEXT NOT NULL UNIQUE,
        status TEXT DEFAULT 'active',
        score REAL DEFAULT 0
      );
      CREATE INDEX "idx_usuário_status" ON "usuário-tabela" (status, score);
    `)
    const detail = await mem.describeTableDetail('usuário-tabela')
    assert.equal(detail.table, 'usuário-tabela')
    assert.equal(detail.columns.length, 5)
    assert.equal(detail.columns.find((c) => c.name === 'status')?.defaultValue, "'active'")
    assert.equal(detail.columns.find((c) => c.name === 'score')?.defaultValue, '0')
    assert.equal(detail.columns.find((c) => c.name === 'email')?.defaultValue, null)

    const statusIdx = detail.indexes.find((idx) => idx.name === 'idx_usuário_status')
    assert.ok(statusIdx)
    assert.equal(statusIdx.unique, false)
    assert.deepEqual(statusIdx.columns, ['status', 'score'])

    const emailIdx = detail.indexes.find((idx) => idx.unique && idx.columns.includes('email'))
    assert.ok(emailIdx)

    assert.deepEqual(detail.foreignKeys, [{ column: 'parent_id', refTable: 'parent-tbl', refColumn: 'id' }])

    // Suporta prefixo de schema (main.nome_da_tabela) e nome de tabela com hífen
    const mainCols = await mem.describeTable('main."parent-tbl"')
    assert.equal(mainCols.length, 1)
    assert.equal(mainCols[0].name, 'id')
    assert.equal(mainCols[0].primaryKey, true)

    // Rejeita injeção no nome da tabela
    await assert.rejects(() => mem.describeTable('users; DROP TABLE users'), /inválido/)
  } finally {
    await mem.close()
  }
})

test('SQLite: describeTableDetail devolve metadados vazios para tabela inexistente e aceita schema main explícito', async () => {
  const mem = createAdapter({ name: 'meta-missing', engine: 'sqlite', file: ':memory:' })
  try {
    const missing = await mem.describeTableDetail('nonexistent_tbl')
    assert.deepEqual(missing, {
      table: 'nonexistent_tbl',
      comment: null,
      columns: [],
      indexes: [],
      foreignKeys: [],
    })
    const missingWithSchema = await mem.describeTableDetail('main.nonexistent_tbl')
    assert.deepEqual(missingWithSchema, {
      table: 'nonexistent_tbl',
      schema: 'main',
      comment: null,
      columns: [],
      indexes: [],
      foreignKeys: [],
    })
  } finally {
    await mem.close()
  }
})

test('SQLite: query e exec aceitam consulta parametrizada (params)', async () => {
  const mem = createAdapter({ name: 'params', engine: 'sqlite', file: ':memory:' })
  try {
    await mem.exec('CREATE TABLE items (id INTEGER PRIMARY KEY, label TEXT, active INTEGER, note TEXT)')
    assert.equal(
      await mem.exec('INSERT INTO items (label, active, note) VALUES (?, ?, ?)', undefined, { params: ['alpha', true, null] }),
      1,
    )
    assert.equal(
      await mem.exec('INSERT INTO items (label, active, note) VALUES (?, ?, ?)', undefined, { params: ['beta', false, 'ok'] }),
      1,
    )
    await assert.rejects(
      () => mem.exec('INSERT INTO items (label) VALUES (?); INSERT INTO items (label) VALUES (?)', undefined, { params: ['x', 'y'] }),
      /aceita apenas uma instrução/,
    )
    for (const limit of [undefined, 1]) {
      const res = await mem.query('SELECT label, active, note FROM items WHERE active = ? ORDER BY id', limit, undefined, { params: [true] })
      assert.deepEqual(res.rows, [['alpha', 1, null]])
    }
  } finally {
    await mem.close()
  }
})

test('SQLite: ao usar só SQLite (e adaptadores MySQL/PG não consultados), os drivers mysql2 e pg não são carregados', async () => {
  const unusedMy = createAdapter({ name: 'unused-my', engine: 'mysql', database: 'app' })
  const unusedPg = createAdapter({ name: 'unused-pg', engine: 'postgres', database: 'app' })
  await unusedMy.close()
  await unusedPg.close()

  const req = createRequire(import.meta.url)
  const loaded = Object.keys(req.cache).filter((id) => /[\\/](?:mysql2|pg)[\\/]/.test(id))
  assert.deepEqual(loaded, [], 'SQLite-only usage must not eagerly load mysql2 or pg')
})

test('SQLite: ping e fechamento', async () => {
  await adapter.ping()
  await adapter.close()
  await assert.rejects(() => adapter.ping())
})
