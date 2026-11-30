/**
 * Treze ferramentas de Redis voltadas ao modelo: redis_list / redis_get / redis_set / redis_del /
 * redis_scan / redis_exists / redis_ttl / redis_type / redis_hgetall / redis_hset / redis_incrby /
 * redis_lock / redis_unlock.
 *
 * As ferramentas se dividem em quatro categorias, usadas pelo gate de aprovação:
 *  - leitura   : não alteram o Redis e nunca pedem confirmação;
 *  - escrita   : alteram dados e pedem confirmação quando `writeApproval` está ligado;
 *  - destrutiva: apagam chaves e só existem quando `tools.allowDestructive` está ligado;
 *  - lock      : primitivas de coordenação com TTL; seguem o modo somente leitura, mas não pedem
 *                confirmação (exigí-la em cada passo tornaria o par acquisition/liberação inútil).
 *
 * @module mcode-redis/tools
 */
import { performance } from 'node:perf_hooks'
import type { ResolvedRedisConfig } from './config.js'
import type { RedisRegistry } from './registry.js'
import type { RedisService } from './service.js'

/** Bloco de conteúdo visível para o modelo. */
export interface ContentBlock {
  type: 'text'
  text: string
}

/** Definição bruta de ferramenta registrada em ctx.tools.register. */
export interface RedisToolDefinition {
  name: string
  description: string
  parameters: { type: 'object'; properties: Record<string, unknown>; required?: string[] }
  output: {
    schema: Record<string, unknown>
    render(args: unknown, value: unknown): ContentBlock[]
  }
  isConcurrencySafe?(args?: unknown): boolean
  execute(args: unknown, exec: unknown): Promise<unknown>
  timeoutMs?: number
  /**
   * Classificação da ferramenta para o gate de aprovação.
   *
   * A classificação fica na própria definição: o gate nunca classifica por listas paralelas, e a
   * consistência entre a definição e a lista é verificada na montagem (ver `buildRedisTools`).
   */
  kind: RedisToolKind
}

/** Classificação das ferramentas, usada pelo gate de aprovação. */
export type RedisToolKind = 'read' | 'write' | 'destructive' | 'lock'

/**
 * Ferramentas que alteram dados e exigem confirmação.
 *
 * A classificação fica na própria definição da ferramenta (`kind`), e estes conjuntos são
 * derivados dela. Um conjunto escrito à mão poderia ficar desatualizado quando uma ferramenta nova
 * fosse adicionada — e a ferramenta nova cairia na classificação padrão, que é "escrita".
 */
export const REDIS_WRITE_TOOLS: ReadonlySet<string> = new Set(['redis_set', 'redis_hset', 'redis_incrby'])
/** Ferramentas que apagam chaves e só são registradas com `tools.allowDestructive` ligado. */
export const REDIS_DESTRUCTIVE_TOOLS: ReadonlySet<string> = new Set(['redis_del'])
/** Primitivas de lock: bloqueadas no modo somente leitura, sem confirmação interativa. */
export const REDIS_LOCK_TOOLS: ReadonlySet<string> = new Set(['redis_lock', 'redis_unlock'])

/** Nomes de todas as ferramentas registradas pelo plugin. */
export const REDIS_TOOL_NAMES: readonly string[] = [
  'redis_list',
  'redis_get',
  'redis_set',
  'redis_del',
  'redis_scan',
  'redis_exists',
  'redis_ttl',
  'redis_type',
  'redis_hgetall',
  'redis_hset',
  'redis_incrby',
  'redis_lock',
  'redis_unlock',
]

/**
 * Indica se o nome pertence a uma ferramenta deste plugin.
 *
 * O gate só age sobre as ferramentas do mcode-redis: as de outras plugins atravessam sem alteração.
 */
export function isRedisTool(name: string): boolean {
  return REDIS_TOOL_NAMES.includes(name)
}

/**
 * Classifica uma ferramenta de Redis.
 *
 * Falha de forma **fechada**: um nome conhecido do plugin mas não classificado é tratado como
 * escrita, nunca como leitura. Uma ferramenta nova que ninguém classificou deve parar e pedir
 * aprovação, e não passar direto.
 */
export function redisToolKind(name: string): RedisToolKind {
  if (REDIS_DESTRUCTIVE_TOOLS.has(name)) return 'destructive'
  if (REDIS_WRITE_TOOLS.has(name)) return 'write'
  if (REDIS_LOCK_TOOLS.has(name)) return 'lock'
  if (REDIS_TOOL_NAMES.includes(name)) return 'read'
  return 'write'
}

