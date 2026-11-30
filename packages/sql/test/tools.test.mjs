import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  analyzeWriteRisks,
  assertReadQuery,
  buildSqlTools,
  Config,
  DEFAULT_REDACT_COLUMN_PATTERNS,
  isCursorEligibleQuery,
  liveConfig,
  matchRedactedColumns,
  parseTableRef,
  resolveConfig,
  toMarkdownTable,
} from '../lib/index.js'

const kVolatileWrite = Symbol.for('cosmokit.volatile.write')

const dir = mkdtempSync(join(tmpdir(), 'dsh-sql-tools-'))
const cfg = resolveConfig({ connections: [{ name: 'local', engine: 'sqlite', file: join(dir, 'app.db') }], maxRows: 2 })
const { tools, adapters } = buildSqlTools(cfg)
const list = tools.find((t) => t.name === 'sql_list')
const query = tools.find((t) => t.name === 'sql_query')
const exec = tools.find((t) => t.name === 'sql_exec')
const schema = tools.find((t) => t.name === 'sql_schema')

after(async () => {
  for (const adapter of adapters.values()) await adapter.close()
  rmSync(dir, { recursive: true, force: true })
})

test('as ferramentas usam o timeoutMs da configuração e o releem dinamicamente após atualização a quente via volatile', () => {
  const parsed = Config({
    connections: cfg.connections,
    maxRows: 2,
    queryTimeoutMs: 15000,
    execTimeoutMs: 30000,
  })
  const live = liveConfig(parsed)
  const timed = buildSqlTools(() => resolveConfig(live)).tools
  const q = timed.find((t) => t.name === 'sql_query')
  const e = timed.find((t) => t.name === 'sql_exec')
  const s = timed.find((t) => t.name === 'sql_stats')
  const l = timed.find((t) => t.name === 'sql_list')

  assert.equal(q.timeoutMs, 15000)
  assert.equal(e.timeoutMs, 30000)
  assert.equal(s.timeoutMs, 15000)
  assert.equal(l.timeoutMs, 30000)

  parsed.queryTimeoutMs[kVolatileWrite](45000)
  parsed.execTimeoutMs[kVolatileWrite](90000)
  assert.equal(q.timeoutMs, 45000)
  assert.equal(e.timeoutMs, 90000)
  assert.equal(s.timeoutMs, 45000)
})

test('constrói 6 ferramentas com os nomes corretos', () => {
  assert.deepEqual(tools.map((t) => t.name).sort(), ['sql_exec', 'sql_health', 'sql_list', 'sql_query', 'sql_schema', 'sql_stats'])
})

test('o schema de cada ferramenta respeita o subconjunto restrito de JSON Schema do host (mantém enum / items, sem minimum / maximum, campos anuláveis usam oneOf)', () => {
  for (const tool of tools) {
    assert.equal(tool.parameters.type, 'object')
    assert.equal(typeof tool.parameters.properties, 'object')
    assert.equal(tool.output.schema.type, 'object')
    assert.equal(typeof tool.output.render, 'function')
    assert.equal(typeof tool.execute, 'function')
  }
  assert.deepEqual(query.parameters.properties.format.enum, ['table', 'markdown', 'csv', 'json'])
  assert.equal(query.parameters.properties.limit.type, 'integer')
  assert.equal(Object.hasOwn(query.parameters.properties.limit, 'minimum'), false, 'o host DSH não suporta a palavra-chave minimum')
  assert.equal(Object.hasOwn(query.parameters.properties.limit, 'maximum'), false, 'o host DSH não suporta a palavra-chave maximum')
  assert.deepEqual(query.parameters.properties.params.items, {})
  assert.deepEqual(exec.parameters.properties.params.items, {})
  assert.deepEqual(schema.parameters.properties.tables.items, { type: 'string' })
  const nullableString = { oneOf: [{ type: 'string' }, { type: 'null' }] }
  assert.deepEqual(schema.output.schema.properties.columns.items.properties.defaultValue, nullableString)
  assert.deepEqual(schema.output.schema.properties.columns.items.properties.comment, nullableString)
  assert.deepEqual(schema.output.schema.properties.tableDetails.items.properties.columns.items.properties.defaultValue, nullableString)
  assert.deepEqual(schema.output.schema.properties.tableDetails.items.properties.columns.items.properties.comment, nullableString)
  assert.equal(typeof analyzeWriteRisks, 'function')
  assert.equal(typeof isCursorEligibleQuery, 'function')
  assert.equal(typeof toMarkdownTable, 'function')
  assert.ok(Array.isArray(DEFAULT_REDACT_COLUMN_PATTERNS) && DEFAULT_REDACT_COLUMN_PATTERNS.length > 0)
  assert.equal(typeof matchRedactedColumns, 'function')
})

test('sql_list: saúde das conexões', async () => {
  const value = await list.execute({})
  assert.equal(value.connections.length, 1)
  assert.equal(value.connections[0].ok, true)
  assert.equal(value.connections[0].name, 'local')
  assert.equal(value.connections[0].readOnly, false)
})

