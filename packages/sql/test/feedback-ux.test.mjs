import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { annotateError, buildSqlTools, connectionErrorHint, resolveConfig } from '../lib/index.js'

const cleanups = []

function makeTools() {
  const dir = mkdtempSync(join(tmpdir(), 'mcode-sql-ux-'))
  const cfg = resolveConfig({ connections: [{ name: 'local', engine: 'sqlite', file: join(dir, 'ux.db') }], maxRows: 100 })
  const { tools, adapters } = buildSqlTools(cfg, () => 'ask')
  cleanups.push(async () => {
    for (const adapter of adapters.values()) await adapter.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return { tools, exec: tools.find((t) => t.name === 'sql_exec') }
}

after(async () => {
  while (cleanups.length > 0) {
    const fn = cleanups.pop()
    await fn()
  }
})

test('connectionErrorHint: erros comuns de conexão, TLS/SSL e timeout sempre dão um próximo passo', () => {
  assert.match(connectionErrorHint('connect ECONNREFUSED 127.0.0.1:5432'), /serviço de banco de dados está em execução/)
  assert.match(connectionErrorHint("Access denied for user 'root'@'localhost'"), /Falha de autenticação/)
  assert.match(connectionErrorHint('SQLITE_CANTOPEN: unable to open database file'), /caminho do arquivo/)
  assert.match(connectionErrorHint('relation "users" does not exist'), /sql_schema/)
  assert.match(connectionErrorHint('The server does not support SSL connections'), /ssl/i)
  assert.match(connectionErrorHint('self-signed certificate in certificate chain'), /ssl/i)
  assert.match(connectionErrorHint('no pg_hba.conf entry for host "1.2.3.4", user "u", database "d", no encryption'), /ssl/i)
  assert.match(connectionErrorHint('Connections using insecure transport are prohibited'), /ssl/i)
  assert.match(connectionErrorHint('ERR_TLS_CERT_ALTNAME_INVALID'), /ssl/i)
  assert.match(connectionErrorHint('The operation was aborted due to timeout'), /Tempo limite/)
  assert.match(connectionErrorHint('canceling statement due to statement timeout'), /Tempo limite/)
  assert.equal(connectionErrorHint('Something unrelated broke'), undefined)
})

test('annotateError: preserva o texto original e acrescenta só uma linha de próximo passo; se não reconhecer, devolve intacto', () => {
  const original = new Error('connect ECONNREFUSED 127.0.0.1:5432')
  const annotated = annotateError(original)
  assert.match(annotated.message, /ECONNREFUSED/)
  assert.match(annotated.message, /Próximo passo: /)
  // Reembrulhar não deve acrescentar uma segunda vez
  assert.equal(annotateError(annotated).message, annotated.message)
  const other = new Error('problema desconhecido')
  assert.equal(annotateError(other).message, 'problema desconhecido')
})

test('sql_schema: quando a tabela não existe, explica o motivo e não mente dizendo «nenhuma tabela»', async () => {
  const { tools, exec } = makeTools()
  await exec.execute({ sql: 'CREATE TABLE items (id INTEGER PRIMARY KEY)' })
  const schema = tools.find((t) => t.name === 'sql_schema')
  const missing = await schema.execute({ table: 'nope' })
  assert.deepEqual(missing.columns, [])
  const text = schema.output.render({}, missing)[0].text
  assert.doesNotMatch(text, /não tem tabelas de usuário/)
  assert.match(text, /Próximo passo: /)
  assert.match(text, /nope/)
  const tables = schema.output.render({}, await schema.execute({}))
  assert.match(tables[0].text, /items/)
})

test('sql_exec: com 0 linhas afetadas, lembra de conferir a condição e mostra durationMs na renderização', async () => {
  const { tools, exec } = makeTools()
  await exec.execute({ sql: 'CREATE TABLE items (id INTEGER PRIMARY KEY)' })
  const value = await exec.execute({ sql: 'UPDATE items SET id = 1 WHERE id = 999' })
  assert.equal(value.changes, 0)
  assert.equal(Number.isInteger(value.durationMs), true)
  const rendered = exec.output.render({}, value)[0].text
  assert.match(rendered, /0 linhas afetadas/)
  assert.match(rendered, /tempo \d+ms/)
  assert.match(rendered, /o WHERE não casou/)
})

test('sql_query: a renderização padrão em tabela Markdown mostra com clareza o tempo e o aviso de colunas mascaradas', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mcode-sql-ux-redact-'))
  const cfg = resolveConfig({
    connections: [{ name: 'local', engine: 'sqlite', file: join(dir, 'ux-r.db') }],
    redactColumns: true,
  })
  const { tools, adapters } = buildSqlTools(cfg, () => 'ask')
  cleanups.push(async () => {
    for (const adapter of adapters.values()) await adapter.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const execTool = tools.find((t) => t.name === 'sql_exec')
  const queryTool = tools.find((t) => t.name === 'sql_query')
  await execTool.execute({ sql: 'CREATE TABLE creds (id INTEGER PRIMARY KEY, api_token TEXT)' })
  await execTool.execute({ sql: "INSERT INTO creds (api_token) VALUES ('tok_live_secret')" })
  const res = await queryTool.execute({ sql: 'SELECT id, api_token FROM creds' })
  const text = queryTool.output.render({}, res)[0].text
  assert.match(text, /Consulta retornou 1 linhas, tempo \d+ms \(colunas mascaradas: api_token\)/)
  assert.match(text, /\| id \| api_token \|\n\| --- \| --- \|\n\| 1 \| \[REDACTED\] \|/)
  assert.equal(text.includes('tok_live_secret'), false)
})

test('sql_list / sql_health: renderização de conexão ruim traz o próximo passo', async () => {
  const cfg = resolveConfig({ connections: [{ name: 'bad', engine: 'mysql', host: '127.0.0.1', port: 1, database: 'x', user: 'u', password: 'p' }], maxRows: 10, queryTimeoutMs: 5000, execTimeoutMs: 5000 })
  const { tools, adapters } = buildSqlTools(cfg)
  try {
    const list = tools.find((t) => t.name === 'sql_list')
    const listText = list.output.render({}, await list.execute({}))[0].text
    assert.match(listText, /Próximo passo: /)
    assert.match(listText, /127\.0\.0\.1:1/)
    const health = tools.find((t) => t.name === 'sql_health')
    const healthText = health.output.render({}, await health.execute({}))[0].text
    assert.match(healthText, /problemas encontrados/)
    assert.match(healthText, /Próximo passo: /)
  } finally {
    for (const adapter of adapters.values()) await adapter.close()
  }
})