function compileParameters(spec: Record<string, any>): { type: 'object'; properties: Record<string, unknown>; required?: string[] } {
  const properties: Record<string, unknown> = {}
  const required: string[] = []
  for (const [key, prop] of Object.entries(spec)) {
    if (prop?.required === true) required.push(key)
    const node: Record<string, unknown> = {}
    if (typeof prop?.type === 'string') node.type = prop.type
    if (typeof prop?.description === 'string') node.description = prop.description
    if (Array.isArray(prop?.enum)) node.enum = prop.enum
    if (prop?.items !== undefined && typeof prop.items === 'object' && prop.items !== null && !Array.isArray(prop.items)) node.items = prop.items
    // O host aceita apenas um subconjunto restrito de JSON Schema: não emitimos palavras-chave como
    // minimum / maximum (o validador de parâmetros aplica o intervalo em tempo de execução).
    properties[key] = node
  }
  return { type: 'object', properties, ...(required.length > 0 ? { required } : {}) }
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
}

function optionalString(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key]
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

function requiredString(args: Record<string, unknown>, key: string, label: string): string {
  const value = optionalString(args, key)
  if (value === undefined) throw new Error(label + ' (parâmetro ' + key + '): obrigatório, informe uma string não vazia.')
  return value
}

function optionalPositiveInteger(args: Record<string, unknown>, key: string): number | undefined {
  const value = args[key]
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new Error('O parâmetro ' + key + ' deve ser um número inteiro maior ou igual a 1.')
  }
  return value
}

/**
 * Teto de chaves por operação destrutiva.
 *
 * Um `DEL` com milhares de chaves em uma chamada é tanto um cartucho de aprovação impossível de
 * ler quanto um comando enorme. O limite força o modelo a trabalhar em lotes.
 */
const MAX_KEYS_PER_OPERATION = 1000

function optionalKeyList(args: Record<string, unknown>, key: string): string[] {
  const value = args[key]
  if (value === undefined || value === null) {
    throw new Error('O parâmetro ' + key + ' é obrigatório: informe um array com pelo menos 1 chave.')
  }
  if (!Array.isArray(value)) {
    throw new Error('O parâmetro ' + key + ' deve ser um array de strings não vazias.')
  }
  if (value.length === 0) {
    throw new Error('O parâmetro ' + key + ' não pode ser vazio: informe ao menos 1 chave.')
  }
  if (value.length > MAX_KEYS_PER_OPERATION) {
    throw new Error(
      'O parâmetro ' + key + ' tem ' + value.length + ' chaves; o limite por operação é '
      + MAX_KEYS_PER_OPERATION + '. Apague em lotes menores.',
    )
  }
  const keys: string[] = []
  for (const item of value) {
    if (typeof item !== 'string' || item.trim() === '') {
      throw new Error('Cada item do parâmetro ' + key + ' deve ser uma chave não vazia.')
    }
    keys.push(item.trim())
  }
  return keys
}

/** Converte um texto do modelo em JSON quando o conteúdo é JSON válido. */
export function parseToolValue(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

function executionSignal(exec: unknown): AbortSignal | undefined {
  if (typeof exec !== 'object' || exec === null) return undefined
  const signal = (exec as { signal?: unknown }).signal
  return signal instanceof AbortSignal ? signal : undefined
}

/**
 * Converte o erro bruto do driver em uma linha acionável de "próximo passo".
 * O texto original do erro é sempre preservado.
 */
export function redisErrorHint(message: string): string | undefined {
  if (/ECONNREFUSED/i.test(message)) return 'O endereço de destino recusou a conexão: confirme se o serviço Redis está em execução, se host e porta estão corretos e se o firewall libera a porta.'
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(message)) return 'Falha ao resolver o nome do host: verifique a grafia de host na configuração da conexão e se o DNS/rede local está disponível.'
  if (/ETIMEDOUT|timed out|timeout exceeded|connection timeout/i.test(message)) return 'Tempo limite de conexão ou comando esgotado: confirme a alcançabilidade da rede e a carga do servidor; se necessário, aumente executor.timeoutMs e tente novamente.'
  if (/NOAUTH|WRONGPASS|invalid username-password pair|Authentication required/i.test(message)) return 'Falha de autenticação: confira username e password na configuração do plugin (arquivo ~/.mcode-suite/redis.json), ou informe a senha pela variável de ambiente MCODESUITE_REDIS_PASSWORD_<NOME DA CONEXÃO EM MAIÚSCULAS>.'
  if (/LOADING|MISCONF|READONLY You can.t write/i.test(message)) return 'O servidor recusou a escrita: a instância está somente leitura (réplica ou modo de persistência), ainda carregando o dump de dados ou sem memória suficiente (maxmemory). Verifique o estado do servidor antes de repetir.'
  if (/value is not an integer or out of range/i.test(message)) return 'O valor da chave não é um inteiro válido para o contador: com o codec json, um valor gravado por redis_set fica como texto JSON ("1") e não serve de contador. Use uma chave criada pelo próprio redis_incrby ou troque codec.value para string.'
  if (/OOM command not allowed/i.test(message)) return 'O comando excedeu o limite de memória do servidor (maxmemory): libere espaço ou ajuste a política de evicção do Redis.'
  return undefined
}

