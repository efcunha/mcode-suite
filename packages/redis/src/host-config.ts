/**
 * Camada de adaptação do Config Schema do host e da referência viva liveConfig, sem dependências
 * externas (compatível com @deepseek-ai/schemastery 3.18+ e com o protocolo Volatile do
 * @deepseek-ai/cosmokit).
 *
 * A implementação genérica (o construtor `z`, o resolvedor de volatile e o `liveConfig`) é a mesma
 * usada pelo dsh-sql neste repositório: ela foi mantida em cópia de propósito, para que nenhum
 * plugin dependa do outro em tempo de execução e o pacote publicado continue autocontido.
 *
 * Função:
 *   1. Fazer o painel nativo "Configurações → Plugins → Redis" renderizar automaticamente o formulário
 *      visual de conexões e proteções, habilitando o mascaramento da senha (role('secret'));
 *   2. Marcar os campos de configuração de nível superior com volatile(): depois que o usuário salva
 *      no painel de configurações, as mudanças passam a valer imediatamente pela referência viva,
 *      com rotação automática do pool das conexões alteradas, sem reiniciar o servidor;
 *   3. Não introduzir nenhuma dependência npm extra no package.json: o build offline é 100%
 *      autocontido.
 *
 * @module mcode-redis/host-config
 */
import type { RedisConfig, RedisConnectionConfig, RedisTlsOptions } from './config.js'

const kSchema = Symbol.for('schemastery')
const kValidationError = Symbol.for('ValidationError')
const kVolatileWrite = Symbol.for('cosmokit.volatile.write')
const kCheckedVolatile = Symbol('checked-volatile-schema')

const globalState = globalThis as {
  __schemastery_index__?: number
  __schemastery_refs__?: Record<number, unknown>
}

export interface HostSchemaMeta {
  default?: unknown
  required?: boolean
  volatile?: boolean
  disabled?: boolean
  collapse?: boolean
  hidden?: boolean
  loose?: boolean
  role?: string
  extra?: unknown
  link?: string
  description?: string | Record<string, string>
  comment?: string
  pattern?: { source: string; flags?: string }
  max?: number
  min?: number
  step?: number
}

export interface HostSchemaOptions {
  autofix?: boolean
  ignore?: (data: unknown, schema: HostSchemaNode) => boolean
  path?: Array<string | number | symbol>
  [kCheckedVolatile]?: boolean
}

export interface VolatileRef<T = unknown> {
  get(): T
}

export interface HostSchemaNode<T = unknown> {
  (data?: unknown, options?: HostSchemaOptions): T
  readonly uid: number
  type: string
  meta: HostSchemaMeta
  dict?: Record<string, HostSchemaNode>
  inner?: HostSchemaNode
  list?: HostSchemaNode[]
  value?: unknown
  readonly '~standard': {
    version: 1
    vendor: 'schemastery'
    validate: (value: unknown) => { value: unknown } | { issues: Array<{ message: string; path?: Array<string | number | symbol> }> }
  }
  toJSON(): unknown
  toString(inline?: boolean): string
  simplify(value?: unknown): unknown
  i18n(messages: Record<string, unknown>): HostSchemaNode<T>
  extra(key: keyof HostSchemaMeta, value: unknown): HostSchemaNode<T>
  role(role: string, extra?: unknown): HostSchemaNode<T>
  description(text: string | Record<string, string>): HostSchemaNode<T>
  comment(text: string): HostSchemaNode<T>
  link(url: string): HostSchemaNode<T>
  default(value: unknown): HostSchemaNode<T>
  min(value: number): HostSchemaNode<T>
  max(value: number): HostSchemaNode<T>
  step(value: number): HostSchemaNode<T>
  pattern(regexp: RegExp): HostSchemaNode<T>
  volatile(): HostSchemaNode<VolatileRef<T>>
  required(value?: boolean): HostSchemaNode<T>
  hidden(value?: boolean): HostSchemaNode<T>
  disabled(value?: boolean): HostSchemaNode<T>
  collapse(value?: boolean): HostSchemaNode<T>
  loose(value?: boolean): HostSchemaNode<T>
  set(key: string, value: HostSchemaNode): HostSchemaNode<T>
  push(value: HostSchemaNode): HostSchemaNode<T>
}

