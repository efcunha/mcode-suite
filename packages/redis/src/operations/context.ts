/**
 * Dependências compartilhadas por todos os módulos de operação do mcode-redis.
 *
 * @module mcode-redis/operations/context
 */
import type { Codec } from '../codec/index.js'
import type { RedisClient } from '../connection/factory.js'
import type { ConnectionPool } from '../connection/pool.js'
import type { SubmitOptions, TaskExecutor } from '../executor/task-executor.js'

/** Dependências passadas a cada módulo de operação. */
export interface OpsContext {
  pool: ConnectionPool
  codec: Codec
  executor: TaskExecutor
}

/**
 * Executa um comando Redis sob o controle de admissão do executor, tomando e devolvendo uma
 * conexão do pool. `retryable` só deve ser marcado para comandos idempotentes.
 *
 * O AbortSignal do executor (disparado no timeout) é ligado à alça: no abort a conexão é
 * destruída à força, para que o comando em voo rejeite e a conexão (possivelmente travada) nunca
 * volte ao pool. Sem isso, um comando estourado contra um Redis inalcançável vazaria a conexão e
 * acabaria esgotando o pool.
 */
export function run<T>(
  ctx: OpsContext,
  cmd: (client: RedisClient) => Promise<T>,
  opts?: SubmitOptions,
): Promise<T> {
  return ctx.executor.submit(async (signal) => {
    const lease = await ctx.pool.acquire('default', signal)
    let aborted = false
    const onAbort = () => {
      aborted = true
      lease.destroy()
    }
    if (signal.aborted) onAbort()
    else signal.addEventListener('abort', onAbort, { once: true })
    try {
      return await cmd(lease.client)
    } finally {
      signal.removeEventListener('abort', onAbort)
      if (!aborted) lease.release()
    }
  }, opts)
}

/** Como {@link run}, mas toma uma conexão dedicada (tráfego bloqueante ou pub/sub). */
export function runDedicated<T>(
  ctx: OpsContext,
  kind: 'blocking' | 'pubsub',
  cmd: (client: RedisClient) => Promise<T>,
  opts?: SubmitOptions,
): Promise<T> {
  return ctx.executor.submit(async (signal) => {
    const lease = await ctx.pool.acquire(kind, signal)
    let aborted = false
    const onAbort = () => {
      aborted = true
      lease.destroy()
    }
    if (signal.aborted) onAbort()
    else signal.addEventListener('abort', onAbort, { once: true })
    try {
      return await cmd(lease.client)
    } finally {
      signal.removeEventListener('abort', onAbort)
      if (!aborted) lease.release()
    }
  }, opts)
}

/** Codifica uma chave de saída (aplica o prefixo de namespace). */
export function ek(ctx: OpsContext, key: string): string {
  return ctx.codec.keys.serialize(key)
}

/** Decodifica uma chave de entrada (remove o prefixo de namespace). */
export function dk(ctx: OpsContext, raw: string): string {
  return ctx.codec.keys.deserialize(raw)
}

/** Serializa um valor de saída. */
export function ev(ctx: OpsContext, value: unknown): string | Buffer {
  return ctx.codec.values.serialize(value)
}

/** Desserializa um valor de entrada. */
export function dv<T>(ctx: OpsContext, raw: string | Buffer | null): T | null {
  return ctx.codec.values.deserialize<T>(raw)
}