/** Acrescenta a linha de "próximo passo" ao erro; se não reconhecer, devolve o erro como está. */
export function annotateRedisError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error)
  const hint = redisErrorHint(message)
  if (hint === undefined || message.includes('Próximo passo: ')) return error instanceof Error ? error : new Error(message)
  return new Error(message + '\nPróximo passo: ' + hint)
}

const listSchema = {
  type: 'object',
  properties: {
    connections: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          target: { type: 'string' },
          keyPrefix: { type: 'string' },
          readOnly: { type: 'boolean' },
          tls: { type: 'boolean' },
          ok: { type: 'boolean' },
          error: { type: 'string' },
          durationMs: { type: 'integer' },
        },
        additionalProperties: true,
      },
    },
    readOnly: { type: 'boolean' },
    writeApproval: { type: 'boolean' },
    allowDestructive: { type: 'boolean' },
    maxKeys: { type: 'integer' },
    pool: { type: 'object', additionalProperties: true },
    executor: { type: 'object', additionalProperties: true },
    implicitLocalDefault: { type: 'boolean' },
  },
  additionalProperties: true,
}

const valueSchema = {
  type: 'object',
  properties: {
    connection: { type: 'string' },
    key: { type: 'string' },
    // redis_get devolve null quando a chave não existe.
    value: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    exists: { type: 'boolean' },
    ttl: { type: 'integer' },
    type: { type: 'string' },
    durationMs: { type: 'integer' },
  },
  additionalProperties: true,
}

const scanSchema = {
  type: 'object',
  properties: {
    connection: { type: 'string' },
    keys: { type: 'array', items: { type: 'string' } },
    count: { type: 'integer' },
    truncated: { type: 'boolean' },
    durationMs: { type: 'integer' },
  },
  additionalProperties: true,
}

const writeSchema = {
  type: 'object',
  properties: {
    connection: { type: 'string' },
    key: { type: 'string' },
    // redis_incrby devolve o novo valor do contador (número).
    value: { type: 'number' },
    added: { type: 'integer' },
    deleted: { type: 'integer' },
    // redis_set devolve null quando não há TTL.
    ttl: { oneOf: [{ type: 'integer' }, { type: 'null' }] },
    durationMs: { type: 'integer' },
  },
  additionalProperties: true,
}

const lockSchema = {
  type: 'object',
  properties: {
    connection: { type: 'string' },
    key: { type: 'string' },
    acquired: { type: 'boolean' },
    released: { type: 'boolean' },
    // redis_lock devolve null quando o lock está ocupado por outra sessão.
    token: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    heldCount: { type: 'integer' },
    durationMs: { type: 'integer' },
  },
  additionalProperties: true,
}

/**
 * Monta as definições das ferramentas de Redis. O registro mantém os serviços por conexão e a
 * configuração é lida a cada execução, de modo que uma mudança salva no painel entre em vigor
 * imediatamente.
 */