export class HostValidationError extends TypeError {
  readonly options: HostSchemaOptions
  override name = 'ValidationError'
  constructor(message: string, options: HostSchemaOptions = {}) {
    let prefix = '$'
    for (const segment of options.path ?? []) {
      if (typeof segment === 'string') prefix += '.' + segment
      else if (typeof segment === 'number') prefix += '[' + segment + ']'
      else prefix += `[Symbol(${segment.toString()})]`
    }
    if (prefix.startsWith('.')) prefix = prefix.slice(1)
    super((prefix === '$' ? '' : `${prefix} `) + message)
    this.options = options
  }
  static is(error: unknown): error is HostValidationError {
    return typeof error === 'object' && error !== null && Boolean((error as Record<symbol, unknown>)[kValidationError])
  }
}
Object.defineProperty(HostValidationError.prototype, kValidationError, { value: true })

function isNullable(value: unknown): value is null | undefined {
  return value === null || value === undefined
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function isVolatile(value: unknown): value is VolatileRef<unknown> {
  return typeof value === 'object' && value !== null && kVolatileWrite in value
}

function cloneValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map((item) => cloneValue(item)) as unknown as T
  if (isPlainObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, cloneValue(v)])) as unknown as T
  }
  return value
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((item, idx) => deepEqual(item, b[idx]))
  }
  if (!isPlainObject(a) || !isPlainObject(b)) return false
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) return false
  return keysA.every((key) => Object.prototype.hasOwnProperty.call(b, key) && deepEqual(a[key], b[key]))
}

function snapshotValue(value: unknown, ancestors = new Set<object>()): unknown {
  if (typeof value === 'function') throw new TypeError('volatile config cannot contain functions')
  if (value === null || typeof value !== 'object') return value
  if (ancestors.has(value)) throw new TypeError('volatile config cannot contain cycles')
  ancestors.add(value)
  try {
    if (Array.isArray(value)) return Object.freeze(value.map((item) => snapshotValue(item, ancestors)))
    if (!isPlainObject(value)) throw new TypeError('volatile config objects must be plain objects or arrays')
    return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, snapshotValue(item, ancestors)])))
  } finally {
    ancestors.delete(value)
  }
}

export function createVolatile<T>(value: T): VolatileRef<T> {
  let current = snapshotValue(value) as T
  return Object.freeze({
    get: () => current,
    [kVolatileWrite]: (next: unknown) => { current = snapshotValue(next) as T },
  }) as VolatileRef<T>
}

function validateVolatileTree(schema: HostSchemaNode, path: Array<string | number | symbol> = [], blocked = false, seen = new Map<HostSchemaNode, Set<boolean>>()): void {
  const states = seen.get(schema) ?? new Set<boolean>()
  if (states.has(blocked)) return
  states.add(blocked)
  seen.set(schema, states)
  if (schema.meta?.volatile && blocked) {
    throw new HostValidationError('volatile fields require a fixed object path without an enclosing volatile field', { path })
  }
  const nested = blocked || Boolean(schema.meta?.volatile)
  if (schema.dict) {
    for (const [key, child] of Object.entries(schema.dict)) validateVolatileTree(child, [...path, key], nested, seen)
  }
  if (schema.inner) validateVolatileTree(schema.inner, [...path, '*'], true, seen)
  if (schema.list) {
    schema.list.forEach((child, idx) => validateVolatileTree(child, [...path, String(idx)], true, seen))
  }
}

function checkRange(value: number, meta: HostSchemaMeta, label: string, options: HostSchemaOptions, skipMin = false): void {
  const max = meta.max ?? Infinity
  const min = meta.min ?? -Infinity
  if (value > max) throw new HostValidationError(`expected ${label} <= ${max} but got ${value}`, options)
  if (value < min && !skipMin) throw new HostValidationError(`expected ${label} >= ${min} but got ${value}`, options)
}

