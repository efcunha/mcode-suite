import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, Config, liveConfig, resolveConfig } from '../lib/index.js'
import { buildRedisTools } from '../lib/tools.js'
import { RedisRegistry } from '../lib/registry.js'
import { FakeRedis } from './fakes/fake-redis.mjs'

// ---------- Espelho do validador de JSON Schema do @deepseek-ai/dsh-tools ----------

const SCALAR_JSON_SCHEMA_TYPES = new Set([
  'object',
  'array',
  'string',
  'number',
  'integer',
  'boolean',
  'null',
])

const CONSTRAINT_KEYWORDS = new Set([
  'type',
  'oneOf',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'enum',
  'const',
])

const ANNOTATION_KEYWORDS = new Set([
  'description',
  'title',
  'default',
  'examples',
])

const ALLOWED_KEYWORDS = new Set([
  ...CONSTRAINT_KEYWORDS,
  ...ANNOTATION_KEYWORDS,
])

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function unsupportedSchema(message) {
  const error = new Error(message)
  error.code = 'UNSUPPORTED_SCHEMA'
  return error
}

function assertJsonSchema(schema, path) {
  if (!isPlainObject(schema)) {
    throw unsupportedSchema(`${path}: schema must be a plain object`)
  }
  for (const key of Object.keys(schema)) {
    if (!ALLOWED_KEYWORDS.has(key)) {
      throw unsupportedSchema(`${path}: unsupported JSON Schema keyword "${key}"`)
    }
  }
  if (Object.hasOwn(schema, 'description') && typeof schema.description !== 'string') {
    throw unsupportedSchema(`${path}.description: must be a string`)
  }
  if (Object.hasOwn(schema, 'title') && typeof schema.title !== 'string') {
    throw unsupportedSchema(`${path}.title: must be a string`)
  }
  if (Object.hasOwn(schema, 'examples') && !Array.isArray(schema.examples)) {
    throw unsupportedSchema(`${path}.examples: must be an array`)
  }

  if (Object.hasOwn(schema, 'oneOf')) {
    if (!Array.isArray(schema.oneOf) || schema.oneOf.length === 0) {
      throw unsupportedSchema(`${path}: oneOf must be a non-empty array`)
    }
    for (const key of Object.keys(schema)) {
      if (key !== 'oneOf' && CONSTRAINT_KEYWORDS.has(key)) {
        throw unsupportedSchema(`${path}: oneOf cannot be combined with sibling constraint keyword "${key}"`)
      }
    }
    schema.oneOf.forEach((branch, index) => {
      assertJsonSchema(branch, `${path}.oneOf[${index}]`)
    })
    return
  }

  if (Object.hasOwn(schema, 'type')) {
    if (typeof schema.type !== 'string' || !SCALAR_JSON_SCHEMA_TYPES.has(schema.type)) {
      throw unsupportedSchema(`${path}: type must be a single scalar type string, got ${JSON.stringify(schema.type)}`)
    }
  }

  if (Object.hasOwn(schema, 'enum')) {
    if (!Array.isArray(schema.enum) || schema.enum.length === 0) {
      throw unsupportedSchema(`${path}: enum must be a non-empty array`)
    }
  }

  if (Object.hasOwn(schema, 'properties')) {
    if (Object.hasOwn(schema, 'type') && schema.type !== 'object') {
      throw unsupportedSchema(`${path}.properties: requires type "object"`)
    }
    if (!isPlainObject(schema.properties)) {
      throw unsupportedSchema(`${path}.properties: must be a plain object`)
    }
    for (const [propKey, propSchema] of Object.entries(schema.properties)) {
      assertJsonSchema(propSchema, `${path}.properties.${propKey}`)
    }
  }

  if (Object.hasOwn(schema, 'required')) {
    if (Object.hasOwn(schema, 'type') && schema.type !== 'object') {
      throw unsupportedSchema(`${path}.required: requires type "object"`)
    }
    if (!Array.isArray(schema.required)) {
      throw unsupportedSchema(`${path}.required: must be an array of strings`)
    }
    const seen = new Set()
    for (const item of schema.required) {
      if (typeof item !== 'string' || item === '') {
        throw unsupportedSchema(`${path}.required: entries must be non-empty strings`)
      }
      if (seen.has(item)) {
        throw unsupportedSchema(`${path}.required: duplicate key "${item}"`)
      }
      seen.add(item)
    }
  }

  if (Object.hasOwn(schema, 'additionalProperties')) {
    if (Object.hasOwn(schema, 'type') && schema.type !== 'object') {
      throw unsupportedSchema(`${path}.additionalProperties: requires type "object"`)
    }
    if (typeof schema.additionalProperties !== 'boolean' && !isPlainObject(schema.additionalProperties)) {
      throw unsupportedSchema(`${path}.additionalProperties: must be a boolean or a schema`)
    }
    if (isPlainObject(schema.additionalProperties)) {
      assertJsonSchema(schema.additionalProperties, `${path}.additionalProperties`)
    }
  }

  if (Object.hasOwn(schema, 'items')) {
    if (Object.hasOwn(schema, 'type') && schema.type !== 'array') {
      throw unsupportedSchema(`${path}.items: requires type "array"`)
    }
    if (!isPlainObject(schema.items)) {
      throw unsupportedSchema(`${path}.items: must be a plain object`)
    }
    assertJsonSchema(schema.items, `${path}.items`)
  }

  if (Object.hasOwn(schema, 'const')) {
    // Nada a validar além da presença.
  }
}

