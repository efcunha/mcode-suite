import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TaskExecutor, isRetryable } from '../lib/executor/task-executor.js'
import { RedisPluginError } from '../lib/types.js'

const baseConfig = {
  coreSize: 2,
  maxSize: 4,
  queueCapacity: 10,
  timeoutMs: 1000,
  rejectPolicy: 'abort',
  retry: { maxAttempts: 3, backoffMs: 1 },
}

function deferred() {
  let resolve
  const promise = new Promise((r) => { resolve = r })
  return { promise, resolve }
}

test('Executa tarefas em paralelo até o núcleo', async () => {
  const executor = new TaskExecutor(baseConfig)
  let running = 0
  let peak = 0
  const gate = deferred()
  const tasks = [0, 1, 2].map(() => executor.submit(async () => {
    running++
    peak = Math.max(peak, running)
    await gate.promise
    running--
    return 'ok'
  }))
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(peak, 2)
  gate.resolve()
  assert.deepEqual(await Promise.all(tasks), ['ok', 'ok', 'ok'])
  await executor.dispose()
})

test('A fila é usada quando o núcleo está ocupado', async () => {
  const executor = new TaskExecutor(baseConfig)
  const gate = deferred()
  const first = executor.submit(async () => { await gate.promise })
  const second = executor.submit(async () => { await gate.promise })
  const third = executor.submit(async () => { await gate.promise })
  await new Promise((r) => setTimeout(r, 5))
  // Com coreSize 2, as duas primeiras tarefas rodam e a terceira fica na fila.
  assert.equal(executor.metrics().queued, 1)
  gate.resolve()
  await Promise.all([first, second, third])
  assert.equal(executor.metrics().queued, 0)
  await executor.dispose()
})

test('Fila saturada aplica a política abort', async () => {
  const executor = new TaskExecutor({ ...baseConfig, coreSize: 1, maxSize: 1, queueCapacity: 1 })
  const gate = deferred()
  const running = [executor.submit(async () => { await gate.promise })]
  const queued = [executor.submit(async () => { await gate.promise })]
  await new Promise((r) => setTimeout(r, 5))
  await assert.rejects(
    executor.submit(async () => 'nunca roda'),
    (error) => error instanceof RedisPluginError && /fila do executor está saturada/.test(error.message),
  )
  gate.resolve()
  await Promise.all([...running, ...queued])
  assert.ok(executor.metrics().rejected >= 1)
  await executor.dispose()
})

test('Fila saturada aplica a política discardOldest', async () => {
  const executor = new TaskExecutor({ ...baseConfig, coreSize: 1, maxSize: 1, queueCapacity: 1, rejectPolicy: 'discardOldest' })
  const gate = deferred()
  const running = executor.submit(async () => { await gate.promise })
  await new Promise((r) => setTimeout(r, 5))
  const oldest = executor.submit(async () => 'velha')
  await new Promise((r) => setTimeout(r, 5))
  const newest = executor.submit(async () => 'nova')
  await assert.rejects(oldest, /fila saturada \(discardOldest\)/)
  gate.resolve()
  await running
  await newest
  await executor.dispose()
})

test('O tempo limite do executor aborta a tarefa e conta a ocorrência', async () => {
  const executor = new TaskExecutor({ ...baseConfig, timeoutMs: 20 })
  await assert.rejects(
    executor.submit(async () => new Promise(() => {})),
    (error) => error instanceof RedisPluginError && /estourou o tempo limite/.test(error.message),
  )
  assert.equal(executor.metrics().timedOut, 1)
  // A tarefa abandonada continua rodando; o descarte usa uma tolerância curta para não esperar.
  await executor.dispose(50)
})

test('Comandos idempotentes são repetidos em erro transitório', async () => {
  const executor = new TaskExecutor({ ...baseConfig, retry: { maxAttempts: 3, backoffMs: 1 } })
  let attempts = 0
  const result = await executor.submit(async () => {
    attempts++
    if (attempts < 3) throw new Error('ECONNRESET ao falar com o Redis')
    return 'ok'
  }, { retryable: true })
  assert.equal(result, 'ok')
  assert.equal(attempts, 3)
  assert.equal(executor.metrics().retried, 2)
  await executor.dispose()
})

test('Tarefas não idempotentes não são repetidas', async () => {
  const executor = new TaskExecutor({ ...baseConfig, retry: { maxAttempts: 3, backoffMs: 1 } })
  let attempts = 0
  await assert.rejects(executor.submit(async () => {
    attempts++
    throw new Error('ECONNRESET')
  }), /ECONNRESET/)
  assert.equal(attempts, 1)
  await executor.dispose()
})

test('Erros não transitórios não são repetidos', async () => {
  const executor = new TaskExecutor({ ...baseConfig, retry: { maxAttempts: 3, backoffMs: 1 } })
  let attempts = 0
  await assert.rejects(executor.submit(async () => {
    attempts++
    throw new Error('ERR valor inválido')
  }, { retryable: true }), /valor inválido/)
  assert.equal(attempts, 1)
  await executor.dispose()
})

test('Tarefas em lote preservam a ordem', async () => {
  const executor = new TaskExecutor(baseConfig)
  const results = await executor.submitBatch([1, 2, 3].map((n) => async () => n * 2))
  assert.deepEqual(results, [2, 4, 6])
  await executor.dispose()
})

test('Após o descarte, novas tarefas são recusadas', async () => {
  const executor = new TaskExecutor(baseConfig)
  await executor.dispose()
  await assert.rejects(executor.submit(async () => 1), /já foi encerrado/)
})

test('isRetryable reconhece erros transitórios do driver', () => {
  assert.equal(isRetryable(new Error('connect ECONNREFUSED 127.0.0.1:6379')), true)
  assert.equal(isRetryable(new Error('socket hang up')), true)
  assert.equal(isRetryable(new Error('ERR valor inválido')), false)
  assert.equal(isRetryable(new RedisPluginError('A operação no Redis estourou o tempo limite de 3ms.')), true)
})