function decimalShift(data: number, digits: number): number {
  const str = data.toString()
  if (str.includes('e')) return data * Math.pow(10, digits)
  const index = str.indexOf('.')
  if (index === -1) return data * Math.pow(10, digits)
  const frac = str.slice(index + 1)
  const integer = str.slice(0, index)
  if (frac.length <= digits) return +(integer + frac.padEnd(digits, '0'))
  return +(integer + frac.slice(0, digits) + '.' + frac.slice(digits))
}

function isMultipleOf(data: number, min: number, step: number): boolean {
  const absStep = Math.abs(step)
  if (!/^\d+\.\d+$/.test(absStep.toString())) return (data - min) % absStep === 0
  const index = absStep.toString().indexOf('.')
  const digits = absStep.toString().slice(index + 1).length
  if (Math.abs(decimalShift(data, digits) - decimalShift(min, digits)) % decimalShift(absStep, digits) !== 0) return false
  return true
}

function resolveProperty(data: Record<string, unknown> | unknown[], key: string | number, schema: HostSchemaNode, options: HostSchemaOptions): unknown {
  const container = data as Record<string | number, unknown>
  try {
    const [value, adapted] = resolveSchema(container[key], schema, {
      ...options,
      path: [...(options.path ?? []), key],
    })
    if (adapted !== undefined) container[key] = adapted
    return value
  } catch (error) {
    if (!options.autofix) throw error
    delete container[key]
    return schema.meta.volatile ? createVolatile(schema.meta.default) : cloneValue(schema.meta.default)
  }
}

function resolveSchema(data: unknown, schema: HostSchemaNode | undefined, options: HostSchemaOptions = {}, strict = false): [unknown, unknown?] {
  if (!schema) return [data]
  if (!options[kCheckedVolatile]) {
    validateVolatileTree(schema, options.path)
    options = { ...options, [kCheckedVolatile]: true }
  }
  if (schema.meta?.volatile) {
    const inner = makeSchema({ ...schema, meta: { ...schema.meta, volatile: false } })
    const [value, adapted] = resolveSchema(data, inner, options, strict)
    try {
      return [createVolatile(value), adapted]
    } catch (error) {
      throw new HostValidationError(error instanceof Error ? error.message : String(error), options)
    }
  }
  if (options.ignore?.(data, schema)) return [data]
  if (isNullable(data)) {
    if (schema.meta.required) throw new HostValidationError('missing required value', options)
    if (isNullable(schema.meta.default)) return [data]
    data = cloneValue(schema.meta.default)
  }
  try {
    switch (schema.type) {
      case 'any':
        return [data]
      case 'const':
        if (deepEqual(data, schema.value)) return [schema.value]
        throw new HostValidationError(`expected ${String(schema.value)} but got ${String(data)}`, options)
      case 'string': {
        if (typeof data !== 'string') throw new HostValidationError(`expected string but got ${String(data)}`, options)
        if (schema.meta.pattern) {
          const re = new RegExp(schema.meta.pattern.source, schema.meta.pattern.flags)
          if (!re.test(data)) throw new HostValidationError(`expect string to match regexp ${String(re)}`, options)
        }
        checkRange(data.length, schema.meta, 'string length', options)
        return [data]
      }
      case 'number': {
        if (typeof data !== 'number' || !Number.isFinite(data)) throw new HostValidationError(`expected number but got ${String(data)}`, options)
        checkRange(data, schema.meta, 'number', options)
        const { step } = schema.meta
        if (step && !isMultipleOf(data, schema.meta.min ?? 0, step)) {
          throw new HostValidationError(`expected number multiple of ${step} but got ${data}`, options)
        }
        return [data]
      }
      case 'boolean':
        if (typeof data === 'boolean') return [data]
        throw new HostValidationError(`expected boolean but got ${String(data)}`, options)
      case 'array': {
        if (!Array.isArray(data) || !schema.inner) throw new HostValidationError(`expected array but got ${String(data)}`, options)
        checkRange(data.length, schema.meta, 'array length', options, !isNullable(schema.inner.meta.default))
        const copy = [...data]
        return [copy.map((_, idx) => resolveProperty(copy, idx, schema.inner!, options))]
      }
      case 'object': {
        if (!isPlainObject(data)) throw new HostValidationError(`expected object but got ${String(data)}`, options)
        const dict = schema.dict ?? {}
        const copy: Record<string, unknown> = { ...data }
        const result: Record<string, unknown> = {}
        for (const key of Object.keys(dict)) {
          const value = resolveProperty(copy, key, dict[key], options)
          if (!isNullable(value) || key in copy) result[key] = value
        }
        if (!strict) {
          for (const key of Object.keys(copy)) {
            if (!(key in result)) result[key] = copy[key]
          }
        }
        return [result]
      }
      case 'union': {
        for (const candidate of schema.list ?? []) {
          try {
            return resolveSchema(data, candidate, options, strict)
          } catch {
            // Try next union branch.
          }
        }
        throw new HostValidationError(`expected ${schema.toString()} but got ${JSON.stringify(data)}`, options)
      }
      default:
        throw new HostValidationError(`unsupported type "${schema.type}"`, options)
    }
  } catch (error) {
    if (!schema.meta.loose) throw error
    return [cloneValue(schema.meta.default)]
  }
}

