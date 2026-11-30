import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildSqlTools, resolveConfig, toCsv, toMarkdownTable } from '../lib/index.js'

const cleanups = []

function makeTools() {
  const dir = mkdtempSync(join(tmpdir(), 'mcode-sql-stats-'))
  const cfg = resolveConfig({ connections: [{ name: 'local', engine: 'sqlite', file: join(dir, 'stats.db') }], maxRows: 100 })
  const { tools, adapters } = buildSqlTools(cfg, () => 'ask')
  const exec = tools.find((t) => t.name === 'sql_exec')
  cleanups.push(async () => {
    for (const adapter of adapters.values()) await adapter.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return { tools, exec, adapters }
}

after(async () => {
  while (cleanups.length > 0) {
    const fn = cleanups.pop()
    await fn()
  }
})

test('sql_stats: contagem de tabelas/linhas e volume do banco', async () => {
  const { tools, exec } = makeTools()
  await exec.execute({ sql: 'CREATE TABLE items (id INTEGER PRIMARY KEY, label TEXT)' })
  await exec.execute({ sql: "INSERT INTO items (label) VALUES ('a'), ('b'), ('c')" })
  const stats = tools.find((t) => t.name === 'sql_stats')
  const value = await stats.execute({})
  assert.equal(value.connection, 'local')
  assert.equal(value.engine, 'sqlite')
  assert.ok(value.tableCount >= 1)
  const items = value.tables.find((t) => t.name === 'items')
  assert.equal(items.rowCount, 3)
  assert.ok(value.sizeBytes > 0)
  const blocks = stats.output.render({}, value)
  assert.match(blocks[0].text, /Conexão local \(sqlite\): \d+ tabelas/)
})

test('sql_stats: PostgreSQL com múltiplos schemas + volume por tabela, MySQL exclui VIEW + volume por tabela', async () => {
  const cfg = resolveConfig({
    connections: [
      { name: 'pg', engine: 'postgres', database: 'app' },
      { name: 'my', engine: 'mysql', database: 'shop' },
    ],
  })
  const { tools, adapters } = buildSqlTools(cfg, () => 'ask')
  const pgQueries = []
  const myQueries = []
  adapters.set('pg', {
    engine: 'postgres',
    async listTables() { return [] },
    async describeTable() { return [] },
    async query(sql) {
      pgQueries.push(sql)
      if (sql.includes('pg_database_size')) return { columns: ['s'], rows: [[1048576]] }
      return {
        columns: ['schemaname', 'relname', 'n_live_tup', 'total_bytes'],
        rows: [
          ['public', 'users', 42, 16384],
          ['analytics', 'events', 1000, 65536],
        ],
      }
    },
    async exec() { return 0 },
    async ping() {},
    async close() {},
  })
  adapters.set('my', {
    engine: 'mysql',
    async listTables() { return [] },
    async describeTable() { return [] },
    async query(sql) {
      myQueries.push(sql)
      if (sql.includes('SUM(')) return { columns: ['s'], rows: [[204800]] }
      return {
        columns: ['TABLE_NAME', 'TABLE_ROWS', 'total_bytes'],
        rows: [['orders', 120, 32768]],
      }
    },
    async exec() { return 0 },
    async ping() {},
    async close() {},
  })

  const stats = tools.find((t) => t.name === 'sql_stats')
  const pgStats = await stats.execute({ connection: 'pg' })
  assert.ok(pgQueries.some((q) => q.includes('pg_total_relation_size') && q.includes('schemaname')))
  assert.deepEqual(pgStats.tables, [
    { name: 'users', rowCount: 42, sizeBytes: 16384 },
    { name: 'analytics.events', rowCount: 1000, sizeBytes: 65536 },
  ])
  const pgRendered = stats.output.render({}, pgStats)[0].text
  assert.match(pgRendered, /analytics\.events: 1000 linhas, 64\.0 KB/)

  const myStats = await stats.execute({ connection: 'my' })
  assert.ok(myQueries.some((q) => q.includes("TABLE_TYPE = 'BASE TABLE'")))
  assert.deepEqual(myStats.tables, [{ name: 'orders', rowCount: 120, sizeBytes: 32768 }])
})

test('sql_stats: conexão inexistente dá orientação em português', async () => {
  const { tools } = makeTools()
  const stats = tools.find((t) => t.name === 'sql_stats')
  await assert.rejects(() => stats.execute({ connection: 'nope' }), /sql_list/)
})

test('sql_query format=csv: com cabeçalho e escape', async () => {
  const { tools, exec } = makeTools()
  await exec.execute({ sql: 'CREATE TABLE t (id INTEGER PRIMARY KEY, note TEXT)' })
  await exec.execute({ sql: "INSERT INTO t (note) VALUES ('he said \"hi\", ok'), ('line1\nline2')" })
  const query = tools.find((t) => t.name === 'sql_query')
  const value = await query.execute({ sql: 'SELECT id, note FROM t ORDER BY id', format: 'csv' })
  assert.equal(value.format, 'csv')
  const lines = value.formatted.split('\n')
  assert.equal(lines[0], 'id,note')
  assert.equal(lines[1], '1,"he said ""hi"", ok"')
  assert.match(lines[2], /^2,"line1/)
  const blocks = query.output.render({}, value)
  assert.match(blocks[0].text, /formato csv/)
})

test('sql_query format=json: parseável de volta para array de objetos', async () => {
  const { tools, exec } = makeTools()
  await exec.execute({ sql: 'CREATE TABLE t (id INTEGER PRIMARY KEY, note TEXT)' })
  await exec.execute({ sql: "INSERT INTO t (note) VALUES ('x')" })
  const query = tools.find((t) => t.name === 'sql_query')
  const value = await query.execute({ sql: 'SELECT id, note FROM t', format: 'json' })
  const parsed = JSON.parse(value.formatted)
  assert.deepEqual(parsed, [{ id: 1, note: 'x' }])
})

test('sql_query format=markdown: com cabeçalho Markdown, linha separadora e escape de pipe', async () => {
  const { tools, exec } = makeTools()
  await exec.execute({ sql: 'CREATE TABLE t (id INTEGER PRIMARY KEY, note TEXT)' })
  await exec.execute({ sql: "INSERT INTO t (note) VALUES ('a|b'), ('line1\nline2')" })
  const query = tools.find((t) => t.name === 'sql_query')
  const value = await query.execute({ sql: 'SELECT id, note FROM t ORDER BY id', format: 'markdown' })
  assert.equal(value.format, 'markdown')
  assert.equal(value.formatted, toMarkdownTable(['id', 'note'], [[1, 'a|b'], [2, 'line1\nline2']]))
  const blocks = query.output.render({}, value)
  assert.match(blocks[0].text, /formato markdown/)
  assert.ok(blocks[0].text.includes('| 1 | a\\|b |'))
})

test('sql_query no formato padrão não produz o campo formatted', async () => {
  const { tools, exec } = makeTools()
  await exec.execute({ sql: 'CREATE TABLE t (id INTEGER PRIMARY KEY)' })
  const query = tools.find((t) => t.name === 'sql_query')
  const value = await query.execute({ sql: 'SELECT * FROM t' })
  assert.equal(value.formatted, undefined)
})

test('toCsv com resultado vazio emite apenas o cabeçalho', () => {
  assert.equal(toCsv(['a', 'b'], []), 'a,b')
})

test('sql_health: com conexão saudável ok=true e resumo da configuração de segurança (incluindo estado de redactColumns e nº de regras)', async () => {
  const { tools } = makeTools()
  const health = tools.find((t) => t.name === 'sql_health')
  const value = await health.execute({})
  assert.equal(value.ok, true)
  assert.equal(value.connections[0].ok, true)
  assert.equal(value.readOnly, false)
  assert.equal(value.writeApproval, true)
  assert.equal(value.redactColumns, false)
  assert.equal(value.redactPatternCount, 0)
  assert.equal(typeof value.maxRows, 'number')
  const blocks = health.output.render({}, value)
  assert.match(blocks[0].text, /Autoteste do mcode-sql: normal/)
  assert.match(blocks[0].text, /Mascaramento de colunas sensíveis: desativado/)

  const redactedBuilt = buildSqlTools(resolveConfig({ redactColumns: true }), () => 'ask')
  const customRedactedBuilt = buildSqlTools(resolveConfig({ redactColumns: ['phone', '/^ssn$/i'] }), () => 'ask')
  try {
    const hDefault = redactedBuilt.tools.find((t) => t.name === 'sql_health')
    const vDefault = await hDefault.execute({})
    assert.equal(vDefault.redactColumns, true)
    assert.equal(vDefault.redactPatternCount, 12)
    assert.match(hDefault.output.render({}, vDefault)[0].text, /Mascaramento de colunas sensíveis: ativado \(12 regras\)/)

    const hCustom = customRedactedBuilt.tools.find((t) => t.name === 'sql_health')
    const vCustom = await hCustom.execute({})
    assert.equal(vCustom.redactColumns, true)
    assert.equal(vCustom.redactPatternCount, 2)
    assert.match(hCustom.output.render({}, vCustom)[0].text, /Mascaramento de colunas sensíveis: ativado \(2 regras\)/)
  } finally {
    for (const adapter of redactedBuilt.adapters.values()) await adapter.close()
    for (const adapter of customRedactedBuilt.adapters.values()) await adapter.close()
  }
})

test('sql_health: conexão ruim reporta ok=false com erro legível', async () => {
  const cfg = resolveConfig({ connections: [{ name: 'bad', engine: 'mysql', host: '127.0.0.1', port: 1, database: 'x', user: 'u', password: 'p' }], maxRows: 10, queryTimeoutMs: 5000, execTimeoutMs: 5000 })
  const { tools, adapters } = buildSqlTools(cfg)
  try {
    const health = tools.find((t) => t.name === 'sql_health')
    const value = await health.execute({})
    assert.equal(value.ok, false)
    assert.equal(value.connections[0].ok, false)
    assert.notEqual(value.connections[0].error, '')
  } finally {
    for (const adapter of adapters.values()) await adapter.close()
  }
})

test('pingAllConnections em paralelo: timeout/falha de uma conexão não bloqueia nem derruba as saudáveis, e exibe as marcas readOnly / ssl', async () => {
  const baseCfg = resolveConfig({
    connections: [
      { name: 'slow_dead', engine: 'postgres', host: '10.0.0.1', port: 5432, database: 'a', ssl: 'require', readOnly: true },
      { name: 'healthy_a', engine: 'sqlite', file: ':memory:' },
      { name: 'healthy_b', engine: 'sqlite', file: ':memory:', readOnly: true },
    ],
  })
  // Passa queryTimeoutMs curto para validar rápido o isolamento do timeout por conexão
  const { tools, adapters } = buildSqlTools({ ...baseCfg, queryTimeoutMs: 80 }, () => 'ask')
  const started = []
  adapters.set('slow_dead', {
    engine: 'postgres',
    async listTables() { return [] },
    async describeTable() { return [] },
    async query() { return { columns: [], rows: [] } },
    async exec() { return 0 },
    async ping(signal) {
      started.push('slow_dead')
      await new Promise((_resolve, reject) => {
        const onAbort = () => reject(signal.reason ?? new Error('aborted'))
        if (signal?.aborted) onAbort()
        else signal?.addEventListener('abort', onAbort, { once: true })
      })
    },
    async close() {},
  })
  adapters.set('healthy_a', {
    engine: 'sqlite',
    async listTables() { return [] },
    async describeTable() { return [] },
    async query() { return { columns: [], rows: [] } },
    async exec() { return 0 },
    async ping() {
      started.push('healthy_a')
      await new Promise((resolve) => setTimeout(resolve, 20))
    },
    async close() {},
  })
  adapters.set('healthy_b', {
    engine: 'sqlite',
    async listTables() { return [] },
    async describeTable() { return [] },
    async query() { return { columns: [], rows: [] } },
    async exec() { return 0 },
    async ping() {
      started.push('healthy_b')
      await new Promise((resolve) => setTimeout(resolve, 20))
    },
    async close() {},
  })

  try {
    const list = tools.find((t) => t.name === 'sql_list')
    const t0 = Date.now()
    const result = await list.execute({})
    const elapsed = Date.now() - t0
    assert.deepEqual(started, ['slow_dead', 'healthy_a', 'healthy_b'], 'todas as conexões devem começar a sondagem em paralelo imediatamente')
    assert.ok(elapsed < 400, 'timeouts concorrentes não podem somar em série, tempo real ' + elapsed + 'ms')

    const byName = Object.fromEntries(result.connections.map((c) => [c.name, c]))
    assert.equal(byName.slow_dead.ok, false)
    assert.equal(byName.slow_dead.readOnly, true)
    assert.equal(byName.slow_dead.ssl, true)
    assert.match(byName.slow_dead.error, /Tempo limite/)
    assert.equal(byName.healthy_a.ok, true)
    assert.equal(byName.healthy_a.readOnly, false)
    assert.equal(byName.healthy_b.ok, true)
    assert.equal(byName.healthy_b.readOnly, true)

    const rendered = list.output.render({}, result)[0].text
    assert.match(rendered, /slow_dead.*\[somente leitura, SSL\]/)
    assert.match(rendered, /healthy_b.*\[somente leitura\]/)

    // Cancelamento por signal externo ainda deve propagar imediatamente
    const controller = new AbortController()
    controller.abort(new Error('caller cancelled ping'))
    await assert.rejects(() => list.execute({}, { signal: controller.signal }), /caller cancelled ping/)
  } finally {
    for (const adapter of adapters.values()) await adapter.close()
  }
})

test('sql_list / sql_health: ssl=allow / disable não são marcados como [SSL]; prefer / require são marcados normalmente', async () => {
  const cfg = resolveConfig({
    connections: [
      { name: 'pg_allow', engine: 'postgres', database: 'a', ssl: 'allow' },
      { name: 'pg_disable', engine: 'postgres', database: 'b', ssl: 'disable' },
      { name: 'pg_prefer', engine: 'postgres', database: 'c', ssl: 'prefer' },
      { name: 'pg_require', engine: 'postgres', database: 'd', ssl: 'require' },
    ],
  })
  const { tools, adapters } = buildSqlTools(cfg, () => 'ask')
  const stub = {
    engine: 'postgres',
    async listTables() { return [] },
    async describeTable() { return [] },
    async query() { return { columns: [], rows: [] } },
    async exec() { return 0 },
    async ping() {},
    async close() {},
  }
  for (const c of cfg.connections) adapters.set(c.name, stub)
  try {
    const list = tools.find((t) => t.name === 'sql_list')
    const health = tools.find((t) => t.name === 'sql_health')
    const listRes = await list.execute({})
    const byName = Object.fromEntries(listRes.connections.map((c) => [c.name, c]))
    assert.equal(byName.pg_allow.ssl, undefined)
    assert.equal(byName.pg_disable.ssl, undefined)
    assert.equal(byName.pg_prefer.ssl, true)
    assert.equal(byName.pg_require.ssl, true)

    const listText = list.output.render({}, listRes)[0].text
    assert.doesNotMatch(listText, /pg_allow.*\[.*SSL.*\]/)
    assert.doesNotMatch(listText, /pg_disable.*\[.*SSL.*\]/)
    assert.match(listText, /pg_prefer.*\[SSL\]/)
    assert.match(listText, /pg_require.*\[SSL\]/)

    const healthRes = await health.execute({})
    const hByName = Object.fromEntries(healthRes.connections.map((c) => [c.name, c]))
    assert.equal(hByName.pg_allow.ssl, undefined)
    assert.equal(hByName.pg_prefer.ssl, true)
  } finally {
    for (const adapter of adapters.values()) await adapter.close()
  }
})
