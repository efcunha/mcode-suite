/**
 * Dublê de Redis em memória, usado pelos testes do dsh-redis.
 *
 * Implementa o subconjunto de comandos usado pelo plugin, com expiração preguiçosa (verificada
 * no acesso) e suporte aos scripts Lua de lock (UNLOCK / RENEW), reconhecidos pelo conteúdo.
 *
 * Todas as instâncias criadas com o mesmo `store` compartilham os dados, como acontece com um
 * servidor Redis de verdade — é isso que permite testar pool, executor e lock sem rede.
 */

/** Valor armazenado em uma chave. */
class Entry {
  constructor(type, value) {
    this.type = type
    this.value = value
    this.expireAt = null
  }
}

function encode(value) {
  return typeof value === 'string' ? value : String(value)
}

export class FakeRedis {
  /**
   * @param {object} [options] opções do ioredis (ignoradas, exceto `__store`)
   */
  constructor(options = {}) {
    this.options = options
    this.status = 'ready'
    this.calls = []
    this.quitCalled = false
    this.disconnectCalled = false
    this.store = options.__store ?? new Map()
    this.failPing = false
    // O ioredis é um EventEmitter: o plugin registra um listener de `error` em cada cliente.
    this.listeners = new Map()
  }

  on(event, listener) {
    const list = this.listeners.get(event) ?? []
    list.push(listener)
    this.listeners.set(event, list)
    return this
  }

  once(event, listener) {
    return this.on(event, listener)
  }

  off(event, listener) {
    const list = this.listeners.get(event) ?? []
    const index = list.indexOf(listener)
    if (index !== -1) list.splice(index, 1)
    return this
  }

  emit(event, ...args) {
    const list = this.listeners.get(event) ?? []
    for (const listener of [...list]) listener(...args)
    return list.length > 0
  }

  /** Simula uma falha de conexão emitindo o evento `error`. */
  failConnection(message = 'ECONNREFUSED fake') {
    this.emit('error', new Error(message))
  }

  // ---------- infraestrutura ----------

  _expired(entry) {
    return entry.expireAt !== null && entry.expireAt <= Date.now()
  }

  _get(key) {
    const entry = this.store.get(key)
    if (entry === undefined) return undefined
    if (this._expired(entry)) {
      this.store.delete(key)
      return undefined
    }
    return entry
  }

  _track(name, ...args) {
    this.calls.push({ name, args })
  }

  // ---------- conexão ----------

  async ping() {
    this._track('ping')
    if (this.failPing) throw new Error('ECONNREFUSED fake')
    return 'PONG'
  }

  async quit() {
    this.quitCalled = true
    this.status = 'end'
    return 'OK'
  }

  disconnect() {
    this.disconnectCalled = true
    this.status = 'end'
  }

  // ---------- string ----------

  async get(key) {
    this._track('get', key)
    const entry = this._get(key)
    if (entry === undefined || entry.type !== 'string') return null
    return entry.value
  }

  async set(key, value, ...opts) {
    this._track('set', key, value, ...opts)
    const existing = this._get(key)
    const hasNx = opts.includes('NX')
    const hasXx = opts.includes('XX')
    if (hasNx && existing !== undefined) return null
    if (hasXx && existing === undefined) return null
    const entry = new Entry('string', encode(value))
    const exIdx = opts.indexOf('EX')
    const pxIdx = opts.indexOf('PX')
    if (exIdx !== -1) entry.expireAt = Date.now() + Number(opts[exIdx + 1]) * 1000
    if (pxIdx !== -1) entry.expireAt = Date.now() + Number(opts[pxIdx + 1])
    this.store.set(key, entry)
    return 'OK'
  }

  async psetex(key, ms, value) {
    this._track('psetex', key, ms, value)
    const entry = new Entry('string', encode(value))
    entry.expireAt = Date.now() + Number(ms)
    this.store.set(key, entry)
    return 'OK'
  }

  async getset(key, value) {
    this._track('getset', key, value)
    const previous = await this.get(key)
    await this.set(key, value)
    return previous
  }

  async getrange(key, start, end) {
    this._track('getrange', key, start, end)
    const entry = this._get(key)
    if (entry === undefined) return ''
    const text = entry.value
    const from = start < 0 ? Math.max(0, text.length + start) : start
    const to = end < 0 ? text.length + end : end
    return text.slice(from, to + 1)
  }