function mergeDescriptions(original: HostSchemaMeta['description'], messages: Record<string, unknown>): Record<string, string> {
  const result: Record<string, string> = typeof original === 'string' ? { '': original } : { ...(original ?? {}) }
  for (const [locale, entry] of Object.entries(messages)) {
    if (typeof entry === 'string') {
      result[locale] = entry
    } else if (isPlainObject(entry)) {
      const desc = entry.$description ?? entry.$desc
      if (typeof desc === 'string') result[locale] = desc
    }
  }
  return result
}

function extractNonDollarKeys(data: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(data).filter(([key]) => !key.startsWith('$')))
}

const schemaProto = Object.create(Function.prototype) as Record<string | symbol, unknown>
schemaProto[kSchema] = true

Object.defineProperty(schemaProto, '~standard', {
  get(this: HostSchemaNode) {
    return {
      version: 1 as const,
      vendor: 'schemastery' as const,
      validate: (value: unknown) => {
        try {
          return { value: resolveSchema(value, this, {})[0] }
        } catch (error) {
          if (HostValidationError.is(error)) {
            return { issues: [{ message: error.message, path: error.options.path }] }
          }
          throw error
        }
      },
    }
  },
})

schemaProto.toJSON = function toJSON(this: HostSchemaNode): unknown {
  if (globalState.__schemastery_refs__) {
    globalState.__schemastery_refs__[this.uid] ??= JSON.parse(JSON.stringify({ ...this }))
    return this.uid
  }
  globalState.__schemastery_refs__ = { [this.uid]: { ...this } }
  try {
    globalState.__schemastery_refs__[this.uid] = JSON.parse(JSON.stringify({ ...this }))
    return { uid: this.uid, refs: globalState.__schemastery_refs__ }
  } finally {
    globalState.__schemastery_refs__ = undefined
  }
}

schemaProto.toString = function toString(this: HostSchemaNode, inline = false): string {
  if (this.type === 'const') return typeof this.value === 'string' ? JSON.stringify(this.value) : String(this.value)
  if (this.type === 'array' && this.inner) return `${this.inner.toString(true)}[]`
  if (this.type === 'union' && this.list) {
    const joined = this.list.map((item) => item.toString()).join(' | ')
    return inline ? `(${joined})` : joined
  }
  if (this.type === 'object' && this.dict) {
    const entries = Object.entries(this.dict)
    if (entries.length === 0) return '{}'
    return `{ ${entries.map(([k, v]) => `${k}${v.meta.required ? '' : '?'}: ${v.toString()}`).join(', ')} }`
  }
  return this.type
}

schemaProto.simplify = function simplify(this: HostSchemaNode, raw?: unknown): unknown {
  const value = isVolatile(raw) ? raw.get() : raw
  if (deepEqual(value, this.meta.default)) return null
  if (isNullable(value)) return value
  if (this.type === 'object' && isPlainObject(value)) {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) {
      const simplified = this.dict?.[key] ? this.dict[key].simplify(item) : item
      if (!isNullable(simplified)) out[key] = simplified
    }
    return deepEqual(out, this.meta.default) ? null : out
  }
  if (this.type === 'array' && Array.isArray(value)) {
    return value.map((item) => (this.inner ? this.inner.simplify(item) : item))
  }
  return value
}