function assertObjectJsonSchema(schema, label = 'schema') {
  assertJsonSchema(schema, label)
  if (schema.type !== 'object') {
    throw unsupportedSchema(`${label}: root schema must declare type "object", got ${JSON.stringify(schema.type)}`)
  }
}

function matchesScalarType(value, type) {
  switch (type) {
    case 'object': return isPlainObject(value)
    case 'array': return Array.isArray(value)
    case 'string': return typeof value === 'string'
    case 'number': return typeof value === 'number' && Number.isFinite(value)
    case 'integer': return Number.isInteger(value)
    case 'boolean': return typeof value === 'boolean'
    case 'null': return value === null
    default: return false
  }
}

function deepEqualJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b)
}

function validateJsonSchemaValue(value, schema, path = '$') {
  const errors = []
  if (!isPlainObject(schema)) return errors
  if (Object.hasOwn(schema, 'oneOf')) {
    const matches = schema.oneOf.filter((branch) => validateJsonSchemaValue(value, branch, path).length === 0).length
    if (matches !== 1) {
      errors.push(`${path}: expected value ${JSON.stringify(value)} to match exactly 1 oneOf branch, matched ${matches}`)
    }
    return errors
  }
  if (Object.hasOwn(schema, 'const') && !deepEqualJson(value, schema.const)) {
    errors.push(`${path}: expected const ${JSON.stringify(schema.const)}, got ${JSON.stringify(value)}`)
  }
  if (Object.hasOwn(schema, 'enum') && !schema.enum.some((entry) => deepEqualJson(entry, value))) {
    errors.push(`${path}: expected one of ${JSON.stringify(schema.enum)}, got ${JSON.stringify(value)}`)
  }
  if (Object.hasOwn(schema, 'type') && !matchesScalarType(value, schema.type)) {
    errors.push(`${path}: expected ${schema.type}, got ${value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value}`)
    return errors
  }
  if (isPlainObject(value)) {
    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (!Object.hasOwn(value, reqKey) || value[reqKey] === undefined) {
          errors.push(`${path}: missing required property "${reqKey}"`)
        }
      }
    }
    const properties = isPlainObject(schema.properties) ? schema.properties : {}
    for (const [key, propValue] of Object.entries(value)) {
      if (Object.hasOwn(properties, key)) {
        errors.push(...validateJsonSchemaValue(propValue, properties[key], `${path}.${key}`))
      } else if (schema.additionalProperties === false) {
        errors.push(`${path}: unexpected additional property "${key}"`)
      } else if (isPlainObject(schema.additionalProperties)) {
        errors.push(...validateJsonSchemaValue(propValue, schema.additionalProperties, `${path}.${key}`))
      }
    }
  } else if (Array.isArray(value)) {
    if (isPlainObject(schema.items)) {
      value.forEach((item, index) => {
        errors.push(...validateJsonSchemaValue(item, schema.items, `${path}[${index}]`))
      })
    }
  }
  return errors
}

function assertValidJsonSchemaValue(value, schema, label) {
  const errors = validateJsonSchemaValue(value, schema)
  assert.deepEqual(errors, [], `${label} failed output/input schema validation:\n${errors.join('\n')}`)
}

// ---------- Contexto de host de mentira ----------