  async setrange(key, offset, value) {
    this._track('setrange', key, offset, value)
    const entry = this._get(key) ?? new Entry('string', '')
    const text = entry.value.padEnd(offset, ' ')
    entry.value = text.slice(0, offset) + value + text.slice(offset + value.length)
    this.store.set(key, entry)
    return value.length
  }

  async strlen(key) {
    this._track('strlen', key)
    const entry = this._get(key)
    return entry === undefined ? 0 : entry.value.length
  }

  async append(key, value) {
    this._track('append', key, value)
    const entry = this._get(key) ?? new Entry('string', '')
    entry.value += value
    this.store.set(key, entry)
    return entry.value.length
  }

  async incrby(key, amount) {
    this._track('incrby', key, amount)
    const entry = this._get(key)
    if (entry !== undefined && !/^-?\d+$/.test(entry.value)) {
      throw new Error('ERR value is not an integer or out of range')
    }
    const current = entry === undefined ? 0 : Number(entry.value)
    const next = current + Number(amount)
    this.store.set(key, new Entry('string', String(next)))
    return next
  }

  async incrbyfloat(key, amount) {
    this._track('incrbyfloat', key, amount)
    const entry = this._get(key)
    const current = entry === undefined ? 0 : Number(entry.value)
    const next = current + Number(amount)
    this.store.set(key, new Entry('string', String(next)))
    return String(next)
  }

  async decrby(key, amount) {
    return this.incrby(key, -Number(amount))
  }

  async getbit(key, offset) {
    this._track('getbit', key, offset)
    const entry = this._get(key)
    if (entry === undefined) return 0
    const index = Math.floor(offset / 8)
    const bit = Number(offset) % 8
    return (entry.value.charCodeAt(index) >> bit) & 1
  }

  async setbit(key, offset, value) {
    this._track('setbit', key, offset, value)
    const entry = this._get(key) ?? new Entry('string', '')
    const index = Math.floor(offset / 8)
    const bit = Number(offset) % 8
    const text = entry.value.padEnd(index + 1, '\u0000')
    const code = text.charCodeAt(index)
    const next = value ? code | (1 << bit) : code & ~(1 << bit)
    entry.value = text.slice(0, index) + String.fromCharCode(next) + text.slice(index + 1)
    this.store.set(key, entry)
    return value ? 0 : 1
  }

  async mget(...keys) {
    this._track('mget', ...keys)
    return Promise.all(keys.map((key) => this.get(key)))
  }

  async mset(...flat) {
    this._track('mset', ...flat)
    for (let i = 0; i < flat.length; i += 2) {
      await this.set(flat[i], flat[i + 1])
    }
    return 'OK'
  }

  async msetnx(...flat) {
    this._track('msetnx', ...flat)
    for (let i = 0; i < flat.length; i += 2) {
      if (this._get(flat[i]) !== undefined) return 0
    }
    for (let i = 0; i < flat.length; i += 2) {
      await this.set(flat[i], flat[i + 1])
    }
    return 1
  }

  // ---------- key ----------

  async del(...keys) {
    this._track('del', ...keys)
    let removed = 0
    for (const key of keys.flat()) {
      if (this._get(key) !== undefined) {
        this.store.delete(key)
        removed++
      }
    }
    return removed
  }

  async exists(key) {
    this._track('exists', key)
    return this._get(key) === undefined ? 0 : 1
  }

  async pexpire(key, ms) {
    this._track('pexpire', key, ms)
    const entry = this._get(key)
    if (entry === undefined) return 0
    entry.expireAt = Date.now() + Number(ms)
    return 1
  }

  async pexpireat(key, timestamp) {
    this._track('pexpireat', key, timestamp)
    const entry = this._get(key)
    if (entry === undefined) return 0
    entry.expireAt = Number(timestamp)
    return 1
  }

  async persist(key) {
    this._track('persist', key)
    const entry = this._get(key)
    if (entry === undefined || entry.expireAt === null) return 0
    entry.expireAt = null
    return 1
  }