export function buildRedisTools(
  registry: RedisRegistry,
  getConfig: () => ResolvedRedisConfig,
): RedisToolDefinition[] {
  /**
   * Empresta o serviço de uma conexão.
   *
   * Antes de emprestar, o registro é sincronizado com a configuração viva: uma conexão
   * adicionada, removida ou alterada no painel passa a valer na chamada seguinte, sem reiniciar
   * o DSH e sem derrubar as conexões que não mudaram.
   */
  const serviceOf = (name?: string): RedisService => {
    registry.sync(getConfig())
    return registry.get(name)
  }

  const connectionParam = {
    type: 'string',
    description: 'Nome da conexão Redis (opcional; padrão: a primeira conexão configurada).',
  }

  const redisList: RedisToolDefinition = {
    name: 'redis_list',
    kind: 'read',
    isConcurrencySafe: () => true,
    description: 'Lista as conexões Redis configuradas e testa a conectividade em paralelo (PING). Retorna nome, destino, prefixo de chaves, estado somente leitura/TLS e o resultado do teste de saúde, além das proteções globais em vigor.',
    parameters: compileParameters({}),
    output: {
      schema: listSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        const connections = Array.isArray(rec.connections) ? rec.connections : []
        const lines = ['Conexões Redis (' + connections.length + '):']
        const bad: string[] = []
        for (const item of connections) {
          const c = asRecord(item)
          const tags: string[] = []
          if (c.readOnly === true) tags.push('somente leitura')
          if (c.tls === true) tags.push('TLS')
          const tagSuffix = tags.length > 0 ? ' [' + tags.join(', ') + ']' : ''
          lines.push('- ' + c.name + ' @ ' + c.target + tagSuffix + (c.ok === true ? ' ✅' : ' ❌ ' + String(c.error ?? '')))
          if (c.ok !== true) bad.push(String(c.name))
        }
        lines.push(
          '',
          'Proteções: somente leitura global ' + (rec.readOnly === true ? 'ligada' : 'desligada')
          + ', aprovação de escrita ' + (rec.writeApproval === true ? 'ligada' : 'desligada')
          + ', ferramentas destrutivas ' + (rec.allowDestructive === true ? 'liberadas' : 'bloqueadas')
          + ', limite de varredura ' + String(rec.maxKeys ?? 0) + ' chaves.',
        )
        if (bad.length > 0) {
          lines.push('', 'Próximo passo: corrija ' + bad.join(', ') + ' no arquivo de configuração do plugin (~/.mcode-suite/redis.json) (confira host/porta, se o serviço está ativo e as credenciais) e rode redis_list novamente para conferir.')
        } else if (rec.implicitLocalDefault === true) {
          lines.push('', 'Dica: nenhuma conexão externa está configurada até agora; está em uso o Redis local 127.0.0.1:6379/0. Para conectar sua própria instância, adicione connections no arquivo de configuração do plugin (~/.mcode-suite/redis.json).')
        }
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute() {
      const cfg = getConfig()
      const rows = await Promise.all(cfg.connections.map(async (connection) => {
        const service = serviceOf(connection.name)
        const t0 = performance.now()
        const entry: Record<string, unknown> = {
          name: connection.name,
          target: connection.host + ':' + connection.port + '/' + connection.db,
          keyPrefix: connection.keyPrefix,
          readOnly: cfg.readOnly || connection.readOnly,
          tls: connection.tls !== false,
        }
        try {
          await service.ping()
          entry.ok = true
          entry.error = ''
        } catch (error) {
          entry.ok = false
          entry.error = annotateRedisError(error).message
        }
        entry.durationMs = Math.max(0, Math.round(performance.now() - t0))
        return entry
      }))
      const pool = cfg.connections.length > 0 ? serviceOf(cfg.connections[0].name).stats().pool : undefined
      const executor = cfg.connections.length > 0 ? serviceOf(cfg.connections[0].name).stats().executor : undefined
      return {
        connections: rows,
        readOnly: cfg.readOnly,
        writeApproval: cfg.writeApproval,
        allowDestructive: cfg.tools.allowDestructive,
        maxKeys: cfg.maxKeys,
        ...(pool !== undefined ? { pool } : {}),
        ...(executor !== undefined ? { executor } : {}),
        ...(cfg.implicitLocalDefault === true ? { implicitLocalDefault: true } : {}),
      }
    },
    timeoutMs: 30000,
  }

  const redisGet: RedisToolDefinition = {
    name: 'redis_get',
    kind: 'read',
    isConcurrencySafe: () => true,
    description: 'Lê o valor de uma chave Redis (o conteúdo é desserializado conforme o codec da conexão: JSON vira objeto, string vira texto). Devolve o valor e se a chave existe.',
    parameters: compileParameters({
      key: { type: 'string', required: true, description: 'A chave Redis (obrigatória).' },
      connection: connectionParam,
    }),
    output: {
      schema: valueSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        if (rec.exists !== true) {
          return [{ type: 'text', text: 'A chave "' + String(rec.key ?? '') + '" não existe na conexão ' + String(rec.connection ?? '') + '.' }]
        }
        return [{ type: 'text', text: 'Chave "' + String(rec.key ?? '') + '" (' + String(rec.connection ?? '') + '): ' + JSON.stringify(rec.value) }]
      },
    },
    async execute(rawArgs) {
      const args = asRecord(rawArgs)
      const key = requiredString(args, 'key', 'chave')
      const service = serviceOf(optionalString(args, 'connection'))
      const t0 = performance.now()
      const value = await service.get(key)
      return {
        connection: service.connectionName,
        key,
        value: value === null ? null : JSON.stringify(value),
        exists: value !== null,
        durationMs: Math.max(0, Math.round(performance.now() - t0)),
      }
    },
    timeoutMs: 15000,
  }

  const redisSet: RedisToolDefinition = {
    name: 'redis_set',
    kind: 'write',
    description: 'Grava um valor em uma chave Redis, com TTL opcional em segundos. O valor é interpretado como JSON quando o conteúdo é JSON válido; caso contrário é gravado como texto. Quando writeApproval está ligado, a gravação exige confirmação humana antes de acontecer.',
    parameters: compileParameters({
      key: { type: 'string', required: true, description: 'A chave Redis (obrigatória).' },
      value: { type: 'string', required: true, description: 'Valor a gravar (JSON quando interpretável; texto puro caso contrário).' },
      ttlSeconds: { type: 'integer', description: 'Tempo de vida da chave em segundos (opcional; sem ele a chave não expira).' },
      connection: connectionParam,
    }),
    output: {
      schema: writeSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        const ttl = typeof rec.ttl === 'number' && rec.ttl > 0 ? ' (expira em ' + rec.ttl + 's)' : ''
        return [{ type: 'text', text: 'Chave "' + String(rec.key ?? '') + '" gravada na conexão ' + String(rec.connection ?? '') + ttl + '.' }]
      },
    },
    async execute(rawArgs) {
      const args = asRecord(rawArgs)
      const key = requiredString(args, 'key', 'chave')
      const value = parseToolValue(requiredString(args, 'value', 'valor'))
      const ttlSeconds = optionalPositiveInteger(args, 'ttlSeconds')
      const service = serviceOf(optionalString(args, 'connection'))
      const t0 = performance.now()
      await service.set(key, value, ttlSeconds !== undefined ? { ex: ttlSeconds } : undefined)
      return {
        connection: service.connectionName,
        key,
        ok: true,
        ttl: ttlSeconds ?? null,
        durationMs: Math.max(0, Math.round(performance.now() - t0)),
      }
    },
    timeoutMs: 15000,
  }

  const redisDel: RedisToolDefinition = {
    name: 'redis_del',
    kind: 'destructive',
    description: 'Apaga uma ou mais chaves Redis e devolve quantas foram removidas. É uma operação destrutiva: só fica disponível quando tools.allowDestructive está ligado, e ainda exige confirmação quando writeApproval está ligado.',
    parameters: compileParameters({
      keys: {
        type: 'array',
        required: true,
        description: 'Chaves a apagar (ao menos 1).',
        items: { type: 'string' },
      },
      connection: connectionParam,
    }),
    output: {
      schema: writeSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        const deleted = typeof rec.deleted === 'number' ? rec.deleted : 0
        const tail = deleted === 0 ? '\nAtenção: nenhuma chave foi removida (talvez já não existissem).' : ''
        return [{ type: 'text', text: deleted + ' chave(s) apagada(s) na conexão ' + String(rec.connection ?? '') + '.' + tail }]
      },
    },
    async execute(rawArgs) {
      const args = asRecord(rawArgs)
      const keys = optionalKeyList(args, 'keys')
      const service = serviceOf(optionalString(args, 'connection'))
      const t0 = performance.now()
      const deleted = await service.del(keys)
      return {
        connection: service.connectionName,
        keys,
        deleted,
        durationMs: Math.max(0, Math.round(performance.now() - t0)),
      }
    },
    timeoutMs: 15000,
  }

  const redisScan: RedisToolDefinition = {
    name: 'redis_scan',
    kind: 'read',
    description: 'Lista chaves Redis por padrão glob usando o cursor seguro SCAN (nunca usa KEYS, que bloquearia o servidor). Devolve no máximo maxKeys chaves e informa quando o resultado foi truncado.',
    parameters: compileParameters({
      match: { type: 'string', description: 'Padrão glob das chaves (ex.: usuario:*; padrão: *).', default: '*' },
      limit: { type: 'integer', description: 'Quantidade máxima de chaves devolvidas (opcional; limitado por maxKeys).' },
      connection: connectionParam,
    }),
    output: {
      schema: scanSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        const keys = Array.isArray(rec.keys) ? rec.keys.map(String) : []
        const header = 'Varredura na conexão ' + String(rec.connection ?? '') + ': ' + keys.length + ' chave(s)'
          + (rec.truncated === true ? ' (resultado truncado pelo limite; refine o padrão para ver o resto)' : '') + '.'
        if (keys.length === 0) return [{ type: 'text', text: header }]
        return [{ type: 'text', text: header + '\n' + keys.join('\n') }]
      },
    },
    async execute(rawArgs, exec) {
      const args = asRecord(rawArgs)
      const cfg = getConfig()
      const requestedLimit = optionalPositiveInteger(args, 'limit')
      const limit = Math.min(cfg.maxKeys, requestedLimit ?? cfg.maxKeys)
      const match = optionalString(args, 'match') ?? '*'
      const service = serviceOf(optionalString(args, 'connection'))
      const signal = executionSignal(exec)
      const t0 = performance.now()
      const keys: string[] = []
      for await (const key of service.scan({ match, count: 200 })) {
        signal?.throwIfAborted()
        keys.push(key)
        if (keys.length >= limit) break
      }
      return {
        connection: service.connectionName,
        match,
        keys,
        count: keys.length,
        truncated: keys.length >= limit,
        durationMs: Math.max(0, Math.round(performance.now() - t0)),
      }
    },
    timeoutMs: 30000,
  }

  const redisExists: RedisToolDefinition = {
    name: 'redis_exists',
    kind: 'read',
    isConcurrencySafe: () => true,
    description: 'Verifica se uma chave Redis existe.',
    parameters: compileParameters({
      key: { type: 'string', required: true, description: 'A chave Redis (obrigatória).' },
      connection: connectionParam,
    }),
    output: {
      schema: valueSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        return [{ type: 'text', text: 'A chave "' + String(rec.key ?? '') + '" ' + (rec.exists === true ? 'existe' : 'não existe') + ' na conexão ' + String(rec.connection ?? '') + '.' }]
      },
    },
    async execute(rawArgs) {
      const args = asRecord(rawArgs)
      const key = requiredString(args, 'key', 'chave')
      const service = serviceOf(optionalString(args, 'connection'))
      return { connection: service.connectionName, key, exists: await service.exists(key) }
    },
    timeoutMs: 15000,
  }

  const redisTtl: RedisToolDefinition = {
    name: 'redis_ttl',
    kind: 'read',
    isConcurrencySafe: () => true,
    description: 'Devolve o tempo restante de expiração de uma chave, em segundos (-1 = sem expiração, -2 = chave inexistente).',
    parameters: compileParameters({
      key: { type: 'string', required: true, description: 'A chave Redis (obrigatória).' },
      connection: connectionParam,
    }),
    output: {
      schema: valueSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        const ttl = typeof rec.ttl === 'number' ? rec.ttl : -2
        const meaning = ttl >= 0 ? ttl + 's restantes' : (ttl === -1 ? 'sem expiração' : 'chave inexistente')
        return [{ type: 'text', text: 'TTL de "' + String(rec.key ?? '') + '" (conexão ' + String(rec.connection ?? '') + '): ' + meaning + '.' }]
      },
    },
    async execute(rawArgs) {
      const args = asRecord(rawArgs)
      const key = requiredString(args, 'key', 'chave')
      const service = serviceOf(optionalString(args, 'connection'))
      return { connection: service.connectionName, key, ttl: await service.ttl(key, 's') }
    },
    timeoutMs: 15000,
  }

  const redisType: RedisToolDefinition = {
    name: 'redis_type',
    kind: 'read',
    isConcurrencySafe: () => true,
    description: 'Devolve o tipo do dado guardado na chave (string / list / set / zset / hash / none).',
    parameters: compileParameters({
      key: { type: 'string', required: true, description: 'A chave Redis (obrigatória).' },
      connection: connectionParam,
    }),
    output: {
      schema: valueSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        return [{ type: 'text', text: 'Tipo de "' + String(rec.key ?? '') + '" (conexão ' + String(rec.connection ?? '') + '): ' + String(rec.type ?? 'none') + '.' }]
      },
    },
    async execute(rawArgs) {
      const args = asRecord(rawArgs)
      const key = requiredString(args, 'key', 'chave')
      const service = serviceOf(optionalString(args, 'connection'))
      return { connection: service.connectionName, key, type: await service.type(key) }
    },
    timeoutMs: 15000,
  }

  const redisHGetAll: RedisToolDefinition = {
    name: 'redis_hgetall',
    kind: 'read',
    isConcurrencySafe: () => true,
    description: 'Devolve todos os pares campo/valor de um hash Redis.',
    parameters: compileParameters({
      key: { type: 'string', required: true, description: 'A chave do hash Redis (obrigatória).' },
      connection: connectionParam,
    }),
    output: {
      schema: {
        type: 'object',
        properties: {
          connection: { type: 'string' },
          key: { type: 'string' },
          value: { type: 'object', additionalProperties: true },
          fieldCount: { type: 'integer' },
        },
        additionalProperties: true,
      },
      render: (_args, value) => {
        const rec = asRecord(value)
        const fields = asRecord(rec.value)
        const keys = Object.keys(fields)
        if (keys.length === 0) {
          return [{ type: 'text', text: 'O hash "' + String(rec.key ?? '') + '" está vazio ou não existe (conexão ' + String(rec.connection ?? '') + ').' }]
        }
        const lines = ['Hash "' + String(rec.key ?? '') + '" (conexão ' + String(rec.connection ?? '') + '), ' + keys.length + ' campo(s):']
        for (const field of keys) lines.push('- ' + field + ': ' + JSON.stringify(fields[field]))
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute(rawArgs) {
      const args = asRecord(rawArgs)
      const key = requiredString(args, 'key', 'chave')
      const service = serviceOf(optionalString(args, 'connection'))
      const value = await service.hGetAll<unknown>(key)
      return { connection: service.connectionName, key, value, fieldCount: Object.keys(value).length }
    },
    timeoutMs: 15000,
  }

  const redisHSet: RedisToolDefinition = {
    name: 'redis_hset',
    kind: 'write',
    description: 'Grava um campo de um hash Redis. O valor é interpretado como JSON quando o conteúdo é JSON válido. Quando writeApproval está ligado, a gravação exige confirmação humana.',
    parameters: compileParameters({
      key: { type: 'string', required: true, description: 'A chave do hash Redis (obrigatória).' },
      field: { type: 'string', required: true, description: 'O campo do hash (obrigatório).' },
      value: { type: 'string', required: true, description: 'Valor do campo (JSON quando interpretável; texto puro caso contrário).' },
      connection: connectionParam,
    }),
    output: {
      schema: writeSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        const added = rec.added === 1 ? 'campo criado' : 'campo atualizado'
        return [{ type: 'text', text: 'Hash "' + String(rec.key ?? '') + '" campo "' + String(rec.field ?? '') + '" gravado na conexão ' + String(rec.connection ?? '') + ' (' + added + ').' }]
      },
    },
    async execute(rawArgs) {
      const args = asRecord(rawArgs)
      const key = requiredString(args, 'key', 'chave')
      const field = requiredString(args, 'field', 'campo')
      const value = parseToolValue(requiredString(args, 'value', 'valor'))
      const service = serviceOf(optionalString(args, 'connection'))
      const t0 = performance.now()
      const added = await service.hSet(key, field, value)
      return {
        connection: service.connectionName,
        key,
        field,
        added,
        durationMs: Math.max(0, Math.round(performance.now() - t0)),
      }
    },
    timeoutMs: 15000,
  }

  const redisIncrBy: RedisToolDefinition = {
    name: 'redis_incrby',
    kind: 'write',
    description: 'Incrementa atomicamente um contador Redis (use valor negativo para decrementar). A chave deve ser um contador válido: com o codec json, um valor gravado por redis_set fica como texto JSON e não serve de contador. Quando writeApproval está ligado, a alteração exige confirmação humana.',
    parameters: compileParameters({
      key: { type: 'string', required: true, description: 'A chave do contador (obrigatória).' },
      amount: { type: 'integer', description: 'Quanto incrementar (padrão 1; negativo decrementa). O Redis só aceita inteiros aqui.', default: 1 },
      connection: connectionParam,
    }),
    output: {
      schema: writeSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        return [{ type: 'text', text: 'Contador "' + String(rec.key ?? '') + '" na conexão ' + String(rec.connection ?? '') + ': novo valor ' + String(rec.value ?? 0) + '.' }]
      },
    },
    async execute(rawArgs) {
      const args = asRecord(rawArgs)
      const key = requiredString(args, 'key', 'chave')
      const rawAmount = args.amount
      if (rawAmount !== undefined && typeof rawAmount !== 'number') {
        throw new Error('O parâmetro amount deve ser um número.')
      }
      // O INCRBY do Redis só aceita inteiros: um valor fracionário seria recusado pelo servidor
      // com uma mensagem que não ajuda. A validação aqui diz o que ajustar.
      if (typeof rawAmount === 'number' && !Number.isInteger(rawAmount)) {
        throw new Error('O parâmetro amount deve ser um número inteiro (o contador do Redis só aceita inteiros).')
      }
      const amount = typeof rawAmount === 'number' ? rawAmount : 1
      const service = serviceOf(optionalString(args, 'connection'))
      const t0 = performance.now()
      const value = await service.incrBy(key, amount)
      return {
        connection: service.connectionName,
        key,
        value,
        durationMs: Math.max(0, Math.round(performance.now() - t0)),
      }
    },
    timeoutMs: 15000,
  }

  const redisLock: RedisToolDefinition = {
    name: 'redis_lock',
    kind: 'lock',
    description: 'Adquire um lock distribuído no Redis, renovado automaticamente por uma rotina enquanto a sessão o retiver. Devolve o token opaco que deve ser passado ao redis_unlock. Segue o modo somente leitura, mas não pede confirmação (é uma primitiva de coordenação com TTL).',
    parameters: compileParameters({
      key: { type: 'string', required: true, description: 'A chave do lock (obrigatória).' },
      ttlSeconds: { type: 'integer', description: 'Tempo de vida do lock em segundos (padrão 30).', default: 30 },
      connection: connectionParam,
    }),
    output: {
      schema: lockSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        if (rec.acquired !== true) {
          return [{ type: 'text', text: 'Não foi possível adquirir o lock "' + String(rec.key ?? '') + '" (conexão ' + String(rec.connection ?? '') + '): outra sessão já o detém.' }]
        }
        return [{ type: 'text', text: 'Lock "' + String(rec.key ?? '') + '" adquirido na conexão ' + String(rec.connection ?? '') + '. Token: ' + String(rec.token ?? '') + '. Libere-o com redis_unlock ao terminar.' }]
      },
    },
    async execute(rawArgs) {
      const args = asRecord(rawArgs)
      const key = requiredString(args, 'key', 'chave')
      const rawTtl = args.ttlSeconds
      if (rawTtl !== undefined && (typeof rawTtl !== 'number' || rawTtl <= 0)) {
        throw new Error('O parâmetro ttlSeconds deve ser um número maior que 0.')
      }
      const ttl = typeof rawTtl === 'number' ? rawTtl : 30
      const service = serviceOf(optionalString(args, 'connection'))
      const t0 = performance.now()
      const token = await service.lock.tryLock(key, ttl, 's')
      return {
        connection: service.connectionName,
        key,
        acquired: token !== null,
        token: token?.value ?? null,
        heldCount: service.lock.heldCount,
        durationMs: Math.max(0, Math.round(performance.now() - t0)),
      }
    },
    timeoutMs: 15000,
  }

  const redisUnlock: RedisToolDefinition = {
    name: 'redis_unlock',
    kind: 'lock',
    description: 'Libera um lock Redis adquirido com redis_lock, usando o token devolvido na aquisição. A liberação só acontece se o token ainda for o dono do lock. Segue o modo somente leitura, mas não pede confirmação.',
    parameters: compileParameters({
      key: { type: 'string', required: true, description: 'A chave do lock (obrigatória).' },
      token: { type: 'string', required: true, description: 'O token devolvido pelo redis_lock (obrigatório).' },
      connection: connectionParam,
    }),
    output: {
      schema: lockSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        return [{ type: 'text', text: (rec.released === true ? 'Lock "' : 'Não foi possível liberar o lock "') + String(rec.key ?? '') + '" (conexão ' + String(rec.connection ?? '') + ').' }]
      },
    },
    async execute(rawArgs) {
      const args = asRecord(rawArgs)
      const key = requiredString(args, 'key', 'chave')
      const tokenValue = requiredString(args, 'token', 'token')
      const service = serviceOf(optionalString(args, 'connection'))
      const t0 = performance.now()
      const released = await service.lock.unlock(key, {
        key,
        value: tokenValue,
        ttlMs: 0,
        acquiredAt: 0,
      })
      return {
        connection: service.connectionName,
        key,
        released,
        heldCount: service.lock.heldCount,
        durationMs: Math.max(0, Math.round(performance.now() - t0)),
      }
    },
    timeoutMs: 15000,
  }

  const all: RedisToolDefinition[] = [
    redisList,
    redisGet,
    redisSet,
    redisDel,
    redisScan,
    redisExists,
    redisTtl,
    redisType,
    redisHGetAll,
    redisHSet,
    redisIncrBy,
    redisLock,
    redisUnlock,
  ]

  // Todas as ferramentas são registradas, inclusive a destrutiva: o gate `tools/pre-execute`
  // decide em tempo de execução conforme `tools.allowDestructive`, o que permite ligar a
  // ferramenta destrutiva sem reiniciar o servidor.
  assertToolKindsConsistent(all)
  return all
}