schemaProto.i18n = function i18n(this: HostSchemaNode, messages: Record<string, unknown>): HostSchemaNode {
  const cloned = makeSchema(this)
  const desc = mergeDescriptions(cloned.meta.description, messages)
  if (Object.keys(desc).length > 0) cloned.meta = { ...cloned.meta, description: desc }
  if (cloned.dict) {
    const nextDict: Record<string, HostSchemaNode> = {}
    for (const [key, child] of Object.entries(cloned.dict)) {
      const childMessages: Record<string, unknown> = {}
      for (const [locale, data] of Object.entries(messages)) {
        if (isPlainObject(data)) {
          const inner = isPlainObject(data.$value) ? data.$value : isPlainObject(data.$inner) ? data.$inner : data
          if (key in inner) childMessages[locale] = inner[key]
        }
      }
      nextDict[key] = child.i18n(childMessages)
    }
    cloned.dict = nextDict
  }
  if (cloned.inner) {
    const innerMessages: Record<string, unknown> = {}
    for (const [locale, data] of Object.entries(messages)) {
      if (isPlainObject(data)) {
        const inner = data.$value ?? data.$inner ?? extractNonDollarKeys(data)
        innerMessages[locale] = inner
      }
    }
    cloned.inner = cloned.inner.i18n(innerMessages)
  }
  return cloned
}

schemaProto.extra = function extra(this: HostSchemaNode, key: keyof HostSchemaMeta, value: unknown): HostSchemaNode {
  const cloned = makeSchema(this)
  cloned.meta = { ...cloned.meta, [key]: value }
  return cloned
}

schemaProto.role = function role(this: HostSchemaNode, name: string, extraValue?: unknown): HostSchemaNode {
  const cloned = makeSchema(this)
  cloned.meta = { ...cloned.meta, role: name, ...(extraValue !== undefined ? { extra: extraValue } : {}) }
  return cloned
}

for (const key of ['default', 'link', 'comment', 'description', 'max', 'min', 'step'] as const) {
  schemaProto[key] = function (this: HostSchemaNode, value: unknown): HostSchemaNode {
    return this.extra(key, value)
  }
}

for (const key of ['required', 'disabled', 'collapse', 'hidden', 'loose'] as const) {
  schemaProto[key] = function (this: HostSchemaNode, value = true): HostSchemaNode {
    return this.extra(key, value)
  }
}

schemaProto.pattern = function pattern(this: HostSchemaNode, regexp: RegExp): HostSchemaNode {
  return this.extra('pattern', { source: regexp.source, flags: regexp.flags })
}

schemaProto.volatile = function volatile(this: HostSchemaNode): HostSchemaNode {
  if (this.meta.volatile) throw new TypeError('volatile schema is already wrapped')
  return this.extra('volatile', true)
}

schemaProto.set = function set(this: HostSchemaNode, key: string, value: HostSchemaNode): HostSchemaNode {
  this.dict ??= {}
  this.dict[key] = value
  return this
}

schemaProto.push = function push(this: HostSchemaNode, value: HostSchemaNode): HostSchemaNode {
  this.list ??= []
  this.list.push(value)
  return this
}

function makeSchema<T = unknown>(init: Partial<HostSchemaNode<T>> & { type: string }): HostSchemaNode<T> {
  const fn = function (data?: unknown, options: HostSchemaOptions = {}): T {
    return resolveSchema(data, fn as unknown as HostSchemaNode, options)[0] as T
  } as unknown as HostSchemaNode<T>
  Object.assign(fn, {
    type: init.type,
    meta: { ...(init.meta ?? {}) },
    ...(init.dict ? { dict: { ...init.dict } } : {}),
    ...(init.inner ? { inner: init.inner } : {}),
    ...(init.list ? { list: [...init.list] } : {}),
    ...('value' in init ? { value: init.value } : {}),
  })
  globalState.__schemastery_index__ ??= 0
  Object.defineProperty(fn, 'uid', { value: globalState.__schemastery_index__++, enumerable: false })
  Object.setPrototypeOf(fn, schemaProto)
  fn.toString = fn.toString.bind(fn)
  return fn
}

