import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSubprocessRunner } from '../lib/index.js'

test('createSubprocessRunner: o tempo limite dispara mesmo o AbortSignal', async () => {
  let observed
  let abortReject
  const done = new Promise((_resolve, reject) => { abortReject = reject })
  const spawn = (spec) => {
    observed = spec
    spec.signal.addEventListener('abort', () => abortReject(new Error('aborted by timeout')))
    return {
      done,
      collected: { stdout: { readFrom: () => ({ text: '' }) }, stderr: { readFrom: () => ({ text: '' }) } },
      terminate: () => {},
    }
  }
  const runner = createSubprocessRunner(spawn, 1000, 40)
  await assert.rejects(() => runner.run(['docker', 'ps']), /aborted by timeout/)
  assert.equal(observed.graceMs, 1000)
  assert.deepEqual(observed.argv, ['docker', 'ps'])
})

test('createSubprocessRunner: fim normal coleta stdout/stderr', async () => {
  const spawn = () => ({
    done: Promise.resolve({ exitCode: 0, signal: null }),
    collected: {
      stdout: { readFrom: () => ({ text: 'ok' }) },
      stderr: { readFrom: () => ({ text: 'warn' }) },
    },
    terminate: () => {},
  })
  const runner = createSubprocessRunner(spawn, 1000, 5000)
  const result = await runner.run(['docker', 'version'])
  assert.deepEqual(result, { exitCode: 0, signal: null, stdout: 'ok', stderr: 'warn' })
})

test('createSubprocessRunner: stdout/stderr truncado pelo host não volta como resultado completo', async () => {
  for (const stream of ['stdout', 'stderr']) {
    const spawn = () => ({
      done: Promise.resolve({ exitCode: 0, signal: null }),
      collected: {
        stdout: { readFrom: () => ({ text: stream === 'stdout' ? '{"ID":"tail"}' : '' , ...(stream === 'stdout' ? { lossy: true } : {}) }) },
        stderr: { readFrom: () => ({ text: stream === 'stderr' ? 'tail' : '', ...(stream === 'stderr' ? { lossy: true } : {}) }) },
      },
      terminate: () => {},
    })
    const runner = createSubprocessRunner(spawn, 1000, 5000)
    await assert.rejects(() => runner.run(['docker', 'ps']), new RegExp('excedeu 4 MiB.*' + stream))
  }
})

test('createSubprocessRunner: passa o sinal de cancelamento da chamada para o subprocess', async () => {
  const caller = new AbortController()
  let observed
  const spawn = (spec) => {
    observed = spec
    return {
      done: new Promise((_resolve, reject) => {
        spec.signal.addEventListener('abort', () => reject(spec.signal.reason), { once: true })
      }),
      collected: {},
      terminate: () => {},
    }
  }
  const runner = createSubprocessRunner(spawn, 1000, 5000)
  const pending = runner.run(['docker', 'ps'], { signal: caller.signal })
  caller.abort(new Error('cancelled by caller'))
  await assert.rejects(() => pending, /cancelled by caller/)
  assert.equal(observed.signal.aborted, true)
})