test('cadeia completa sql_exec + sql_query + sql_schema e semântica de rowCount/truncated', async () => {
  await exec.execute({ sql: 'CREATE TABLE items (id INTEGER PRIMARY KEY, label TEXT)' })
  const insert = await exec.execute({ sql: "INSERT INTO items (label) VALUES ('a'), ('b'), ('c')" })
  assert.equal(insert.changes, 3)
  const result = await query.execute({ sql: 'SELECT * FROM items ORDER BY id' })
  assert.equal(result.rowCount, 2, 'rowCount é o número real de linhas retornadas, não maxRows+1')
  assert.equal(result.rows.length, 2, 'truncado por maxRows=2')
  assert.equal(result.truncated, true)
  assert.equal(result.maxRows, 2)
  const tables = await schema.execute({})
  assert.ok(tables.tables.includes('items'))
  const columns = await schema.execute({ table: 'items' })
  assert.equal(columns.columns.length, 2)
  assert.equal(columns.columns[0].primaryKey, true)
})

test('sql_query aceita limit e params (e sql_exec parametrizado) e rejeita limit/format inválidos', async () => {
  // limit menor que o maxRows global
  const limited = await query.execute({ sql: 'SELECT * FROM items ORDER BY id', limit: 1 })
  assert.equal(limited.rowCount, 1)
  assert.equal(limited.rows.length, 1)
  assert.equal(limited.truncated, true)
  assert.equal(limited.maxRows, 1)

  // limit maior que o maxRows global é limitado a maxRows=2
  const clamped = await query.execute({ sql: 'SELECT * FROM items ORDER BY id', limit: 50 })
  assert.equal(clamped.rowCount, 2)
  assert.equal(clamped.maxRows, 2)
  assert.equal(clamped.truncated, true)

  // limit / params / format inválidos
  await assert.rejects(() => query.execute({ sql: 'SELECT 1', limit: 0 }), /maior ou igual a 1/)
  await assert.rejects(() => query.execute({ sql: 'SELECT 1', limit: -1 }), /maior ou igual a 1/)
  await assert.rejects(() => query.execute({ sql: 'SELECT 1', limit: 1.5 }), /maior ou igual a 1/)
  await assert.rejects(() => query.execute({ sql: 'SELECT 1', params: 'bad' }), /params deve ser um array/)
  await assert.rejects(() => query.execute({ sql: 'SELECT 1', format: 'xml' }), /Formato não suportado em format.*table \/ markdown \/ csv \/ json/)

  // Consulta parametrizada e escrita parametrizada
  const paramRes = await query.execute({ sql: 'SELECT id, label FROM items WHERE label = ?', params: ['b'] })
  assert.equal(paramRes.rowCount, 1)
  assert.equal(paramRes.rows[0][1], 'b')
  assert.equal(paramRes.truncated, false)

  const paramExec = await exec.execute({ sql: 'INSERT INTO items (label) VALUES (?)', params: ['param-d'] })
  assert.equal(paramExec.changes, 1)
  const verify = await query.execute({ sql: 'SELECT label FROM items WHERE label = ?', params: ['param-d'] })
  assert.equal(verify.rowCount, 1)
  assert.equal(verify.rows[0][0], 'param-d')
})

test('o aviso de truncamento do sql_query é renderizado nos quatro formatos table / markdown / csv / json', async () => {
  for (const format of ['table', 'markdown', 'csv', 'json']) {
    const value = await query.execute({
      sql: 'SELECT id, label FROM items ORDER BY id',
      ...(format === 'table' ? {} : { format }),
    })
    assert.equal(value.truncated, true)
    assert.equal(value.rowCount, 2)
    assert.equal(Number.isInteger(value.durationMs), true)
    assert.ok(value.durationMs >= 0)
    const rendered = query.output.render({}, value)[0].text
    assert.match(rendered, /limite de 2 linhas atingido/, 'format=' + format)
    assert.match(rendered, /tempo \d+ms/, 'format=' + format)
  }
})

test('sql_exec e sql_query retornam durationMs inteiro não negativo e o exibem no cabeçalho da renderização', async () => {
  const execRes = await exec.execute({ sql: "UPDATE items SET label = 'a' WHERE id = 1" })
  assert.equal(Number.isInteger(execRes.durationMs), true)
  assert.ok(execRes.durationMs >= 0)
  const execText = exec.output.render({}, execRes)[0].text
  assert.match(execText, /tempo \d+ms/)

  const queryRes = await query.execute({ sql: 'SELECT id, label FROM items ORDER BY id' })
  assert.equal(Number.isInteger(queryRes.durationMs), true)
  assert.ok(queryRes.durationMs >= 0)
  const queryText = query.output.render({}, queryRes)[0].text
  assert.match(queryText, /tempo \d+ms/)
  assert.match(queryText, /\| id \| label \|/)
  assert.match(queryText, /\| --- \| --- \|/)
})