function fromSource(source: unknown): HostSchemaNode {
  if (typeof source === 'function' && Boolean((source as unknown as Record<symbol, unknown>)[kSchema])) {
    return source as unknown as HostSchemaNode
  }
  if (typeof source === 'string' || typeof source === 'number' || typeof source === 'boolean') {
    return makeSchema({ type: 'const', value: source, meta: { required: true } })
  }
  throw new TypeError(`cannot infer schema from ${String(source)}`)
}

export const z = {
  string: () => makeSchema<string>({ type: 'string' }),
  number: () => makeSchema<number>({ type: 'number' }),
  boolean: () => makeSchema<boolean>({ type: 'boolean' }),
  const: <const V extends string | number | boolean>(value: V) => makeSchema<V>({ type: 'const', value }),
  union: <T = unknown>(list: readonly unknown[]) => makeSchema<T>({ type: 'union', list: list.map(fromSource) }),
  array: <T = unknown>(inner: HostSchemaNode<T>) => makeSchema<T[]>({ type: 'array', inner, meta: { default: [] } }),
  object: <T extends object = Record<string, unknown>>(dict: Record<string, HostSchemaNode>) =>
    makeSchema<T>({ type: 'object', dict, meta: { default: {} } }),
  ValidationError: HostValidationError,
}

const ConnectionSchema = z.object<RedisConnectionConfig>({
  name: z.string().required().description('Nome da conexão (ex.: cache / sessoes, usado na troca entre instâncias e como sufixo da variável de ambiente da senha)'),
  url: z.string().role('secret')
    .description('URI de conexão opcional (redis:// ou rediss://; os campos explícitos de host, porta e banco têm prioridade sobre as partes da URI; para a senha, prefira o campo mascarado abaixo ou a variável de ambiente)'),
  host: z.string().description('Endereço do host do Redis (padrão 127.0.0.1)'),
  port: z.number().min(1).max(65535).description('Número da porta (padrão 6379; 6380 quando TLS está ativo)'),
  username: z.string().description('Usuário do Redis (Redis 6 com ACL; opcional)'),
  password: z.string().role('secret')
    .description('Senha do Redis (mascarada automaticamente; se vazia, lê a variável de ambiente MCODESUITE_REDIS_PASSWORD_<NOME DA CONEXÃO EM MAIÚSCULAS>)'),
  db: z.number().min(0).max(15).description('Banco lógico do Redis (padrão 0)'),
  tls: z.union<boolean | RedisTlsOptions>([
    z.boolean(),
    z.object({
      ca: z.string().description('Certificado raiz CA personalizado (texto PEM)'),
      cert: z.string().description('Certificado do cliente (texto PEM)'),
      key: z.string().description('Chave privada do cliente (texto PEM)'),
      rejectUnauthorized: z.boolean().description('Define se a cadeia de certificados e o nome do host são validados'),
    }),
  ]).description('TLS da conexão (true habilita com as opções padrão, false desliga, ou um objeto { ca, cert, key, rejectUnauthorized })'),
  keyPrefix: z.string().description('Prefixo de namespace aplicado a todas as chaves desta conexão (ex.: cache:)'),
  readOnly: z.boolean()
    .description('Trava de somente leitura por conexão (quando ativada, as ferramentas de escrita ficam bloqueadas nesta conexão)'),
})

const PoolSchema = z.object({
  min: z.number().min(0).max(64).default(2).description('Conexões mantidas abertas por padrão (0–64)'),
  max: z.number().min(1).max(256).default(16).description('Conexões simultâneas máximas por conexão configurada (1–256)'),
  idleTimeoutMs: z.number().min(0).max(3600000).default(30000).description('Tempo ocioso antes de a conexão ser descartada (ms; 0 desliga o descarte)'),
  healthCheckMs: z.number().min(0).max(3600000).default(15000).description('Intervalo do PING de saúde nas conexões ociosas (ms; 0 desliga o teste)'),
})

