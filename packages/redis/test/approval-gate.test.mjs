import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../lib/index.js'

/**
 * Contexto mínimo de host, com os listeners registrados pelo plugin capturados.
 *
 * `pool: { min: 0 }` evita que o plugin abra conexões reais com o Redis durante os testes: o gate
 * de aprovação não executa comandos, e conexões de verdade ficariam reconectando em segundo plano.
 */
function makeCtx({ approvalPolicy } = {}) {
  const active = new Set()
  const effects = []
  const listeners = new Map()
  const guards = []
  return {
    active,
    effects,
    listeners,
    guards,
    tools: {
      register(definition) {
        active.add(definition.name)
        return () => active.delete(definition.name)
      },
      // O guard do host é monotônico: roda depois do waterfall e não pode ser revertido.
      guard(guard) {
        guards.push(guard)
        return () => {
          const index = guards.indexOf(guard)
          if (index !== -1) guards.splice(index, 1)
        }
      },
    },
    on(event, listener) {
      const list = listeners.get(event) ?? []
      list.push(listener)
      listeners.set(event, list)
      return () => {
        const current = listeners.get(event) ?? []
        const index = current.indexOf(listener)
        if (index !== -1) current.splice(index, 1)
      }
    },
    effect(fn) {
      effects.push(fn())
    },
    inject() {
      return undefined
    },
    get(name) {
      if (name !== 'approval') return undefined
      return { config: { policy: approvalPolicy } }
    },
  }
}

const CONNECTION = { name: 'test' }

async function runGate(ctx, name, args = {}) {
  const listener = ctx.listeners.get('tools/pre-execute')[0]
  const downstream = { kind: 'allow' }
  const decision = await listener({ name, arguments: args }, async () => downstream)
  return decision
}

/** Executa o guard do host sobre uma chamada, como o pipeline faria. */
function runGuard(ctx, name, args = {}) {
  for (const guard of ctx.guards) {
    const reason = guard({ name, arguments: args })
    if (reason !== undefined && reason !== null) return { kind: 'deny', reason }
  }
  return { kind: 'allow' }
}

test('apply registra as treze ferramentas e as remove no descarte', async () => {
  const ctx = makeCtx()
  apply(ctx, { connections: [CONNECTION], pool: { min: 0 } })
  assert.equal(ctx.active.size, 13)
  for (const dispose of ctx.effects) await dispose?.()
  assert.equal(ctx.active.size, 0)
})

test('apply falha de forma explícita quando a configuração é inválida', () => {
  const ctx = makeCtx()
  assert.throws(() => apply(ctx, { pool: { max: 0 } }), /pool.max deve estar entre/)
  assert.equal(ctx.active.size, 0)
})

test('As ferramentas de leitura passam direto pelo gate', async () => {
  const ctx = makeCtx()
  apply(ctx, { connections: [CONNECTION], pool: { min: 0 } })
  const decision = await runGate(ctx, 'redis_get', { key: 'k' })
  assert.equal(decision.kind, 'allow')
})

test('A escrita pede aprovação por padrão', async () => {
  const ctx = makeCtx({ approvalPolicy: 'ask' })
  apply(ctx, { connections: [CONNECTION], pool: { min: 0 } })
  const decision = await runGate(ctx, 'redis_set', { key: 'k', value: 'v' })
  assert.equal(decision.kind, 'ask')
  assert.match(decision.reason, /requer confirmação/)
  assert.match(decision.reason, /Chave: k/)
  assert.match(decision.reason, /Valor: "v"/)
})

test('Com writeApproval desligado, a escrita passa direto', async () => {
  const ctx = makeCtx({ approvalPolicy: 'ask' })
  apply(ctx, { connections: [CONNECTION], pool: { min: 0 }, writeApproval: false })
  const decision = await runGate(ctx, 'redis_set', { key: 'k', value: 'v' })
  assert.equal(decision.kind, 'allow')
})

test('O modo somente leitura global bloqueia toda escrita', async () => {
  const ctx = makeCtx({ approvalPolicy: 'ask' })
  apply(ctx, { connections: [CONNECTION], pool: { min: 0 }, readOnly: true })
  for (const tool of ['redis_set', 'redis_hset', 'redis_incrby', 'redis_del', 'redis_lock']) {
    const decision = await runGate(ctx, tool, { key: 'k' })
    assert.equal(decision.kind, 'deny', tool)
    assert.match(decision.reason, /somente leitura/)
  }
})

test('A trava de somente leitura por conexão vale só para ela', async () => {
  const ctx = makeCtx({ approvalPolicy: 'ask' })
  apply(ctx, {
    connections: [
      { name: 'somente-leitura', readOnly: true },
      { name: 'livre' },
    ],
    pool: { min: 0 },
  })
  const blocked = await runGate(ctx, 'redis_set', { key: 'k', connection: 'somente-leitura' })
  assert.equal(blocked.kind, 'deny')
  assert.match(blocked.reason, /somente leitura/)
  const allowed = await runGate(ctx, 'redis_set', { key: 'k', connection: 'livre' })
  assert.equal(allowed.kind, 'ask')
})

test('A ferramenta destrutiva é recusada enquanto allowDestructive está desligado', async () => {
  const ctx = makeCtx({ approvalPolicy: 'ask' })
  apply(ctx, { connections: [CONNECTION], pool: { min: 0 } })
  const decision = await runGate(ctx, 'redis_del', { keys: ['k'] })
  assert.equal(decision.kind, 'deny')
  assert.match(decision.reason, /destrutiva/)
})

