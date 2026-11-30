import test from 'node:test'
import assert from 'node:assert/strict'
import { apply, buildSqlTools, Config, resolveConfig } from '../lib/index.js'

const kVolatileWrite = Symbol.for('cosmokit.volatile.write')

function host(policy, config = {}) {
  const listeners = new Map(), definitions = new Map()
  const ctx = {
    get: name => name === 'approval' && policy ? { config: { policy: 'ask' }, overrideOf: () => policy } : undefined,
    tools: { register: d => { definitions.set(d.name, d); return () => {} } },
    on: (event, fn) => { listeners.set(event, fn); return () => {} },
  }
  apply(ctx, config)
  return { gate: listeners.get('tools/pre-execute'), definitions, dispose: () => listeners.get('dispose')?.() }
}

test('SQL nega explicitamente sob política never/desconhecida, sem alegar que o usuário recusou; preserva a recusa do estágio seguinte', async () => {
  const exec = { name: 'sql_exec', arguments: { sql: 'DELETE FROM items' }, agent: { session: {} } }
  for (const policy of ['never', undefined]) {
    const { gate, dispose } = host(policy)
    try {
      const result = await gate(exec, async () => ({ kind: 'allow' }))
      assert.equal(result.kind, 'deny')
      assert.match(result.reason, policy === 'never' ? /never.*writeApproval=false/s : /Não foi possível ler a política de aprovação/)
      assert.doesNotMatch(result.reason, /user rejected/)
      const denied = { kind: 'deny', reason: 'Host file policy' }
      assert.equal(await gate(exec, async () => denied), denied)
    } finally {
      dispose()
    }
  }
})

test('SQL pergunta quando é permitido e readOnly nega; writeApproval=false repassa next e a ativação a quente passa a valer', async () => {
  const exec = { name: 'sql_exec', arguments: { sql: 'DELETE FROM items' }, agent: { session: {} } }
  const askHost = host('ask')
  const roHost = host('ask', { readOnly: true })
  const liveCfg = Config({ writeApproval: false })
  const offHost = host('never', liveCfg)
  try {
    assert.equal((await askHost.gate(exec, async () => ({ kind: 'allow' }))).kind, 'ask')
    assert.equal((await roHost.gate(exec, async () => ({ kind: 'allow' }))).kind, 'deny')
    // Com writeApproval=false o listener fica registrado e delega a next() sem negar
    assert.equal(typeof offHost.gate, 'function')
    assert.deepEqual(await offHost.gate(exec, async () => ({ kind: 'allow' })), { kind: 'allow' })
    // Depois que a atualização a quente vira true, a política never nega imediatamente
    liveCfg.writeApproval[kVolatileWrite](true)
    const afterToggle = await offHost.gate(exec, async () => ({ kind: 'allow' }))
    assert.equal(afterToggle.kind, 'deny')
    assert.match(afterToggle.reason, /never.*writeApproval=false/s)
  } finally {
    askHost.dispose()
    roHost.dispose()
    offHost.dispose()
  }
})

test('readOnly=true por conexão nega explicitamente no gate de aprovação; conexão gravável do mesmo grupo pergunta normalmente', async () => {
  const h = host('ask', {
    connections: [
      { name: 'ro_db', engine: 'sqlite', file: ':memory:', readOnly: true },
      { name: 'rw_db', engine: 'sqlite', file: ':memory:' },
    ],
  })
  try {
    const roDecision = await h.gate(
      { name: 'sql_exec', arguments: { connection: 'ro_db', sql: 'DELETE FROM t' } },
      async () => ({ kind: 'allow' }),
    )
    assert.equal(roDecision.kind, 'deny')
    assert.match(roDecision.reason, /ro_db/)

    const rwDecision = await h.gate(
      { name: 'sql_exec', arguments: { connection: 'rw_db', sql: 'DELETE FROM t' } },
      async () => ({ kind: 'allow' }),
    )
    assert.equal(rwDecision.kind, 'ask')
    assert.match(rwDecision.reason, /rw_db/)
  } finally {
    h.dispose()
  }
})

