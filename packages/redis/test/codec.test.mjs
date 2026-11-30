import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCodec, PrefixedKeySerializer, JsonValueSerializer, StringValueSerializer, RawValueSerializer } from '../lib/codec/index.js'

test('O prefixo de namespace é aplicado e removido das chaves', () => {
  const keys = new PrefixedKeySerializer('cache:')
  assert.equal(keys.serialize('usuario:1'), 'cache:usuario:1')
  assert.equal(keys.deserialize('cache:usuario:1'), 'usuario:1')
  assert.equal(keys.deserialize('outro:1'), 'outro:1')
  assert.equal(keys.serializePattern('usuario:*'), 'cache:usuario:*')
})

test('Sem prefixo, a chave passa intacta', () => {
  const keys = new PrefixedKeySerializer('')
  assert.equal(keys.serialize('a'), 'a')
  assert.equal(keys.deserialize('a'), 'a')
  assert.equal(keys.serializePattern('a*'), 'a*')
})

test('Codec JSON faz round-trip de objetos, arrays e números', () => {
  const codec = createCodec({ value: 'json', typeHint: false })
  const value = { nome: 'ada', idade: 36, tags: ['a', 'b'] }
  const raw = codec.values.serialize(value)
  assert.deepEqual(JSON.parse(raw), value)
  assert.deepEqual(codec.values.deserialize(raw), value)
})

test('Codec JSON sem dica de tipo não preserva Date', () => {
  const codec = createCodec({ value: 'json', typeHint: false })
  const raw = codec.values.serialize({ quando: new Date('2026-01-02T03:04:05.000Z') })
  assert.deepEqual(codec.values.deserialize(raw), { quando: '2026-01-02T03:04:05.000Z' })
})

test('Codec JSON com dica de tipo preserva Date, Map, Set e Buffer', () => {
  const codec = createCodec({ value: 'json', typeHint: true })
  const original = {
    quando: new Date('2026-01-02T03:04:05.000Z'),
    mapa: new Map([['a', 1]]),
    conjunto: new Set(['x', 'y']),
    binario: Buffer.from('ola'),
  }
  const restored = codec.values.deserialize(codec.values.serialize(original))
  assert.ok(restored.quando instanceof Date)
  assert.equal(restored.quando.toISOString(), '2026-01-02T03:04:05.000Z')
  assert.ok(restored.mapa instanceof Map)
  assert.equal(restored.mapa.get('a'), 1)
  assert.ok(restored.conjunto instanceof Set)
  assert.equal(restored.conjunto.size, 2)
  assert.ok(Buffer.isBuffer(restored.binario))
  assert.equal(restored.binario.toString('utf8'), 'ola')
})

test('Codec JSON devolve o texto bruto quando o conteúdo não é JSON', () => {
  const codec = createCodec({ value: 'json', typeHint: false })
  assert.equal(codec.values.deserialize('texto solto'), 'texto solto')
  assert.equal(codec.values.deserialize(''), null)
  assert.equal(codec.values.deserialize(null), null)
})

test('Serializador de texto não faz parsing', () => {
  const codec = createCodec({ value: 'string', typeHint: false })
  assert.equal(codec.values.serialize('{"a":1}'), '{"a":1}')
  assert.equal(codec.values.deserialize('{"a":1}'), '{"a":1}')
})

test('Serializador binário aceita Buffer, Uint8Array e string', () => {
  const codec = createCodec({ value: 'raw', typeHint: false })
  const buffer = codec.values.serialize(Buffer.from('abc'))
  assert.ok(Buffer.isBuffer(buffer))
  assert.equal(buffer.toString('utf8'), 'abc')
  assert.ok(Buffer.isBuffer(codec.values.serialize(new Uint8Array([1, 2]))))
  assert.equal(codec.values.serialize('texto').toString('utf8'), 'texto')
  assert.throws(() => codec.values.serialize(42), /aceita apenas Buffer, Uint8Array ou string/)
})

test('Serializador de texto recusa null e undefined', () => {
  const serializer = new StringValueSerializer()
  assert.throws(() => serializer.serialize(null), /Não é possível serializar/)
  assert.throws(() => serializer.serialize(undefined), /Não é possível serializar/)
})

test('Serializador JSON recusa undefined', () => {
  assert.throws(() => new JsonValueSerializer().serialize(undefined), /Não é possível serializar/)
})

test('Serializador binário devolve o buffer recebido', () => {
  const serializer = new RawValueSerializer()
  const buffer = Buffer.from('x')
  assert.equal(serializer.deserialize(buffer), buffer)
  assert.equal(serializer.deserialize(null), null)
})