test('Com allowDestructive ligado, redis_del passa pela aprovação', async () => {
  const ctx = makeCtx({ approvalPolicy: 'ask' })
  apply(ctx, { connections: [CONNECTION], pool: { min: 0 }, tools: { allowDestructive: true } })
  const decision = await runGate(ctx, 'redis_del', { keys: ['k'] })
  assert.equal(decision.kind, 'ask')
  assert.match(decision.reason, /Chaves: k/)
})

test('As primitivas de lock seguem o modo somente leitura, mas não pedem aprovação', async () => {
  const ctx = makeCtx({ approvalPolicy: 'ask' })
  apply(ctx, { connections: [CONNECTION], pool: { min: 0 } })
  const decision = await runGate(ctx, 'redis_lock', { key: 'recurso' })
  assert.equal(decision.kind, 'allow')

  const readOnlyCtx = makeCtx({ approvalPolicy: 'ask' })
  apply(readOnlyCtx, { connections: [CONNECTION], pool: { min: 0 }, readOnly: true })
  const blocked = await runGate(readOnlyCtx, 'redis_lock', { key: 'recurso' })
  assert.equal(blocked.kind, 'deny')
})

test('Com a política de aprovação never, a escrita é recusada com explicação', async () => {
  const ctx = makeCtx({ approvalPolicy: 'never' })
  apply(ctx, { connections: [CONNECTION], pool: { min: 0 } })
  const decision = await runGate(ctx, 'redis_set', { key: 'k', value: 'v' })
  assert.equal(decision.kind, 'deny')
  assert.match(decision.reason, /política de aprovação/)
})

test('Um destino inexistente é recusado antes da aprovação', async () => {
  const ctx = makeCtx({ approvalPolicy: 'ask' })
  apply(ctx, { connections: [CONNECTION], pool: { min: 0 } })
  const decision = await runGate(ctx, 'redis_set', { key: 'k', connection: 'fantasma' })
  assert.equal(decision.kind, 'deny')
  assert.match(decision.reason, /Nenhuma conexão Redis chamada/)
})

test('Ferramentas de outras plugins atravessam o gate sem alteração', async () => {
  const ctx = makeCtx({ approvalPolicy: 'ask' })
  apply(ctx, { connections: [CONNECTION], pool: { min: 0 } })
  const decision = await runGate(ctx, 'sql_query', { sql: 'select 1' })
  assert.equal(decision.kind, 'allow')
})

test('O guard do host nega a escrita em modo somente leitura', () => {
  const ctx = makeCtx({ approvalPolicy: 'ask' })
  apply(ctx, { connections: [CONNECTION], pool: { min: 0 }, readOnly: true })
  const decision = runGuard(ctx, 'redis_set', { key: 'k', value: 'v' })
  assert.equal(decision.kind, 'deny')
  assert.match(decision.reason, /somente leitura/)
})

test('O guard do host nega a ferramenta destrutiva bloqueada', () => {
  const ctx = makeCtx({ approvalPolicy: 'ask' })
  apply(ctx, { connections: [CONNECTION], pool: { min: 0 } })
  const decision = runGuard(ctx, 'redis_del', { keys: ['k'] })
  assert.equal(decision.kind, 'deny')
  assert.match(decision.reason, /destrutiva/)
})

test('O guard do host nega a trava de somente leitura da conexão', () => {
  const ctx = makeCtx({ approvalPolicy: 'ask' })
  apply(ctx, { connections: [{ name: 'test', readOnly: true }], pool: { min: 0 } })
  const decision = runGuard(ctx, 'redis_set', { key: 'k', value: 'v' })
  assert.equal(decision.kind, 'deny')
  assert.match(decision.reason, /read-only/)
})

test('O guard do host libera a leitura e as ferramentas de outras plugins', () => {
  const ctx = makeCtx({ approvalPolicy: 'ask' })
  apply(ctx, { connections: [CONNECTION], pool: { min: 0 } })
  assert.equal(runGuard(ctx, 'redis_get', { key: 'k' }).kind, 'allow')
  assert.equal(runGuard(ctx, 'sql_query', { sql: 'select 1' }).kind, 'allow')
})

test('Com tools.enabled desligado, nenhuma ferramenta do plugin passa', async () => {
  const ctx = makeCtx({ approvalPolicy: 'ask' })
  apply(ctx, { connections: [CONNECTION], pool: { min: 0 }, tools: { enabled: false } })
  const guard = runGuard(ctx, 'redis_get', { key: 'k' })
  assert.equal(guard.kind, 'deny')
  assert.match(guard.reason, /tools.enabled/)
  const gate = await runGate(ctx, 'redis_get', { key: 'k' })
  assert.equal(gate.kind, 'deny')
})

test('Uma política de aprovação desconhecida não bloqueia a escrita', async () => {
  // O host pode expor a política numa forma que o plugin não conhece. Bloquear tudo por causa
  // disso deixaria o plugin sem escrita nenhuma; pedir a confirmação continua sendo seguro.
  const ctx = makeCtx({ approvalPolicy: undefined })
  apply(ctx, { connections: [CONNECTION], pool: { min: 0 } })
  const decision = await runGate(ctx, 'redis_set', { key: 'k', value: 'v' })
  assert.equal(decision.kind, 'ask')
})