test('readOnly=true (global ou por conexão) nega sempre no gate de aprovação mesmo com writeApproval=false; conexão gravável continua repassando next', async () => {
  const globalRo = host('never', { readOnly: true, writeApproval: false })
  const mixed = host('never', {
    writeApproval: false,
    connections: [
      { name: 'ro_db', engine: 'sqlite', file: ':memory:', readOnly: true },
      { name: 'rw_db', engine: 'sqlite', file: ':memory:' },
    ],
  })
  try {
    const globalDenied = await globalRo.gate(
      { name: 'sql_exec', arguments: { sql: 'DELETE FROM items' } },
      async () => ({ kind: 'allow' }),
    )
    assert.equal(globalDenied.kind, 'deny')
    assert.match(globalDenied.reason, /readOnly=true/)

    const connDenied = await mixed.gate(
      { name: 'sql_exec', arguments: { connection: 'ro_db', sql: 'DELETE FROM items' } },
      async () => ({ kind: 'allow' }),
    )
    assert.equal(connDenied.kind, 'deny')
    assert.match(connDenied.reason, /ro_db/)

    const rwPass = await mixed.gate(
      { name: 'sql_exec', arguments: { connection: 'rw_db', sql: 'DELETE FROM items' } },
      async () => ({ kind: 'allow' }),
    )
    assert.deepEqual(rwPass, { kind: 'allow' })
  } finally {
    globalRo.dispose()
    mixed.dispose()
  }
})

test('SQL conecta mas a aprovação está indisponível: o autoteste não relata tudo normal', async () => {
  const { tools, adapters } = buildSqlTools(resolveConfig({}), () => 'never')
  try {
    const health = await tools.find(t => t.name === 'sql_health').execute({}, {})
    assert.equal(health.connections[0].ok, true)
    assert.equal(health.ok, false)
    assert.equal(health.writeApprovalReady, false)
    assert.match(health.writeApprovalDetail, /never.*writeApproval=false/)
  } finally { for (const adapter of adapters.values()) await adapter.close() }
})

test('sql_health: todas as conexões com readOnly=true por conexão e readOnly global=false ainda reportam ok=true sob a política never', async () => {
  const cfg = resolveConfig({
    readOnly: false,
    writeApproval: true,
    connections: [
      { name: 'ro_a', engine: 'sqlite', file: ':memory:', readOnly: true },
      { name: 'ro_b', engine: 'sqlite', file: ':memory:', readOnly: true },
    ],
  })
  const { tools, adapters } = buildSqlTools(cfg, () => 'never')
  try {
    const healthTool = tools.find(t => t.name === 'sql_health')
    const health = await healthTool.execute({}, {})
    assert.equal(health.ok, true)
    assert.equal(health.readOnly, false)
    assert.equal(health.writeApprovalReady, true)
    assert.equal(health.writeApprovalDetail, 'todas as conexões estão somente leitura, escrita não permitida')
    const rendered = healthTool.output.render({}, health)[0].text
    assert.match(rendered, /Autoteste do mcode-sql: normal/)
    assert.match(rendered, /todas as conexões estão somente leitura, escrita não permitida/)
    assert.match(rendered, /todas as conexões estão configuradas como somente leitura/)
    assert.doesNotMatch(rendered, /não é possível confirmar a aprovação de escrita agora/)
  } finally {
    for (const adapter of adapters.values()) await adapter.close()
  }
})

test('sql_health: readOnly=true global e conexões apenas parcialmente somente leitura (mista, com gravável) são distinguidos corretamente', async () => {
  const globalRo = buildSqlTools(resolveConfig({ readOnly: true }), () => 'never')
  const mixed = buildSqlTools(resolveConfig({
    readOnly: false,
    connections: [
      { name: 'ro_a', engine: 'sqlite', file: ':memory:', readOnly: true },
      { name: 'rw_b', engine: 'sqlite', file: ':memory:' },
    ],
  }), () => 'never')
  try {
    const roHealth = await globalRo.tools.find(t => t.name === 'sql_health').execute({}, {})
    assert.equal(roHealth.ok, true)
    assert.equal(roHealth.writeApprovalReady, true)
    assert.equal(roHealth.writeApprovalDetail, 'configuração global somente leitura, escrita não permitida')

    const mixedHealth = await mixed.tools.find(t => t.name === 'sql_health').execute({}, {})
    assert.equal(mixedHealth.ok, false)
    assert.equal(mixedHealth.writeApprovalReady, false)
    assert.match(mixedHealth.writeApprovalDetail, /never.*writeApproval=false/)
  } finally {
    for (const adapter of globalRo.adapters.values()) await adapter.close()
    for (const adapter of mixed.adapters.values()) await adapter.close()
  }
})