function createMockHostContext() {
  const tools = []
  const disposers = []
  const ctx = {
    get(name) {
      return name === 'approval' ? { config: { policy: 'ask' } } : undefined
    },
    tools: {
      register(def) {
        assertObjectJsonSchema(def.parameters, `${def.name}.parameters`)
        assertObjectJsonSchema(def.output.schema, `${def.name}.output.schema`)
        tools.push(def)
        return () => {}
      },
    },
    on() {
      return () => {}
    },
    effect(fn) {
      const cleanup = fn()
      if (typeof cleanup === 'function') disposers.push(cleanup)
    },
    async dispose() {
      for (const cleanup of disposers.splice(0)) await cleanup()
    },
    registeredTools: tools,
  }
  return ctx
}

// ---------- Testes ----------

test('O validador espelho do host pega as armadilhas de UNSUPPORTED_SCHEMA', () => {
  assert.throws(
    () => assertJsonSchema({ type: 'object', properties: { limit: { type: 'integer', minimum: 1 } } }, 'limit'),
    (err) => err.code === 'UNSUPPORTED_SCHEMA' && /minimum/.test(err.message),
  )
  assert.throws(
    () => assertJsonSchema({ type: 'object', properties: { limit: { type: 'integer', maximum: 100 } } }, 'limit'),
    (err) => err.code === 'UNSUPPORTED_SCHEMA' && /maximum/.test(err.message),
  )
  assert.throws(
    () => assertJsonSchema({ type: 'object', properties: { comment: { type: ['string', 'null'] } } }, 'comment'),
    (err) => err.code === 'UNSUPPORTED_SCHEMA' && /scalar type/.test(err.message),
  )
  assert.throws(
    () => assertObjectJsonSchema({ type: 'array', items: { type: 'string' } }, 'root'),
    (err) => err.code === 'UNSUPPORTED_SCHEMA' && /root schema/.test(err.message),
  )
})

test('As treze ferramentas passam no validador estrito do host', async () => {
  const ctx = createMockHostContext()
  try {
    apply(ctx, Config({ connections: [{ name: 'test' }], pool: { min: 0 } }))
    assert.equal(ctx.registeredTools.length, 13)
    for (const tool of ctx.registeredTools) {
      assertObjectJsonSchema(tool.parameters, `${tool.name}.parameters`)
      assertObjectJsonSchema(tool.output.schema, `${tool.name}.output.schema`)
    }
    const redisScan = ctx.registeredTools.find((t) => t.name === 'redis_scan')
    assert.equal(Object.hasOwn(redisScan.parameters.properties.limit, 'minimum'), false)
    assert.equal(Object.hasOwn(redisScan.parameters.properties.limit, 'maximum'), false)
    assert.equal(redisScan.parameters.properties.match.type, 'string')
    // O limite é um inteiro: a validação em tempo de execução exige um inteiro ≥ 1.
    assert.equal(redisScan.parameters.properties.limit.type, 'integer')
  } finally {
    await ctx.dispose()
  }
})

