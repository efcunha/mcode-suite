import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, Config, inject } from '../lib/index.js'

const kVolatileWrite = Symbol.for('cosmokit.volatile.write')

function makeFakeCtx() {
  const registered = []
  const listeners = {}
  const ctx = {
    get(name) { return name === 'approval' ? { config: { policy: 'ask' } } : undefined },
    tools: {
      register(definition, ...extra) {
        registered.push({ definition, extra })
        return () => {
          const index = registered.findIndex((item) => item.definition === definition)
          if (index >= 0) registered.splice(index, 1)
        }
      },
    },
    on(event, listener) {
      (listeners[event] ??= []).push(listener)
      return () => {
        const list = listeners[event]
        if (!list) return
        const idx = list.indexOf(listener)
        if (idx >= 0) list.splice(idx, 1)
      }
    },
  }
  return { ctx, registered, listeners }
}

test('inject declara tools', () => {
  assert.deepEqual(inject, ['tools'])
})

test('apply registra 6 ferramentas (assinatura oficial de register)', () => {
  const { ctx, registered } = makeFakeCtx()
  apply(ctx, {})
  assert.equal(registered.length, 6)
  assert.ok(registered.every((item) => item.extra.length === 0))
  assert.ok(registered.every((item) => !Object.hasOwn(item.definition, 'gate')))
})

test('sql_exec devolve ask via tools/pre-execute e as demais ferramentas seguem o waterfall', async () => {
  const { ctx, listeners } = makeFakeCtx()
  apply(ctx, {})
  const preExecute = listeners['tools/pre-execute'][0]
  let delegated = false
  const ask = await preExecute(
    { name: 'sql_exec', arguments: { sql: 'DELETE FROM users' } },
    async () => { delegated = true; return { kind: 'allow' } },
  )
  assert.equal(ask.kind, 'ask')
  assert.ok(ask.reason.includes('DELETE FROM users'))
  assert.ok(ask.reason.includes('Conexão de destino: default (sqlite @ :memory:)'))
  assert.equal(delegated, true)

  const allowed = await preExecute(
    { name: 'sql_query', arguments: { sql: 'SELECT 1' } },
    async () => { delegated = true; return { kind: 'allow' } },
  )
  assert.deepEqual(allowed, { kind: 'allow' })
  assert.equal(delegated, true)
})

test('com writeApproval=false o pre-execute continua registrado e repassa next; virar true a quente ativa o gate de aprovação na hora', async () => {
  const { ctx, listeners } = makeFakeCtx()
  const parsed = Config({ writeApproval: false })
  apply(ctx, parsed)

  assert.equal(listeners['tools/pre-execute']?.length, 1)
  const preExecute = listeners['tools/pre-execute'][0]

  let nextCalls = 0
  const passThrough = await preExecute(
    { name: 'sql_exec', arguments: { sql: 'DELETE FROM users' } },
    async () => { nextCalls += 1; return { kind: 'allow' } },
  )
  assert.deepEqual(passThrough, { kind: 'allow' })
  assert.equal(nextCalls, 1)

  // Atualiza writeApproval de false para true a quente pela referência viva volatile
  parsed.writeApproval[kVolatileWrite](true)
  const activated = await preExecute(
    { name: 'sql_exec', arguments: { sql: 'DELETE FROM users' } },
    async () => { nextCalls += 1; return { kind: 'allow' } },
  )
  assert.equal(activated.kind, 'ask')
  assert.ok(activated.reason.includes('DELETE FROM users'))
  assert.equal(nextCalls, 2)
})