  async pttl(key) {
    this._track('pttl', key)
    const entry = this._get(key)
    if (entry === undefined) return -2
    if (entry.expireAt === null) return -1
    return Math.max(0, entry.expireAt - Date.now())
  }

  async type(key) {
    this._track('type', key)
    const entry = this._get(key)
    if (entry === undefined) return 'none'
    return entry.type
  }

  async rename(oldKey, newKey) {
    this._track('rename', oldKey, newKey)
    const entry = this._get(oldKey)
    if (entry === undefined) throw new Error('ERR no such key')
    this.store.delete(oldKey)
    this.store.set(newKey, entry)
    return 'OK'
  }

  async renamenx(oldKey, newKey) {
    this._track('renamenx', oldKey, newKey)
    if (this._get(newKey) !== undefined) return 0
    await this.rename(oldKey, newKey)
    return 1
  }

  async randomkey() {
    this._track('randomkey')
    const keys = [...this.store.keys()]
    return keys.length === 0 ? null : keys[0]
  }

  async scan(cursor, ...args) {
    this._track('scan', cursor, ...args)
    let match = null
    let count = 10
    for (let i = 0; i < args.length; i++) {
      if (args[i] === 'MATCH') match = args[i + 1]
      if (args[i] === 'COUNT') count = Number(args[i + 1])
    }
    const pattern = match === null ? null : new RegExp('^' + match.split('*').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$')
    const keys = [...this.store.keys()].filter((key) => {
      if (this._get(key) === undefined) return false
      return pattern === null || pattern.test(key)
    })
    return ['0', keys.slice(0, count)]
  }

  // ---------- hash ----------

  _hash(key, create = false) {
    let entry = this._get(key)
    if (entry === undefined) {
      if (!create) return undefined
      entry = new Entry('hash', new Map())
      this.store.set(key, entry)
    }
    if (entry.type !== 'hash') throw new Error('WRONGTYPE Operation against a key holding the wrong kind of value')
    return entry
  }

  async hget(key, field) {
    this._track('hget', key, field)
    const entry = this._hash(key)
    if (entry === undefined) return null
    const value = entry.value.get(field)
    return value === undefined ? null : value
  }

  async hset(key, ...args) {
    this._track('hset', key, ...args)
    const entry = this._hash(key, true)
    let added = 0
    // O HSET real aceita vários pares campo/valor de uma vez.
    for (let i = 0; i < args.length; i += 2) {
      const field = args[i]
      const value = args[i + 1]
      if (!entry.value.has(field)) added++
      entry.value.set(field, encode(value))
    }
    return added
  }

  async hdel(key, ...fields) {
    this._track('hdel', key, ...fields)
    const entry = this._hash(key)
    if (entry === undefined) return 0
    let removed = 0
    for (const field of fields.flat()) {
      if (entry.value.delete(field)) removed++
    }
    return removed
  }

  async hexists(key, field) {
    this._track('hexists', key, field)
    const entry = this._hash(key)
    if (entry === undefined) return 0
    return entry.value.has(field) ? 1 : 0
  }

  async hkeys(key) {
    this._track('hkeys', key)
    const entry = this._hash(key)
    return entry === undefined ? [] : [...entry.value.keys()]
  }

  async hvals(key) {
    this._track('hvals', key)
    const entry = this._hash(key)
    return entry === undefined ? [] : [...entry.value.values()]
  }

  async hgetall(key) {
    this._track('hgetall', key)
    const entry = this._hash(key)
    if (entry === undefined) return {}
    return Object.fromEntries(entry.value)
  }

  async hlen(key) {
    this._track('hlen', key)
    const entry = this._hash(key)
    return entry === undefined ? 0 : entry.value.size
  }

  async hmget(key, ...fields) {
    this._track('hmget', key, ...fields)
    const entry = this._hash(key)
    return fields.flat().map((field) => (entry === undefined ? null : (entry.value.get(field) ?? null)))
  }

  async hincrby(key, field, amount) {
    this._track('hincrby', key, field, amount)
    const entry = this._hash(key, true)
    const current = Number(entry.value.get(field) ?? 0)
    const next = current + Number(amount)
    entry.value.set(field, String(next))
    return next
  }

  async hincrbyfloat(key, field, amount) {
    this._track('hincrbyfloat', key, field, amount)
    const entry = this._hash(key, true)
    const current = Number(entry.value.get(field) ?? 0)
    const next = current + Number(amount)
    entry.value.set(field, String(next))
    return String(next)
  }

  // ---------- list ----------

  _list(key, create = false) {
    let entry = this._get(key)
    if (entry === undefined) {
      if (!create) return undefined
      entry = new Entry('list', [])
      this.store.set(key, entry)
    }
    if (entry.type !== 'list') throw new Error('WRONGTYPE Operation against a key holding the wrong kind of value')
    return entry
  }

  async lpush(key, ...values) {
    this._track('lpush', key, ...values)
    const entry = this._list(key, true)
    entry.value.unshift(...values.flat().map(encode))
    return entry.value.length
  }

  async rpush(key, ...values) {
    this._track('rpush', key, ...values)
    const entry = this._list(key, true)
    entry.value.push(...values.flat().map(encode))
    return entry.value.length
  }

  async lpop(key) {
    this._track('lpop', key)
    const entry = this._list(key)
    if (entry === undefined || entry.value.length === 0) return null
    return entry.value.shift()
  }

  async rpop(key) {
    this._track('rpop', key)
    const entry = this._list(key)
    if (entry === undefined || entry.value.length === 0) return null
    return entry.value.pop()
  }

  async llen(key) {
    this._track('llen', key)
    const entry = this._list(key)
    return entry === undefined ? 0 : entry.value.length
  }

  async lrange(key, start, stop) {
    this._track('lrange', key, start, stop)
    const entry = this._list(key)
    if (entry === undefined) return []
    const size = entry.value.length
    const from = start < 0 ? Math.max(0, size + start) : start
    const to = stop < 0 ? size + stop : Math.min(stop, size - 1)
    if (from > to) return []
    return entry.value.slice(from, to + 1)
  }

  async lindex(key, index) {
    this._track('lindex', key, index)
    const entry = this._list(key)
    if (entry === undefined) return null
    const size = entry.value.length
    const position = index < 0 ? size + index : index
    return position >= 0 && position < size ? entry.value[position] : null
  }

  async lset(key, index, value) {
    this._track('lset', key, index, value)
    const entry = this._list(key, true)
    const size = entry.value.length
    const position = index < 0 ? size + index : index
    if (position < 0 || position >= size) throw new Error('ERR index out of range')
    entry.value[position] = encode(value)
    return 'OK'
  }

  async lrem(key, count, value) {
    this._track('lrem', key, count, value)
    const entry = this._list(key)
    if (entry === undefined) return 0
    const target = encode(value)
    let removed = 0
    if (count === 0) {
      entry.value = entry.value.filter((item) => {
        if (item === target) { removed++; return false }
        return true
      })
    } else if (count > 0) {
      const kept = []
      for (const item of entry.value) {
        if (item === target && removed < count) { removed++; continue }
        kept.push(item)
      }
      entry.value = kept
    } else {
      const kept = []
      for (const item of entry.value) {
        if (item === target && removed > count) { removed++; continue }
        kept.push(item)
      }
      entry.value = kept
    }
    return removed
  }

  async ltrim(key, start, stop) {
    this._track('ltrim', key, start, stop)
    const entry = this._list(key)
    if (entry === undefined) return 'OK'
    const size = entry.value.length
    const from = start < 0 ? Math.max(0, size + start) : start
    const to = stop < 0 ? size + stop : Math.min(stop, size - 1)
    entry.value = from > to ? [] : entry.value.slice(from, to + 1)
    return 'OK'
  }

  async blpop(key, timeoutSec) {
    this._track('blpop', key, timeoutSec)
    const entry = this._list(key)
    if (entry === undefined || entry.value.length === 0) {
      if (timeoutSec === 0) {
        await new Promise((resolve) => setTimeout(resolve, 5))
      }
      return null
    }
    return [key, entry.value.shift()]
  }

  async brpop(key, timeoutSec) {
    this._track('brpop', key, timeoutSec)
    const entry = this._list(key)
    if (entry === undefined || entry.value.length === 0) {
      if (timeoutSec === 0) {
        await new Promise((resolve) => setTimeout(resolve, 5))
      }
      return null
    }
    return [key, entry.value.pop()]
  }

  // ---------- set ----------

  _set(key, create = false) {
    let entry = this._get(key)
    if (entry === undefined) {
      if (!create) return undefined
      entry = new Entry('set', new Set())
      this.store.set(key, entry)
    }
    if (entry.type !== 'set') throw new Error('WRONGTYPE Operation against a key holding the wrong kind of value')
    return entry
  }

  async sadd(key, ...values) {
    this._track('sadd', key, ...values)
    const entry = this._set(key, true)
    let added = 0
    for (const value of values.flat().map(encode)) {
      if (!entry.value.has(value)) { entry.value.add(value); added++ }
    }
    return added
  }

  async srem(key, ...values) {
    this._track('srem', key, ...values)
    const entry = this._set(key)
    if (entry === undefined) return 0
    let removed = 0
    for (const value of values.flat().map(encode)) {
      if (entry.value.delete(value)) removed++
    }
    return removed
  }

  async smembers(key) {
    this._track('smembers', key)
    const entry = this._set(key)
    return entry === undefined ? [] : [...entry.value]
  }

  async sismember(key, value) {
    this._track('sismember', key, value)
    const entry = this._set(key)
    return entry !== undefined && entry.value.has(encode(value)) ? 1 : 0
  }

  async scard(key) {
    this._track('scard', key)
    const entry = this._set(key)
    return entry === undefined ? 0 : entry.value.size
  }

  async spop(key, count) {
    this._track('spop', key, count)
    const entry = this._set(key)
    if (entry === undefined) return null
    const members = [...entry.value]
    if (count === undefined) {
      if (members.length === 0) return null
      const [first] = members
      entry.value.delete(first)
      return first
    }
    const popped = members.slice(0, count)
    for (const member of popped) entry.value.delete(member)
    return popped
  }

  async srandmember(key, count) {
    this._track('srandmember', key, count)
    const entry = this._set(key)
    if (entry === undefined) return null
    const members = [...entry.value]
    if (count === undefined) return members.length === 0 ? null : members[0]
    return members.slice(0, count)
  }

  async sinter(...keys) {
    this._track('sinter', ...keys)
    const sets = keys.flat().map((key) => this._set(key)?.value ?? new Set())
    if (sets.length === 0) return []
    return [...sets[0]].filter((member) => sets.every((set) => set.has(member)))
  }

  async sunion(...keys) {
    this._track('sunion', ...keys)
    const union = new Set()
    for (const key of keys.flat()) {
      const entry = this._set(key)
      if (entry !== undefined) for (const member of entry.value) union.add(member)
    }
    return [...union]
  }

  async sdiff(...keys) {
    this._track('sdiff', ...keys)
    const flat = keys.flat()
    const first = this._set(flat[0])?.value ?? new Set()
    const others = flat.slice(1).map((key) => this._set(key)?.value ?? new Set())
    return [...first].filter((member) => !others.some((set) => set.has(member)))
  }

  // ---------- sorted set ----------

  _zset(key, create = false) {
    let entry = this._get(key)
    if (entry === undefined) {
      if (!create) return undefined
      entry = new Entry('zset', new Map())
      this.store.set(key, entry)
    }
    if (entry.type !== 'zset') throw new Error('WRONGTYPE Operation against a key holding the wrong kind of value')
    return entry
  }

  async zadd(key, ...items) {
    this._track('zadd', key, ...items)
    const entry = this._zset(key, true)
    let added = 0
    for (let i = 0; i < items.length; i += 2) {
      const score = Number(items[i])
      const member = encode(items[i + 1])
      if (!entry.value.has(member)) added++
      entry.value.set(member, score)
    }
    return added
  }

  async zrem(key, ...values) {
    this._track('zrem', key, ...values)
    const entry = this._zset(key)
    if (entry === undefined) return 0
    let removed = 0
    for (const value of values.flat().map(encode)) {
      if (entry.value.delete(value)) removed++
    }
    return removed
  }

  async zscore(key, value) {
    this._track('zscore', key, value)
    const entry = this._zset(key)
    if (entry === undefined) return null
    const score = entry.value.get(encode(value))
    return score === undefined ? null : String(score)
  }

  async zcard(key) {
    this._track('zcard', key)
    const entry = this._zset(key)
    return entry === undefined ? 0 : entry.value.size
  }

  async zcount(key, min, max) {
    this._track('zcount', key, min, max)
    const entry = this._zset(key)
    if (entry === undefined) return 0
    const low = Number(min)
    const high = Number(max)
    return [...entry.value.values()].filter((score) => score >= low && score <= high).length
  }

  async zrank(key, value) {
    this._track('zrank', key, value)
    const entry = this._zset(key)
    if (entry === undefined) return null
    const sorted = [...entry.value.entries()].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))
    const index = sorted.findIndex(([member]) => member === encode(value))
    return index === -1 ? null : index
  }

  async zincrby(key, increment, value) {
    this._track('zincrby', key, increment, value)
    const entry = this._zset(key, true)
    const member = encode(value)
    const next = (entry.value.get(member) ?? 0) + Number(increment)
    entry.value.set(member, next)
    return String(next)
  }

  _zrangeEntries(key) {
    const entry = this._zset(key)
    if (entry === undefined) return []
    return [...entry.value.entries()].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))
  }

  async zrange(key, start, stop, ...extra) {
    this._track('zrange', key, start, stop, ...extra)
    const entries = this._zrangeEntries(key)
    const size = entries.length
    const from = start < 0 ? Math.max(0, size + start) : start
    const to = stop < 0 ? size + stop : Math.min(stop, size - 1)
    const slice = from > to ? [] : entries.slice(from, to + 1)
    if (extra.includes('WITHSCORES')) {
      return slice.flatMap(([member, score]) => [member, String(score)])
    }
    return slice.map(([member]) => member)
  }

  async zrangebyscore(key, min, max) {
    this._track('zrangebyscore', key, min, max)
    const low = Number(min)
    const high = Number(max)
    return this._zrangeEntries(key)
      .filter(([, score]) => score >= low && score <= high)
      .map(([member]) => member)
  }

  async zrevrange(key, start, stop) {
    this._track('zrevrange', key, start, stop)
    const entries = this._zrangeEntries(key).reverse()
    const size = entries.length
    const from = start < 0 ? Math.max(0, size + start) : start
    const to = stop < 0 ? size + stop : Math.min(stop, size - 1)
    return from > to ? [] : entries.slice(from, to + 1).map(([member]) => member)
  }

  // ---------- scripts ----------

  /**
   * Executa os scripts Lua do lock. Os dois scripts usados pelo plugin são reconhecidos pelo
   * conteúdo: o de liberação apaga a chave e o de renovação estende o TTL, sempre conferindo o
   * token guardado.
   */
  async eval(script, numKeys, ...args) {
    this._track('eval', script, numKeys, ...args)
    const keys = args.slice(0, numKeys)
    const argv = args.slice(numKeys)
    const key = keys[0]
    const entry = this._get(key)
    if (script.includes('redis.call("del"')) {
      if (entry === undefined || entry.value !== argv[0]) return 0
      this.store.delete(key)
      return 1
    }
    if (script.includes('redis.call("pexpire"')) {
      if (entry === undefined || entry.value !== argv[0]) return 0
      entry.expireAt = Date.now() + Number(argv[1])
      return 1
    }
    throw new Error('ERR unsupported script in the fake Redis')
  }

  // ---------- pipeline / transaction ----------

  pipeline() {
    return this._chain()
  }

  multi() {
    return this._chain()
  }

  _chain() {
    const queued = []
    const chain = {
      get: (key) => { queued.push(['get', [key]]); return chain },
      set: (...args) => { queued.push(['set', args]); return chain },
      del: (...args) => { queued.push(['del', args]); return chain },
      exec: async () => {
        const results = []
        for (const [name, args] of queued) {
          try {
            results.push([null, await this[name](...args)])
          } catch (error) {
            results.push([error, null])
          }
        }
        return results
      },
    }
    return chain
  }
}

/** Cria um dublê com um store compartilhado (simula um único servidor Redis). */
export function createFakeRedisClass(store = new Map()) {
  return class SharedFakeRedis extends FakeRedis {
    constructor(options = {}) {
      super({ ...options, __store: store })
    }
  }
}