test('A saída de cada ferramenta conforms ao próprio output.schema, contra um Redis em memória', async () => {
  const cfg = resolveConfig({ connections: [{ name: 'test' }], pool: { min: 0 } }, {})
  const store = new Map()
  const clientCtor = class SharedFakeRedis extends FakeRedis {
    constructor(options = {}) {
      super({ ...options, __store: store })
    }
  }
  const registry = new RedisRegistry({ clientCtor })
  registry.sync(cfg)
  const tools = buildRedisTools(registry, () => cfg)
  const byName = new Map(tools.map((tool) => [tool.name, tool]))

  const runAndValidate = async (tool, args, label) => {
    assertValidJsonSchemaValue(args, tool.parameters, `${label} args`)
    const result = await tool.execute(args, {})
    assertValidJsonSchemaValue(result, tool.output.schema, `${label} output`)
    assert.deepEqual(JSON.parse(JSON.stringify(result)), result, `${label} output must be JSON-serializable`)
    const blocks = tool.output.render(args, result)
    assert.ok(
      Array.isArray(blocks) && blocks.length > 0 && typeof blocks[0].text === 'string' && blocks[0].text.length > 0,
      `${label} render`,
    )
    return result
  }

  await runAndValidate(byName.get('redis_list'), {}, 'redis_list')
  await runAndValidate(byName.get('redis_set'), { key: 'usuario:1', value: '{"nome":"ada"}' }, 'redis_set')
  await runAndValidate(byName.get('redis_set'), { key: 'contador', value: '10', ttlSeconds: 60 }, 'redis_set ttl')
  await runAndValidate(byName.get('redis_get'), { key: 'usuario:1' }, 'redis_get')
  await runAndValidate(byName.get('redis_exists'), { key: 'usuario:1' }, 'redis_exists')
  await runAndValidate(byName.get('redis_ttl'), { key: 'contador' }, 'redis_ttl')
  await runAndValidate(byName.get('redis_type'), { key: 'usuario:1' }, 'redis_type')
  await runAndValidate(byName.get('redis_scan'), { match: 'usuario:*' }, 'redis_scan')
  await runAndValidate(byName.get('redis_hset'), { key: 'perfil:1', field: 'nome', value: 'ada' }, 'redis_hset')
  await runAndValidate(byName.get('redis_hgetall'), { key: 'perfil:1' }, 'redis_hgetall')
  await runAndValidate(byName.get('redis_incrby'), { key: 'contador', amount: 2 }, 'redis_incrby')
  const locked = await runAndValidate(byName.get('redis_lock'), { key: 'recurso', ttlSeconds: 30 }, 'redis_lock')
  await runAndValidate(byName.get('redis_unlock'), { key: 'recurso', token: locked.token }, 'redis_unlock')
  await runAndValidate(byName.get('redis_del'), { keys: ['usuario:1'] }, 'redis_del')

  await registry.dispose()
})

test('A serialização do Config é compatível com o host e não declara step', () => {
  const serialized = JSON.parse(JSON.stringify(Config))
  assert.equal(typeof serialized.uid, 'number')
  assert.ok(isPlainObject(serialized.refs))

  for (const [uid, node] of Object.entries(serialized.refs)) {
    const meta = node?.meta ?? {}
    assert.equal(
      meta.step,
      undefined,
      `Config schema node uid=${uid} (type=${node?.type}) should not declare schemastery step`,
    )
  }

  const fromEmpty = Config({})
  assert.equal(fromEmpty.maxKeys.get(), 500)
  assert.equal(fromEmpty.readOnly.get(), false)
  assert.equal(fromEmpty.writeApproval.get(), true)
  assert.deepEqual(fromEmpty.connections.get(), [])
  assert.equal(fromEmpty.tools.get().allowDestructive, false)
  assert.equal(fromEmpty.pool.get().max, 16)

  const fromPatch = Config({ maxKeys: 500, pool: { min: 2, max: 16 } })
  assert.equal(fromPatch.maxKeys.get(), 500)
  assert.equal(fromPatch.pool.get().min, 2)

  const fromCustom = Config({
    maxKeys: 50,
    readOnly: true,
    connections: [{ name: 'cache', host: 'redis.internal', port: 6380, db: 2 }],
  })
  assert.equal(fromCustom.maxKeys.get(), 50)
  assert.equal(fromCustom.readOnly.get(), true)
  assert.equal(fromCustom.connections.get()[0].port, 6380)

  const stdEmpty = Config['~standard'].validate({})
  assert.equal('issues' in stdEmpty, false)
  assert.equal(stdEmpty.value.maxKeys.get(), 500)

  const stdPatch = Config['~standard'].validate({ maxKeys: 500 })
  assert.equal('issues' in stdPatch, false)
  assert.equal(stdPatch.value.maxKeys.get(), 500)
})

test('A URI e a senha são marcadas como secret do host; os valores de runtime preservam a semântica', () => {
  const serialized = JSON.parse(JSON.stringify(Config))
  const connections = serialized.refs[serialized.refs[serialized.uid].dict.connections]
  const row = serialized.refs[connections.inner]
  assert.equal(serialized.refs[row.dict.url].meta.role, 'secret')
  assert.equal(serialized.refs[row.dict.password].meta.role, 'secret')

  const url = 'redis://alice:P%40ss%3Aword@cache.internal:6380/2'
  const config = liveConfig(Config({ connections: [{ name: 'uri', url }] }))
  assert.equal(config.connections[0].url, url)
  const resolved = resolveConfig(config, {}).connections[0]
  assert.equal(resolved.password, 'P@ss:word')
  assert.equal(resolved.host, 'cache.internal')
  assert.equal(resolved.port, 6380)
  assert.equal(resolved.db, 2)
})
