/**
 * Tipos compartilhados do mcode-redis: unidade de tempo, topologias, codificadores, métricas e
 * o token opaco de posse de um lock distribuído.
 *
 * @module mcode-redis/types
 */

/** Unidade de tempo das APIs de TTL/expiração. Normalizada internamente para milissegundos. */
export type TimeUnit = 'ms' | 's' | 'm' | 'h' | 'd'

/** Papel da conexão no pool: separa o tráfego comum do tráfego bloqueante e pub/sub. */
export type ConnKind = 'default' | 'blocking' | 'pubsub'

/**
 * Topologia de conexão. Somente `standalone` é implementada nesta versão; `sentinel` e `cluster`
 * são pontos de extensão reservados e falham de forma explícita em vez de conectarem errado.
 */
export type Topology = 'standalone' | 'sentinel' | 'cluster'

/** Estratégia de serialização dos valores gravados no Redis. */
export type ValueEncoding = 'json' | 'string' | 'raw'

/** Política aplicada quando a fila do executor satura. */
export type RejectPolicy = 'abort' | 'discardOldest' | 'callerRuns'

/** Fotografia do pool de conexões. */
export interface PoolStats {
  active: number
  idle: number
  waiting: number
  /** Conexões vivas no total (ativas + ociosas + em teste de saúde). */
  total: number
  created: number
  destroyed: number
}

/** Fotografia do executor de tarefas. */
export interface ExecutorMetrics {
  active: number
  queued: number
  completed: number
  rejected: number
  timedOut: number
  retried: number
}

/** Opções de `set`, espelhando `SET key value [EX|PX] [NX|XX]`. */
export interface SetOptions {
  /** Expiração em segundos. */
  ex?: number
  /** Expiração em milissegundos. */
  px?: number
  /** Grava somente se a chave ainda não existir. */
  nx?: boolean
  /** Grava somente se a chave já existir. */
  xx?: boolean
}

/** Opções da varredura por cursor (`SCAN`). */
export interface ScanOptions {
  /** Padrão glob, por exemplo `user:*`. */
  match?: string
  /** Quantidade aproximada de chaves devolvidas por iteração do SCAN. */
  count?: number
  /** Filtro por tipo do Redis (argumento `TYPE` do SCAN, Redis >= 6.0). */
  type?: string
}

/** Token opaco que prova a posse de um lock distribuído. */
export interface LockToken {
  /** Chave lógica (sem prefixo). */
  readonly key: string
  /** Valor aleatório guardado no Redis; prova a posse. */
  readonly value: string
  /** TTL do lock em milissegundos. */
  readonly ttlMs: number
  /** Instante (epoch ms) da aquisição. */
  readonly acquiredAt: number
}

/** Opções de `withLock`. */
export interface WithLockOptions {
  /** TTL do lock; padrão `lock.defaultTtlMs`. */
  ttl?: number
  /** Unidade do TTL. */
  unit?: TimeUnit
  /** Intervalo entre tentativas quando o lock está ocupado. */
  retryInterval?: number
  /** Quantidade máxima de tentativas quando o lock está ocupado. */
  retryCount?: number
  /** Chamado quando a renovação falha e o lock é perdido para outro dono. */
  onLost?: (key: string) => void
}

/**
 * Erro do plugin, com causa opcional para diagnóstico. Toda falha previsível do plugin
 * (topologia não suportada, pool fechado, tempo limite estourado) é sinalizada com esta classe,
 * o que permite ao host differentiate falha de operação de falha de ambiente.
 */
/** Encanerador de pipeline: enfileira comandos e os envia em uma única ida ao servidor. */
export interface RedisPipeline {
  get(key: string): RedisPipeline
  set(key: string, value: unknown, opts?: SetOptions): RedisPipeline
  del(key: string | string[]): RedisPipeline
  exec(): Promise<unknown[]>
}

/**
 * Encanerador de transação: os comandos enfileirados são executados dentro de MULTI/EXEC, sem que
 * outro cliente intercale comandos entre eles.
 */
export interface RedisTransaction {
  get(key: string): RedisTransaction
  set(key: string, value: unknown, opts?: SetOptions): RedisTransaction
  del(key: string | string[]): RedisTransaction
  exec(): Promise<unknown[]>
}

export class RedisPluginError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message)
    this.name = 'RedisPluginError'
    if (options?.cause !== undefined) {
      ;(this as { cause?: unknown }).cause = options.cause
    }
  }
}

/** Milissegundos por unidade de {@link TimeUnit}. */
const UNIT_MS: Record<TimeUnit, number> = {
  ms: 1,
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
}

/** Normaliza uma duração para milissegundos. */
export function toMillis(duration: number, unit: TimeUnit = 'ms'): number {
  const factor = UNIT_MS[unit]
  return Math.round(duration * factor)
}