/**
 * Confere que a classificação declarada em cada definição bate com a classificação por nome e que
 * o conjunto de ferramentas é exatamente o esperado.
 *
 * A verificação roda na montagem, e não no desenvolvimento: se alguém acrescentar uma
 * ferramenta e esquecer de classificá-la, o plugin recusa a carga em vez de deixar a ferramenta
 * nova passar sem aprovação.
 */
function assertToolKindsConsistent(definitions: RedisToolDefinition[]): void {
  const names = definitions.map((def) => def.name)
  const expected = [...REDIS_TOOL_NAMES].sort()
  const actual = [...names].sort()
  if (expected.length !== actual.length || expected.some((name, i) => name !== actual[i])) {
    throw new Error(
      'As ferramentas registradas do Redis não batem com REDIS_TOOL_NAMES. '
      + 'Esperado: ' + expected.join(', ') + '. Encontrado: ' + actual.join(', ') + '.',
    )
  }
  for (const def of definitions) {
    const byName = redisToolKind(def.name)
    if (byName !== def.kind) {
      throw new Error(
        'A ferramenta ' + def.name + ' está classificada como "' + def.kind
        + '", mas a classificação por nome é "' + byName + '". '
        + 'As duas precisam concordar, ou o gate de aprovação pode liberar uma escrita.',
      )
    }
  }
}
