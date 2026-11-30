import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, inject } from '../lib/index.js'

function makeFakeCtx() {
  const registered = []
  const spawns = []
  const listeners = {}
  const ctx = {
    subprocess: {
      spawn(spec) {
        spawns.push(spec)
        return { done: Promise.resolve({ exitCode: 0, signal: null }), collected: {}, terminate() {} }
      },
    },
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
        const index = list.indexOf(listener)
        if (index >= 0) list.splice(index, 1)
      }
    },
  }
  return { ctx, registered, listeners }
}

test('inject declara subprocess e tools', () => {
  assert.deepEqual(inject, ['subprocess', 'tools'])
})

test('apply registra as 7 ferramentas', () => {
  const { ctx, registered } = makeFakeCtx()
  apply(ctx, {})
  assert.equal(registered.length, 7)
  assert.ok(registered.every((item) => item.extra.length === 0))
  assert.ok(registered.every((item) => !Object.hasOwn(item.definition, 'gate')))
})

test('docker_exec e o docker_manage destrutivo devolvem ask; as operações seguras seguem o waterfall', async () => {
  const { ctx, listeners } = makeFakeCtx()
  apply(ctx, {})
  const preExecute = listeners['tools/pre-execute'][0]
  let delegated = false
  const ask = await preExecute(
    { name: 'docker_exec', arguments: { container: 'web', command: 'ls -la' } },
    async () => { delegated = true; return { kind: 'allow' } },
  )
  assert.equal(ask.kind, 'ask')
  assert.ok(ask.reason.includes('web'))
  assert.ok(ask.reason.includes('ls -la'))
  assert.equal(delegated, true)

  const manageAsk = await preExecute(
    { name: 'docker_manage', arguments: { container: 'web', action: 'rm' } },
    async () => { delegated = true; return { kind: 'allow' } },
  )
  assert.equal(manageAsk.kind, 'ask')
  assert.ok(manageAsk.reason.includes('web'))
  assert.ok(manageAsk.reason.includes('rm'))

  delegated = false
  const startAllowed = await preExecute(
    { name: 'docker_manage', arguments: { container: 'web', action: 'start' } },
    async () => { delegated = true; return { kind: 'allow' } },
  )
  assert.deepEqual(startAllowed, { kind: 'allow' })
  assert.equal(delegated, true)

  delegated = false
  const allowed = await preExecute(
    { name: 'docker_ps', arguments: {} },
    async () => { delegated = true; return { kind: 'allow' } },
  )
  assert.deepEqual(allowed, { kind: 'allow' })
  assert.equal(delegated, true)
})

test('com as duas aprovações desligadas não registra política de pre-execute', () => {
  const { ctx, listeners } = makeFakeCtx()
  apply(ctx, { execApproval: false, manageApproval: false })
  assert.equal(listeners['tools/pre-execute'], undefined)
})

test('configuração inválida falha alto, sem voltar silenciosamente para o default', () => {
  const { ctx } = makeFakeCtx()
  assert.throws(() => apply(ctx, { timeoutMs: -1 }), /timeoutMs/)
})

test('dispose remove todas as ferramentas e desregistra o listener tools/pre-execute', () => {
  const { ctx, registered, listeners } = makeFakeCtx()
  apply(ctx, {})
  assert.equal(registered.length, 7)
  assert.equal(listeners['tools/pre-execute']?.length, 1)
  for (const listener of [...(listeners.dispose ?? [])]) listener()
  assert.equal(registered.length, 0)
  assert.equal(listeners['tools/pre-execute']?.length, 0)
})

test('ctx.effect na desinstalação limpa todas as ferramentas e o listener tools/pre-execute', () => {
  const { ctx, registered, listeners } = makeFakeCtx()
  const cleanups = []
  ctx.effect = (fn) => cleanups.push(fn())
  apply(ctx, {})
  assert.equal(registered.length, 7)
  assert.equal(listeners['tools/pre-execute']?.length, 1)
  for (const cleanup of cleanups) cleanup?.()
  assert.equal(registered.length, 0)
  assert.equal(listeners['tools/pre-execute']?.length, 0)
})