test('toMarkdownTable e format=markdown: escapam corretamente pipe/quebra de linha/CR isolado e tratam coluna vazia/linha vazia/objetos extremos', async () => {
  assert.equal(toMarkdownTable([], []), '')
  assert.equal(toMarkdownTable(['a', 'b'], []), '| a | b |\n| --- | --- |')
  assert.equal(
    toMarkdownTable(['col|1', 'col2'], [['val|a', 'line1\nline2'], [null, { k: 'v|1' }]]),
    [
      '| col\\|1 | col2 |',
      '| --- | --- |',
      '| val\\|a | line1\\nline2 |',
      '| NULL | {"k":"v\\|1"} |',
    ].join('\n'),
  )

  // CR isolado deve ser escapado para não quebrar a estrutura de linha do GFM; toJSON devolvendo undefined ou protótipo null + BigInt/ciclo não podem quebrar
  const nullProtoBigInt = Object.assign(Object.create(null), { n: 1n })
  const nullProtoCyclic = Object.create(null)
  nullProtoCyclic.self = nullProtoCyclic
  const undefJson = { toJSON() { return undefined } }
  const edgeMd = toMarkdownTable(
    ['cr', 'undef_json', 'null_bigint', 'null_cyclic'],
    [['line1\rline2\r\nline3', undefJson, nullProtoBigInt, nullProtoCyclic]],
  )
  assert.equal(edgeMd.includes('\r'), false, 'a tabela Markdown não pode deixar \\r isolado')
  assert.ok(edgeMd.includes('| line1\\nline2\\nline3 | [object Object] | [object Object] | [object Object] |'))

  const mdRes = await query.execute({
    sql: "SELECT 'x|y' AS pipe_col, 'hello\nworld' AS multi_col, NULL AS empty_col",
    format: 'markdown',
  })
  assert.equal(mdRes.format, 'markdown')
  assert.equal(
    mdRes.formatted,
    '| pipe_col | multi_col | empty_col |\n| --- | --- | --- |\n| x\\|y | hello\\nworld | NULL |',
  )
  const rendered = query.output.render({}, mdRes)[0].text
  assert.match(rendered, /formato markdown/)
  assert.ok(rendered.includes('| x\\|y | hello\\nworld | NULL |'))
})

test('mascaramento de colunas sensíveis no sql_query (redactColumns=true e regras personalizadas): cobre table/markdown/csv/json, preserva NULL e reporta redactedColumns', async () => {
  const localDir = mkdtempSync(join(tmpdir(), 'dsh-sql-redact-'))
  const dbFile = join(localDir, 'redact.db')
  const rwTools = buildSqlTools(resolveConfig({ connections: [{ name: 'r', engine: 'sqlite', file: dbFile }] }))
  const defaultRedact = buildSqlTools(resolveConfig({
    connections: [{ name: 'r', engine: 'sqlite', file: dbFile }],
    redactColumns: true,
  }))
  const customRedact = buildSqlTools(resolveConfig({
    connections: [{ name: 'r', engine: 'sqlite', file: dbFile }],
    redactColumns: ['phone', '/^id_card$/i'],
  }))
  try {
    const rwExec = rwTools.tools.find((t) => t.name === 'sql_exec')
    const rwQuery = rwTools.tools.find((t) => t.name === 'sql_query')
    await rwExec.execute({
      sql: 'CREATE TABLE accounts (id INTEGER PRIMARY KEY, username TEXT, password_hash TEXT, api_key TEXT, phone TEXT, id_card TEXT)',
    })
    await rwExec.execute({
      sql: "INSERT INTO accounts (username, password_hash, api_key, phone, id_card) VALUES ('alice', 'secret123', NULL, '13800138000', '110101199001011234')",
    })

    // Sem mascaramento o texto original volta e redactedColumns fica indefinido
    const raw = await rwQuery.execute({ sql: 'SELECT username, password_hash, api_key FROM accounts' })
    assert.equal(raw.rows[0][1], 'secret123')
    assert.equal(raw.redactedColumns, undefined)

    // redactColumns: true mascara valores não nulos nos 4 formatos e preserva NULL
    const defQuery = defaultRedact.tools.find((t) => t.name === 'sql_query')
    for (const format of ['table', 'markdown', 'csv', 'json']) {
      const res = await defQuery.execute({
        sql: 'SELECT username, password_hash, api_key FROM accounts',
        ...(format === 'table' ? {} : { format }),
      })
      assert.deepEqual(res.redactedColumns, ['password_hash', 'api_key'])
      assert.deepEqual(res.rows, [['alice', '[REDACTED]', null]])
      const rendered = defQuery.output.render({}, res)[0].text
      assert.match(rendered, /colunas mascaradas: password_hash, api_key/)
      assert.equal(rendered.includes('secret123'), false, 'format=' + format + ' não pode vazar o texto original')
      if (format === 'json') {
        assert.deepEqual(JSON.parse(res.formatted), [{ username: 'alice', password_hash: '[REDACTED]', api_key: null }])
      } else if (format === 'csv') {
        assert.equal(res.formatted, 'username,password_hash,api_key\nalice,[REDACTED],')
      } else if (format === 'markdown') {
        assert.equal(res.formatted, '| username | password_hash | api_key |\n| --- | --- | --- |\n| alice | [REDACTED] | NULL |')
      }
    }

    // Substring personalizada + regra de regex, com colunas homônimas deduplicadas preservando a ordem
    const custQuery = customRedact.tools.find((t) => t.name === 'sql_query')
    const custRes = await custQuery.execute({
      sql: 'SELECT username, phone, id_card, phone AS phone, password_hash FROM accounts',
      format: 'json',
    })
    assert.deepEqual(custRes.redactedColumns, ['phone', 'id_card'])
    assert.deepEqual(custRes.rows, [['alice', '[REDACTED]', '[REDACTED]', '[REDACTED]', 'secret123']])
    assert.deepEqual(JSON.parse(custRes.formatted), {
      columns: ['username', 'phone', 'id_card', 'phone', 'password_hash'],
      rows: [['alice', '[REDACTED]', '[REDACTED]', '[REDACTED]', 'secret123']],
    })
  } finally {
    for (const a of rwTools.adapters.values()) await a.close()
    for (const a of defaultRedact.adapters.values()) await a.close()
    for (const a of customRedact.adapters.values()) await a.close()
    rmSync(localDir, { recursive: true, force: true })
  }
})