const RetrySchema = z.object({
  maxAttempts: z.number().min(1).max(10).default(3).description('Tentativas de repetição para comandos idempotentes (1–10)'),
  backoffMs: z.number().min(0).max(60000).default(200).description('Espera inicial entre tentativas, com crescimento exponencial (ms)'),
})

const ExecutorSchema = z.object({
  coreSize: z.number().min(1).max(256).default(8).description('Operações executadas em paralelo sem enfileirar (1–256)'),
  maxSize: z.number().min(1).max(512).default(32).description('Teto de operações em voo (1–512)'),
  queueCapacity: z.number().min(0).max(100000).default(1024).description('Tamanho da fila de espera quando o núcleo está ocupado (0–100000)'),
  timeoutMs: z.number().min(100).max(600000).default(3000).description('Tempo limite de cada comando Redis (ms)'),
  rejectPolicy: z.union(['abort', 'discardOldest', 'callerRuns']).default('abort')
    .description('Comportamento quando a fila satura: abort / discardOldest / callerRuns'),
  retry: RetrySchema.default({}).description('Repetição automática de comandos idempotentes'),
})

const CodecSchema = z.object({
  value: z.union(['json', 'string', 'raw']).default('json')
    .description('Serialização dos valores: json (padrão), string (texto puro) ou raw (binário)'),
  typeHint: z.boolean().default(false)
    .description('Grava a dica de tipo (@type) para Date, Map, Set e Buffer, permitindo o round-trip'),
})

const LockSchema = z.object({
  defaultTtlMs: z.number().min(1000).max(86400000).default(30000).description('TTL padrão do lock distribuído (ms)'),
  watchdogIntervalMs: z.number().min(50).max(600000).default(1000).description('Intervalo da rotina que renova os locks retidos (ms)'),
  renewAheadMs: z.number().min(0).max(3600000).default(10000).description('Renova o lock quando faltam menos de tanto tempo para expirar (ms)'),
  releaseOnDispose: z.boolean().default(false)
    .description('Libera ativamente os locks retidos por este processo ao desligar (o padrão deixa o TTL expirar)'),
})

const ToolsSchema = z.object({
  enabled: z.boolean().default(true).description('Registra as ferramentas de Redis visíveis ao modelo'),
  allowDestructive: z.boolean().default(false)
    .description('Libera as ferramentas destrutivas (redis_del); desligado por padrão'),
})