test('o cartão de aprovação traz a conexão de destino e o motor, nunca vaza a senha e detecta o DROP TABLE após escape conforme a lexa do motor', async () => {
  const { ctx, listeners } = makeFakeCtx()
  const secret = 'SuperSecretPass_999!'
  apply(ctx, {
    connections: [
      { name: 'pg_prod', engine: 'postgres', host: 'db.internal', port: 5433, user: 'ops', password: secret, database: 'billing' },
      { name: 'my_prod', engine: 'mysql', host: 'my.internal', port: 3307, user: 'ops', password: secret, database: 'shop' },
    ],
  })
  const preExecute = listeners['tools/pre-execute'][0]

  // DROP TABLE depois de uma string de escape E'...' do PostgreSQL
  const pgAsk = await preExecute(
    { name: 'sql_exec', arguments: { connection: 'pg_prod', sql: "SELECT E'a\\'b'; DROP TABLE invoices; SELECT E'c'" } },
    async () => ({ kind: 'allow' }),
  )
  assert.equal(pgAsk.kind, 'ask')
  assert.ok(pgAsk.reason.includes('Conexão de destino: pg_prod (postgres @ db.internal:5433/billing)'))
  assert.match(pgAsk.reason, /DROP TABLE invoices/)
  assert.match(pgAsk.reason, /DROP×1/)
  assert.equal(pgAsk.reason.includes(secret), false, 'o cartão de aprovação não pode conter a senha')

  // DROP TABLE depois de uma string MySQL '...' com escape de barra invertida
  const myAsk = await preExecute(
    { name: 'sql_exec', arguments: { connection: 'my_prod', sql: "SELECT 'a\\'b'; DROP TABLE orders; SELECT 'c'" } },
    async () => ({ kind: 'allow' }),
  )
  assert.equal(myAsk.kind, 'ask')
  assert.ok(myAsk.reason.includes('Conexão de destino: my_prod (mysql @ my.internal:3307/shop)'))
  assert.match(myAsk.reason, /DROP TABLE orders/)
  assert.match(myAsk.reason, /DROP×1/)
  assert.equal(myAsk.reason.includes(secret), false, 'o cartão de aprovação não pode conter a senha')

  // Nome de conexão desconhecido é negado rápido no gate, sem gastar um diálogo manual de aprovação
  const unknownDeny = await preExecute(
    { name: 'sql_exec', arguments: { connection: 'ghost', sql: 'DELETE FROM t' } },
    async () => ({ kind: 'allow' }),
  )
  assert.equal(unknownDeny.kind, 'deny')
  assert.ok(unknownDeny.reason.includes('ghost'))
  assert.match(unknownDeny.reason, /nenhuma aprovação é necessária/)
  assert.match(unknownDeny.reason, /sql_list/)
})