test('sql_query ativa useCursor=true para consulta PostgreSQL sem parâmetros; com parâmetros ou fora do PG não ativa', async () => {
  const multiCfg = resolveConfig({
    connections: [
      { name: 'pg', engine: 'postgres', database: 'app' },
      { name: 'my', engine: 'mysql', database: 'shop' },
      { name: 'sq', engine: 'sqlite', file: ':memory:' },
    ],
  })
  const { tools: mTools, adapters: mAdapters } = buildSqlTools(multiCfg)
  const captured = []
  const makeMockAdapter = (engine) => ({
    engine,
    async listTables() { return [] },
    async describeTable() { return [] },
    async query(sql, limit, _signal, options) {
      captured.push({ engine, sql, limit, options })
      return { columns: ['id'], rows: [[1]] }
    },
    async exec() { return 0 },
    async ping() {},
    async close() {},
  })
  mAdapters.set('pg', makeMockAdapter('postgres'))
  mAdapters.set('my', makeMockAdapter('mysql'))
  mAdapters.set('sq', makeMockAdapter('sqlite'))

  const mQuery = mTools.find((t) => t.name === 'sql_query')
  try {
    // PG sem parâmetros -> useCursor: true
    await mQuery.execute({ connection: 'pg', sql: 'SELECT 1' })
    assert.equal(captured.at(-1).options.useCursor, true)

    // PG com array de parâmetros vazio -> useCursor: true
    await mQuery.execute({ connection: 'pg', sql: 'SELECT 1', params: [] })
    assert.equal(captured.at(-1).options.useCursor, true)

    // PG com parâmetros -> useCursor não é definido
    await mQuery.execute({ connection: 'pg', sql: 'SELECT $1', params: [42] })
    assert.equal(captured.at(-1).options.useCursor, undefined)

    // MySQL / SQLite sem parâmetros -> useCursor não é definido
    await mQuery.execute({ connection: 'my', sql: 'SELECT 1' })
    assert.equal(captured.at(-1).options.useCursor, undefined)
    await mQuery.execute({ connection: 'sq', sql: 'SELECT 1' })
    assert.equal(captured.at(-1).options.useCursor, undefined)
  } finally {
    for (const a of mAdapters.values()) await a.close()
  }
})

test('renderização table do sql_query: objetos/arrays jsonb do PG não mostram [object Object], com NULL e truncamento seguro de célula única/saída total', () => {
  const longText = 'X'.repeat(450)
  const rendered = query.output.render({}, {
    connection: 'pg',
    columns: ['meta', 'tags', 'empty', 'note', 'huge'],
    rows: [[{ role: 'admin', active: true }, [1, 2], null, 'line1\nline2', longText]],
    rowCount: 1,
    truncated: false,
    maxRows: 100,
  })[0].text
  assert.doesNotMatch(rendered, /\[object Object\]/)
  assert.ok(rendered.includes('{"role":"admin","active":true}'))
  assert.ok(rendered.includes('[1,2]'))
  assert.ok(rendered.includes('NULL'))
  assert.ok(rendered.includes('line1\\nline2'))
  assert.ok(rendered.includes('…(truncado)'))

  // 20 linhas extralargas não estouram o contexto; o comprimento total é protegido por um teto de ~8000 caracteres
  const wideRows = Array.from({ length: 20 }, (_, i) => Array.from({ length: 10 }, () => `r${i}_` + 'Z'.repeat(280)))
  const capped = query.output.render({}, {
    connection: 'pg',
    columns: Array.from({ length: 10 }, (_, i) => 'c' + i),
    rows: wideRows,
    rowCount: 20,
    truncated: false,
    maxRows: 100,
  })[0].text
  assert.ok(capped.length <= 8200, 'rendered length should stay bounded, got ' + capped.length)
  assert.match(capped, /saída atingiu o limite de tamanho/)
})