export const Config: HostSchemaNode<RedisConfig> = z.object<RedisConfig>({
  connections: z.array(ConnectionSchema).volatile()
    .description('Lista de conexões Redis (vale ao salvar; sem configuração, é usada por padrão a conexão local 127.0.0.1:6379/0)'),
  pool: PoolSchema.volatile()
    .description('Limites do pool de conexões (valem ao salvar)'),
  executor: ExecutorSchema.volatile()
    .description('Governança de concorrência e tempo limite dos comandos Redis (valem ao salvar)'),
  codec: CodecSchema.volatile()
    .description('Serialização de chaves e valores (vale ao salvar)'),
  lock: LockSchema.volatile()
    .description('Política do lock distribuído e da rotina de renovação (vale ao salvar)'),
  tools: ToolsSchema.volatile()
    .description('Ferramentas de Redis expostas ao modelo (valem ao salvar)'),
  readOnly: z.boolean().default(false).volatile()
    .description('Trava global de somente leitura (quando ativada, desabilita todas as ferramentas de escrita)'),
  writeApproval: z.boolean().default(true).volatile()
    .description('Exige aprovação humana antes de cada escrita (ativa por padrão)'),
  maxKeys: z.number().min(1).max(100000).default(500).volatile()
    .description('Limite de chaves devolvidas pela varredura redis_scan (1–100000, padrão 500)'),
}).i18n({
  'pt-BR': {
    $description: 'Configurações das conexões Redis, do pool e das proteções de escrita (valem ao salvar, sem reiniciar o servidor)',
    connections: {
      $description: 'Lista de conexões Redis (quando não há nenhuma adicionada, é usada a conexão local 127.0.0.1:6379/0)',
      name: 'Nome da conexão (ex.: cache, sessoes)',
      url: 'URI de conexão opcional (redis:// ou rediss://; os campos explícitos de host, porta e banco têm prioridade sobre as partes da URI; prefira configurar a senha pelo campo mascarado abaixo ou pela variável de ambiente)',
      host: 'Endereço do host do Redis (padrão 127.0.0.1)',
      port: 'Número da porta (padrão 6379; 6380 quando há TLS)',
      username: 'Usuário do Redis (Redis 6 com ACL; opcional)',
      password: 'Senha de login (armazenada mascarada; se vazia, lê a variável de ambiente MCODESUITE_REDIS_PASSWORD_<NOME DA CONEXÃO EM MAIÚSCULAS>)',
      db: 'Banco lógico do Redis (padrão 0)',
      tls: 'TLS da conexão (true habilita, false desliga, ou um objeto com ca/cert/key/rejectUnauthorized)',
      keyPrefix: 'Prefixo de namespace das chaves (ex.: cache:)',
      readOnly: 'Trava de somente leitura por conexão (quando ativada, as ferramentas de escrita ficam bloqueadas nesta conexão)',
    },
    pool: {
      $description: 'Limites do pool de conexões Redis',
      min: 'Conexões mantidas abertas por padrão (0–64)',
      max: 'Conexões simultâneas máximas (1–256)',
      idleTimeoutMs: 'Tempo ocioso antes de descartar a conexão (ms)',
      healthCheckMs: 'Intervalo do teste de saúde PING (ms; 0 desliga)',
    },
    executor: {
      $description: 'Governança de concorrência e tempo limite dos comandos Redis',
      coreSize: 'Operações em paralelo sem enfileirar (1–256)',
      maxSize: 'Teto de operações em voo (1–512)',
      queueCapacity: 'Tamanho da fila de espera (0–100000)',
      timeoutMs: 'Tempo limite de cada comando (ms)',
      rejectPolicy: 'Comportamento quando a fila satura (abort / discardOldest / callerRuns)',
      retry: {
        $description: 'Repetição automática de comandos idempotentes',
        maxAttempts: 'Tentativas de repetição (1–10)',
        backoffMs: 'Espera inicial entre tentativas (ms)',
      },
    },
    codec: {
      $description: 'Serialização de chaves e valores',
      value: 'Serialização dos valores (json / string / raw)',
      typeHint: 'Gravar a dica de tipo (@type) para Date, Map, Set e Buffer',
    },
    lock: {
      $description: 'Política do lock distribuído',
      defaultTtlMs: 'TTL padrão do lock (ms)',
      watchdogIntervalMs: 'Intervalo da rotina de renovação (ms)',
      renewAheadMs: 'Renovar quando faltam menos de tanto tempo (ms)',
      releaseOnDispose: 'Liberar os locks retidos por este processo ao desligar',
    },
    tools: {
      $description: 'Ferramentas de Redis expostas ao modelo',
      enabled: 'Registrar as ferramentas de Redis para o modelo',
      allowDestructive: 'Liberar as ferramentas destrutivas (redis_del)',
    },
    readOnly: 'Modo somente leitura (quando ativado, desabilita por completo as ferramentas de escrita)',
    writeApproval: 'Solicitar aprovação humana antes de operações de escrita (ativo por padrão)',
    maxKeys: 'Limite de chaves devolvidas pela varredura (1–100000, padrão 500)',
  },
})

/**
 * Visão de referência viva: compatível tanto com a referencia viva { get() } do host >=0.1.7 quanto
 * com objetos simples passados por hosts/testes antigos.
 */
export function liveConfig<T extends object>(config: T): T {
  return new Proxy(config, {
    get(target, key, receiver) {
      const value: unknown = Reflect.get(target as object, key, receiver)
      return value !== null && typeof value === 'object' && typeof (value as { get?: unknown }).get === 'function'
        ? (value as { get(): unknown }).get()
        : value
    },
  }) as T
}
