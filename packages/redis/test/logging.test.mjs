import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createThrottledLogger } from '../lib/logging.js'
import { createConnectionFactory } from '../lib/connection/factory.js'
import { resolveConfig } from '../lib/config.js'
import { FakeRedis } from './fakes/fake-redis.mjs'

test('O logger limitado deixa passar a primeira ocorrência de cada mensagem', () => {
  const seen = []
  const logger = createThrottledLogger({
    info: (...args) => seen.push(['info', ...args]),
    warn: (...args) => seen.push(['warn', ...args]),
    error: (...args) => seen.push(['error', ...args]),
  }, 60_000)
  logger.error('falha A')
  logger.error('falha A')
  logger.error('falha B')
  logger.error('falha A')
  assert.deepEqual(seen, [
    ['error', 'falha A'],
    ['error', 'falha B'],
  ])
})

test('O logger limitado deixa passar a mensagem depois da janela', async () => {
  const seen = []
  const logger = createThrottledLogger({
    info: () => {},
    warn: () => {},
    error: (...args) => seen.push(args[0]),
  }, 20)
  logger.error('repetida')
  logger.error('repetida')
  assert.equal(seen.length, 1)
  await new Promise((resolve) => setTimeout(resolve, 30))
  logger.error('repetida')
  assert.equal(seen.length, 2)
})

test('O logger limitado mantém os níveis separados', () => {
  const seen = []
  const logger = createThrottledLogger({
    info: (...args) => seen.push(['info', ...args]),
    warn: (...args) => seen.push(['warn', ...args]),
    error: (...args) => seen.push(['error', ...args]),
  }, 60_000)
  logger.info('mensagem')
  logger.warn('mensagem')
  logger.error('mensagem')
  assert.equal(seen.length, 3)
})

test('Cada cliente recebe um listener de error, para não virar evento não tratado', () => {
  const cfg = resolveConfig({ connections: [{ name: 'test' }] }, {})
  const errors = []
  const factory = createConnectionFactory(cfg.connections[0], class extends FakeRedis {
    constructor(options = {}) { super(options) }
  }, { error: (...args) => errors.push(args[0]) }, 0)
  const client = factory.create()
  assert.equal(client.listeners.get('error').length, 1)
  client.failConnection('ECONNREFUSED 127.0.0.1:6379')
  assert.equal(errors.length, 1)
  assert.match(String(errors[0]), /erro de conexão com o Redis/)
})

test('A mesma falha de conexão não é registrada em rajada', () => {
  const cfg = resolveConfig({ connections: [{ name: 'test' }] }, {})
  const errors = []
  const factory = createConnectionFactory(cfg.connections[0], class extends FakeRedis {
    constructor(options = {}) { super(options) }
  }, { error: (...args) => errors.push(args[0]) }, 60_000)
  const client = factory.create()
  for (let i = 0; i < 20; i++) client.failConnection('ECONNREFUSED 127.0.0.1:6379')
  assert.equal(errors.length, 1)
  client.failConnection('ETIMEDOUT 10.0.0.1:6379')
  assert.equal(errors.length, 2)
})

test('Um cliente sem suporte a on não quebra a fábrica', () => {
  const cfg = resolveConfig({ connections: [{ name: 'test' }] }, {})
  class Bare {
    constructor() { this.status = 'ready' }
  }
  const factory = createConnectionFactory(cfg.connections[0], Bare)
  const client = factory.create()
  assert.ok(client instanceof Bare)
})