test('sql_schema com filtro pattern e renderização de estrutura rica (índices/chaves estrangeiras/valores padrão/comentários)', async () => {
  const localDir = mkdtempSync(join(tmpdir(), 'dsh-sql-schema-'))
  const localCfg = resolveConfig({ connections: [{ name: 'sc', engine: 'sqlite', file: join(localDir, 'sc.db') }] })
  const { tools: localTools, adapters: localAdapters } = buildSqlTools(localCfg)
  try {
    const localExec = localTools.find((t) => t.name === 'sql_exec')
    const localSchema = localTools.find((t) => t.name === 'sql_schema')
    await localExec.execute({ sql: 'CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL DEFAULT \'a@b.c\')' })
    await localExec.execute({ sql: 'CREATE UNIQUE INDEX idx_users_email ON users (email)' })
    await localExec.execute({ sql: 'CREATE TABLE user_logs (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id))' })
    await localExec.execute({ sql: 'CREATE TABLE orders (id INTEGER PRIMARY KEY)' })

    // Filtro por substring (sem diferenciar maiúsculas)
    const sub = await localSchema.execute({ pattern: 'USER' })
    assert.deepEqual(sub.tables, ['user_logs', 'users'])

    // Filtro por curinga
    const wild = await localSchema.execute({ pattern: '*_logs' })
    assert.deepEqual(wild.tables, ['user_logs'])

    // Sem correspondência, mostra os filtros e não mente dizendo que o banco está vazio
    const none = await localSchema.execute({ pattern: 'nope_*' })
    assert.deepEqual(none.tables, [])
    assert.match(localSchema.output.render({}, none)[0].text, /\(filtros: pattern=nope_\*\)/)

    // SQLite real de ponta a ponta via describeTableDetail: valida padrão, índices e chaves estrangeiras completos no retorno e na renderização
    const usersDetail = await localSchema.execute({ table: 'users' })
    assert.ok(usersDetail.columns.some((c) => c.name === 'email' && c.defaultValue === "'a@b.c'"))
    assert.ok(usersDetail.indexes.some((idx) => idx.name === 'idx_users_email' && idx.unique === true && idx.columns.includes('email')))
    const logsDetail = await localSchema.execute({ table: 'user_logs' })
    assert.ok(logsDetail.foreignKeys.some((fk) => fk.column === 'user_id' && fk.refTable === 'users' && fk.refColumn === 'id'))
    const logsRendered = localSchema.output.render({}, logsDetail)[0].text
    assert.match(logsRendered, /Chaves estrangeiras \(1\)/)
    assert.match(logsRendered, /user_id -> users\.id/)

    // Renderização de estrutura rica (com schema / comentário de tabela / comentário de coluna / valor padrão / enumValues do PG / índices / chaves estrangeiras)
    const manyEnums = Array.from({ length: 14 }, (_, i) => 'v' + (i + 1))
    const richRendered = localSchema.output.render({}, {
      connection: 'sc',
      table: 'events',
      schema: 'analytics',
      comment: 'Tabela de eventos de telemetria',
      columns: [
        { name: 'id', type: 'bigint', notNull: true, primaryKey: true, defaultValue: null, comment: 'ID da chave primária' },
        { name: 'status', type: 'event_status', notNull: true, primaryKey: false, defaultValue: "'open'", enumValues: ['open', 'closed', 'archived'], comment: 'status' },
        { name: 'category', type: 'cat_enum', notNull: false, primaryKey: false, enumValues: manyEnums },
      ],
      indexes: [{ name: 'idx_events_status', unique: false, columns: ['status'] }],
      foreignKeys: [{ column: 'user_id', refTable: 'users', refColumn: 'id' }],
      tables: [],
    })[0].text
    assert.match(richRendered, /analytics\.events \(Tabela de eventos de telemetria\)/)
    assert.match(richRendered, /valor padrão: 'open'/)
    assert.match(richRendered, /\(enum: open, closed, archived\)/)
    assert.match(richRendered, /\(enum: v1, v2, v3, v4, v5, v6, v7, v8, v9, v10, v11, v12, …\)/)
    assert.match(richRendered, /ID da chave primária/)
    assert.match(richRendered, /idx_events_status.*\(status\)/)
    assert.match(richRendered, /user_id -> users\.id/)

    // Consulta em lote de tables: lê várias tabelas em paralelo e uma tabela ausente não interrompe as demais
    const batch = await localSchema.execute({ tables: ['users', 'user_logs', 'missing'] })
    assert.equal(batch.connection, 'sc')
    assert.deepEqual(batch.tables, [])
    assert.deepEqual(batch.columns, [])
    assert.equal(batch.tableDetails.length, 3)
    assert.equal(batch.tableDetails[0].table, 'users')
    assert.ok(batch.tableDetails[0].indexes.some((idx) => idx.name === 'idx_users_email'))
    assert.equal(batch.tableDetails[1].table, 'user_logs')
    assert.ok(batch.tableDetails[1].foreignKeys.some((fk) => fk.refTable === 'users'))
    assert.equal(batch.tableDetails[2].table, 'missing')
    assert.deepEqual(batch.tableDetails[2].columns, [])
    const batchRendered = localSchema.output.render({}, batch)[0].text
    assert.match(batchRendered, /Estrutura em lote da conexão sc \(3 tabelas\)/)
    assert.match(batchRendered, /### users/)
    assert.match(batchRendered, /### user_logs/)
    assert.match(batchRendered, /### missing/)
    assert.match(batchRendered, /Nenhuma coluna encontrada para esta tabela/)

    // table tem prioridade sobre tables
    const singlePriority = await localSchema.execute({ table: 'users', tables: ['orders'] })
    assert.equal(singlePriority.table, 'users')
    assert.equal(singlePriority.tableDetails, undefined)

    // Validação do parâmetro tables (não-array, array vazio, mais de 20, item vazio)
    await assert.rejects(() => localSchema.execute({ tables: 'users' }), /array de strings não vazias/)
    await assert.rejects(() => localSchema.execute({ tables: [] }), /não pode ser um array vazio/)
    await assert.rejects(() => localSchema.execute({ tables: Array.from({ length: 21 }, (_, i) => 't' + i) }), /aceita no máximo 20 tabelas por consulta/)
    await assert.rejects(() => localSchema.execute({ tables: ['users', ''] }), /nome de tabela não vazio/)
  } finally {
    for (const a of localAdapters.values()) await a.close()
    rmSync(localDir, { recursive: true, force: true })
  }
})

test('sql_schema em lote de tables com isolamento de exceção por tabela + qualificação de schema + renderização de enumValues', async () => {
  const pgCfg = resolveConfig({ connections: [{ name: 'pg', engine: 'postgres', database: 'app' }] })
  const { tools: pgTools, adapters: pgAdapters } = buildSqlTools(pgCfg)
  const seenRefs = []
  pgAdapters.set('pg', {
    engine: 'postgres',
    async listTables() { return [] },
    async describeTable() { return [] },
    async describeTableDetail(tableRef) {
      seenRefs.push(tableRef)
      const parsed = parseTableRef(tableRef, 'nome da tabela')
      if (parsed.table === 'broken') {
        throw new Error('permission denied for table broken')
      }
      return {
        table: parsed.table,
        schema: parsed.schema,
        columns: [
          { name: 'id', type: 'integer', notNull: true, primaryKey: true },
          { name: 'state', type: 'order_state', notNull: true, primaryKey: false, enumValues: ['new', 'paid'] },
        ],
        indexes: [],
        foreignKeys: [],
      }
    },
    async query() { return { columns: [], rows: [] } },
    async exec() { return 0 },
    async ping() {},
    async close() {},
  })

  const pgSchema = pgTools.find((t) => t.name === 'sql_schema')
  try {
    const res = await pgSchema.execute({
      tables: ['orders', 'broken', 'sales.invoices'],
      schema: 'analytics',
    })
    assert.deepEqual(seenRefs, ['"analytics"."orders"', '"analytics"."broken"', 'sales.invoices'])
    assert.equal(res.tableDetails.length, 3)
    assert.equal(res.tableDetails[0].schema, 'analytics')
    assert.deepEqual(res.tableDetails[0].columns[1].enumValues, ['new', 'paid'])
    assert.equal(res.tableDetails[1].table, 'broken')
    assert.deepEqual(res.tableDetails[1].columns, [])
    assert.match(res.tableDetails[1].error, /permission denied/)
    assert.equal(res.tableDetails[2].schema, 'sales')
    assert.equal(res.tableDetails[2].table, 'invoices')

    const rendered = pgSchema.output.render({}, res)[0].text
    assert.match(rendered, /### analytics\.orders/)
    assert.match(rendered, /\(enum: new, paid\)/)
    assert.match(rendered, /### broken\nFalha na leitura: permission denied/)
    assert.match(rendered, /### sales\.invoices/)

    // No modo lote, nome de tabela/schema inválido é rejeitado antes de chamar o adaptador
    const before = seenRefs.length
    await assert.rejects(() => pgSchema.execute({ tables: ['orders', 'x;DROP TABLE y'] }), /nome da tabela inválido/)
    await assert.rejects(() => pgSchema.execute({ tables: ['orders'], schema: 'a.b' }), /esquema inválido|schema inválido/)
    assert.equal(seenRefs.length, before)
  } finally {
    for (const a of pgAdapters.values()) await a.close()
  }
})

test('validação de schema e table no sql_schema: aceita nome entre aspas com ponto e schema já entre aspas, e rejeita schema multi-segmento ou com injeção', async () => {
  const pgCfg = resolveConfig({ connections: [{ name: 'pg', engine: 'postgres', database: 'app' }] })
  const { tools: pgTools, adapters: pgAdapters } = buildSqlTools(pgCfg)
  const received = []
  pgAdapters.set('pg', {
    engine: 'postgres',
    async listTables(_signal, schemaArg) {
      received.push({ op: 'list', schemaArg })
      return []
    },
    async describeTable() { return [] },
    async describeTableDetail(tableRef) {
      const parsed = parseTableRef(tableRef, 'nome da tabela')
      received.push({ op: 'detail', tableRef, parsed })
      return {
        table: parsed.table,
        schema: parsed.schema,
        columns: [{ name: 'id', type: 'integer', notNull: true, primaryKey: true }],
        indexes: [],
        foreignKeys: [],
      }
    },
    async query() { return { columns: [], rows: [] } },
    async exec() { return 0 },
    async ping() {},
    async close() {},
  })

  const pgSchema = pgTools.find((t) => t.name === 'sql_schema')

  // 1. Nome de tabela entre aspas com ponto + schema: o schema não é descartado silenciosamente
  const dottedRes = await pgSchema.execute({ table: '"my.table"', schema: 'analytics' })
  assert.deepEqual(received.at(-1).parsed, { schema: 'analytics', table: 'my.table' })
  const dottedRendered = pgSchema.output.render({}, dottedRes)[0].text
  assert.match(dottedRendered, /Colunas da tabela analytics\.my\.table/)

  // 2. Schema já entre aspas não recebe aspas duplicadas
  await pgSchema.execute({ table: 'users', schema: '"analytics"' })
  assert.deepEqual(received.at(-1).parsed, { schema: 'analytics', table: 'users' })

  // 3. Schema entre aspas com ponto + nome de tabela entre aspas com ponto: ida e volta sem perda
  await pgSchema.execute({ table: '"my.table"', schema: '"my.schema"' })
  assert.deepEqual(received.at(-1).parsed, { schema: 'my.schema', table: 'my.table' })

  // 4. Se o table já traz schema explícito, ele é preservado
  await pgSchema.execute({ table: 'sales.orders', schema: 'analytics' })
  assert.deepEqual(received.at(-1).parsed, { schema: 'sales', table: 'orders' })

  // 5. Schema multi-segmento e caracteres de injeção são rejeitados antes de chamar o adaptador (com ou sem table)
  const beforeInvalidCount = received.length
  await assert.rejects(() => pgSchema.execute({ table: 'users', schema: 'a.b' }), /esquema inválido|schema inválido/)
  await assert.rejects(() => pgSchema.execute({ table: 'users', schema: 'a;DROP TABLE x' }), /esquema inválido|schema inválido/)
  await assert.rejects(() => pgSchema.execute({ table: 'sales.orders', schema: 'a.b' }), /esquema inválido|schema inválido/)
  await assert.rejects(() => pgSchema.execute({ schema: 'a.b' }), /esquema inválido|schema inválido/)
  await assert.rejects(() => pgSchema.execute({ schema: 'a;DROP TABLE x' }), /esquema inválido|schema inválido/)
  assert.equal(received.length, beforeInvalidCount, 'schema inválido não deve continuar chamando o adaptador')
})

test('configuração volatile removendo/renomeando conexões fecha e recicla adaptadores expirados, sem vazamento', async () => {
  const parsed = Config({
    connections: [
      { name: 'Alpha', engine: 'sqlite', file: ':memory:' },
      { name: 'Beta', engine: 'sqlite', file: ':memory:' },
    ],
  })
  const live = liveConfig(parsed)
  const { tools: liveTools, adapters: liveAdapters } = buildSqlTools(() => resolveConfig(live))
  const liveList = liveTools.find((t) => t.name === 'sql_list')
  try {
    await liveList.execute({})
    assert.equal(liveAdapters.size, 2)
    assert.ok(liveAdapters.has('alpha'))
    assert.ok(liveAdapters.has('beta'))

    let alphaClosed = 0
    let betaClosed = 0
    const origAlpha = liveAdapters.get('alpha')
    const origBeta = liveAdapters.get('beta')
    const origAlphaClose = origAlpha.close.bind(origAlpha)
    const origBetaClose = origBeta.close.bind(origBeta)
    origAlpha.close = async () => { alphaClosed += 1; return origAlphaClose() }
    origBeta.close = async () => { betaClosed += 1; return origBetaClose() }

    // Remove Beta, muda Alpha para o minúsculo alpha e adiciona Gamma
    parsed.connections[kVolatileWrite]([
      { name: 'alpha', engine: 'sqlite', file: ':memory:' },
      { name: 'Gamma', engine: 'sqlite', file: ':memory:' },
    ])
    await liveList.execute({})
    assert.equal(betaClosed, 1, 'o pool da conexão removida deve ser fechado')
    assert.equal(alphaClosed, 1, 'o pool antigo com mudança de caixa/impressão digital deve ser fechado, sem vazamento')
    assert.deepEqual([...liveAdapters.keys()].sort(), ['alpha', 'gamma'])
  } finally {
    for (const a of liveAdapters.values()) await a.close()
  }
})

test('sql_query rejeita instruções de escrita e múltiplas instruções', async () => {
  await assert.rejects(() => query.execute({ sql: 'DROP TABLE items' }), /aceita apenas instruções somente leitura/)
  await assert.rejects(() => query.execute({ sql: 'SELECT 1; SELECT 2' }), /uma instrução/)
})

test('sql_exec fica desabilitado com a configuração readOnly', async () => {
  const { tools: ro, adapters: roAdapters } = buildSqlTools(resolveConfig({ connections: cfg.connections, readOnly: true }))
  try {
    const roExec = ro.find((t) => t.name === 'sql_exec')
    await assert.rejects(() => roExec.execute({ sql: "INSERT INTO items (label) VALUES ('x')" }), /readOnly=true/)
  } finally {
    for (const a of roAdapters.values()) await a.close()
  }
})

test('conexão desconhecida lança erro em português', async () => {
  await assert.rejects(() => query.execute({ sql: 'SELECT 1', connection: 'nope' }), /Nenhuma conexão de banco de dados chamada nope/)
})

test('o valor de retorno de execute é serializável em JSON', async () => {
  const value = await query.execute({ sql: 'SELECT 1 AS one' })
  assert.deepEqual(JSON.parse(JSON.stringify(value)), value)
})

test('a exportação JSON com colunas homônimas preserva a ordem das colunas e todos os valores', async () => {
  const result = await query.execute({ sql: 'SELECT 1 AS value, 2 AS value, 9223372036854775807 AS id', format: 'json' })
  assert.deepEqual(JSON.parse(result.formatted), {
    columns: ['value', 'value', 'id'], rows: [[1, 2, '9223372036854775807']],
  })
})

test('a execução da ferramenta repassa exec.signal ao adaptador de banco', async () => {
  const controller = new AbortController()
  controller.abort(new Error('cancel sql tool'))
  await assert.rejects(
    () => query.execute({ sql: 'SELECT 1' }, { signal: controller.signal }),
    /cancel sql tool/,
  )
})

test('assertReadQuery não afeta pontos e vírgulas nem palavras de escrita dentro de string/comentário', () => {
  assert.equal(assertReadQuery("SELECT 'delete;' AS label"), "SELECT 'delete;' AS label")
  assert.equal(assertReadQuery('SELECT 1 -- update no comentário\n'), 'SELECT 1 -- update no comentário')
  assert.equal(assertReadQuery('SELECT $tag$; update$tag$ AS body'), 'SELECT $tag$; update$tag$ AS body')
  assert.equal(assertReadQuery("SELECT data #>> '{a,b}' AS value FROM t"), "SELECT data #>> '{a,b}' AS value FROM t")
})

test('assertReadQuery rejeita CTE que modifica dados / INTO OUTFILE / lock de linha / atribuição de PRAGMA', () => {
  assert.throws(() => assertReadQuery('WITH gone AS (DELETE FROM t RETURNING *) SELECT * FROM gone'), /DELETE/)
  assert.throws(() => assertReadQuery("SELECT * FROM t INTO OUTFILE '/tmp/x'"), /INTO/)
  assert.throws(() => assertReadQuery('SELECT * FROM t FOR UPDATE'), /FOR UPDATE/)
  assert.throws(() => assertReadQuery('PRAGMA journal_mode = WAL'), /não aceita o PRAGMA .* com parâmetro/)
  assert.throws(() => assertReadQuery('PRAGMA journal_mode(WAL)'), /não aceita o PRAGMA .* com parâmetro/)
})

test('assertReadQuery rejeita sempre o mesmo CTE que modifica dados em chamadas consecutivas', () => {
  const sql = 'WITH gone AS (DELETE FROM t RETURNING *) SELECT * FROM gone'
  for (let attempt = 0; attempt < 4; attempt += 1) {
    assert.throws(() => assertReadQuery(sql), /DELETE/)
  }
})

test('assertReadQuery libera instruções de metadados como SHOW CREATE TABLE', () => {
  assert.equal(assertReadQuery('SHOW CREATE TABLE users'), 'SHOW CREATE TABLE users')
  assert.equal(assertReadQuery('EXPLAIN SELECT 1'), 'EXPLAIN SELECT 1')
})