test('o cartão de aprovação mostra os parâmetros vinculados (SQLite/MySQL usam [1]=..., PG usa $1=...) e os avisos de alto risco, tratando com segurança valores longos, quebras de linha e muitos parâmetros', async () => {
  const { ctx, listeners } = makeFakeCtx()
  apply(ctx, {
    connections: [
      { name: 'local', engine: 'sqlite', file: ':memory:' },
      { name: 'pg_prod', engine: 'postgres', host: 'db.internal', port: 5432, user: 'ops', database: 'billing' },
      { name: 'my_prod', engine: 'mysql', host: 'my.internal', port: 3306, user: 'ops', database: 'shop' },
    ],
  })
  const preExecute = listeners['tools/pre-execute'][0]

  // Exibição de parâmetros vinculados do SQLite + aviso de alto risco sem WHERE
  const sqliteAsk = await preExecute(
    {
      name: 'sql_exec',
      arguments: {
        connection: 'local',
        sql: 'UPDATE orders SET status = ?, amount = ? WHERE id = ?',
        params: ['paid', 42, 7],
      },
    },
    async () => ({ kind: 'allow' }),
  )
  assert.equal(sqliteAsk.kind, 'ask')
  const sqliteLines = sqliteAsk.reason.split('\n')
  assert.equal(sqliteLines[1], 'Conexão de destino: local (sqlite @ :memory:)')
  assert.equal(sqliteLines[2], 'Parâmetros vinculados (3): [1]="paid", [2]=42, [3]=7')
  assert.doesNotMatch(sqliteAsk.reason, /⚠️ Avisos de risco crítico:/)

  // MySQL usa [1]=... e exibe o aviso de alto risco de DROP TABLE
  const mysqlAsk = await preExecute(
    {
      name: 'sql_exec',
      arguments: {
        connection: 'my_prod',
        sql: 'DELETE FROM sessions; DROP TABLE legacy',
        params: ['line1\nline2', null],
      },
    },
    async () => ({ kind: 'allow' }),
  )
  assert.equal(mysqlAsk.kind, 'ask')
  assert.ok(mysqlAsk.reason.includes('Parâmetros vinculados (2): [1]="line1\\nline2", [2]=null'))
  assert.match(mysqlAsk.reason, /⚠️ Avisos de risco crítico:/)
  assert.match(mysqlAsk.reason, /DELETE sem condição WHERE/)
  assert.match(mysqlAsk.reason, /DROP TABLE/)

  // PostgreSQL usa $1=..., truncando valores acima de 120 caracteres e acima de 50 parâmetros
  const longVal = 'A'.repeat(200)
  const manyParams = [longVal, 42, ...Array.from({ length: 53 }, (_, i) => i)]
  const pgAsk = await preExecute(
    {
      name: 'sql_exec',
      arguments: {
        connection: 'pg_prod',
        sql: 'DELETE FROM users',
        params: manyParams,
      },
    },
    async () => ({ kind: 'allow' }),
  )
  assert.equal(pgAsk.kind, 'ask')
  const pgLines = pgAsk.reason.split('\n')
  assert.equal(pgLines[1], 'Conexão de destino: pg_prod (postgres @ db.internal:5432/billing)')
  assert.match(pgLines[2], /^Parâmetros vinculados \(55\): \$1="A{119}…, \$2=42,/)
  assert.match(pgLines[2], /…e mais 5 parâmetros$/)
  assert.match(pgAsk.reason, /⚠️ Avisos de risco crítico:/)
  assert.match(pgAsk.reason, /DELETE sem condição WHERE/)

  // Valores fora do JSON seguro (BigInt / undefined / referência circular / objeto de protótipo null / toString que lança) não quebram
  const cyclic = {}
  cyclic.self = cyclic
  const nullProtoBigInt = Object.assign(Object.create(null), { n: 1n })
  const nullProtoCyclic = Object.create(null)
  nullProtoCyclic.self = nullProtoCyclic
  const throwingToString = { toString() { throw new Error('boom') } }
  throwingToString.self = throwingToString
  const nullProtoUndefJson = Object.assign(Object.create(null), { toJSON() { return undefined } })
  const specialAsk = await preExecute(
    {
      name: 'sql_exec',
      arguments: {
        connection: 'pg_prod',
        sql: 'UPDATE items SET a = $1, b = $2, c = $3 WHERE id = 1',
        params: [12345678901234567890n, undefined, cyclic, nullProtoBigInt, nullProtoCyclic, throwingToString, nullProtoUndefJson],
      },
    },
    async () => ({ kind: 'allow' }),
  )
  assert.equal(specialAsk.kind, 'ask')
  assert.ok(specialAsk.reason.includes('$1=12345678901234567890'))
  assert.ok(specialAsk.reason.includes('$2=undefined'))
  assert.ok(specialAsk.reason.includes('$3=[object Object]'))
  assert.ok(specialAsk.reason.includes('$4=[object Object]'))
  assert.ok(specialAsk.reason.includes('$5=[object Object]'))
  assert.ok(specialAsk.reason.includes('$6=[object Object]'))
  assert.ok(specialAsk.reason.includes('$7=[object Object]'))
})

test('readOnly=true por conexão nega escrita no gate de aprovação e na execução do sql_exec, sem afetar a conexão gravável de mesma configuração', async () => {
  const { ctx, registered, listeners } = makeFakeCtx()
  apply(ctx, {
    connections: [
      { name: 'replica', engine: 'sqlite', file: ':memory:', readOnly: true },
      { name: 'primary', engine: 'sqlite', file: ':memory:' },
    ],
  })
  const preExecute = listeners['tools/pre-execute'][0]
  const execTool = registered.find((item) => item.definition.name === 'sql_exec').definition

  try {
    // Gate de pre-execute: replica nega, primary passa para ask
    const denied = await preExecute(
      { name: 'sql_exec', arguments: { connection: 'replica', sql: 'CREATE TABLE x (id INT)' } },
      async () => ({ kind: 'allow' }),
    )
    assert.equal(denied.kind, 'deny')
    assert.match(denied.reason, /replica/)
    assert.match(denied.reason, /readOnly=true/)

    const allowedAsk = await preExecute(
      { name: 'sql_exec', arguments: { connection: 'primary', sql: 'CREATE TABLE x (id INT)' } },
      async () => ({ kind: 'allow' }),
    )
    assert.equal(allowedAsk.kind, 'ask')
    assert.ok(allowedAsk.reason.includes('Conexão de destino: primary (sqlite @ :memory:)'))

    // sql_exec.execute: replica dá erro, primary escreve normalmente
    await assert.rejects(
      () => execTool.execute({ connection: 'replica', sql: 'CREATE TABLE x (id INT)' }),
      /replica.*readOnly=true/,
    )
    const ok = await execTool.execute({ connection: 'primary', sql: 'CREATE TABLE x (id INT)' })
    assert.equal(ok.connection, 'primary')
    assert.equal(ok.readOnly, false)
  } finally {
    for (const listener of listeners.dispose ?? []) listener()
  }
})

test('apply falha de forma explícita com configuração inválida, sem cair para o SQLite em memória', () => {
  const { ctx, registered, listeners } = makeFakeCtx()
  assert.throws(
    () => apply(ctx, { connections: [{ name: '', engine: 'sqlite' }] }),
    /Cada conexão em connections precisa do campo name/,
  )
  assert.equal(registered.length, 0)
  assert.deepEqual(listeners, {})
})

test('dispose remove todas as ferramentas e listeners', () => {
  const { ctx, registered, listeners } = makeFakeCtx()
  apply(ctx, {})
  assert.equal(registered.length, 6)
  assert.equal(listeners['tools/pre-execute'].length, 1)
  for (const listener of [...(listeners.dispose ?? [])]) listener()
  assert.equal(registered.length, 0)
  assert.equal(listeners['tools/pre-execute'].length, 0)
})
