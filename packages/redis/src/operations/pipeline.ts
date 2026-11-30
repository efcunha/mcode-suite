/**
 * Pipeline e transação: enfileiram comandos para uma única ida ao servidor.
 *
 * - `pipeline()` executa os comandos em lote, sem atomicidade;
 * - `multi()` executa os comandos dentro de MULTI/EXEC, sem que outro cliente intercale comandos.
 *
 * Em ambos os casos `exec()` devolve a saída crua dos comandos (ainda codificada); desserialize
 * manualmente quando precisar do valor tipado.
 *
 * @module mcode-redis/operations/pipeline
 */
import type { RedisClient } from '../connection/factory.js'
import type { RedisPipeline, RedisTransaction, SetOptions } from '../types.js'
import { ek, ev, run, type OpsContext } from './context.js'

// Tipo estrutural local, para não depender do ChainableCommand do ioredis.
// pipeline() e multi() devolvem encadeadores com esta mesma forma.
type Chain = {
  get(key: string): unknown
  set(...args: unknown[]): unknown
  del(...args: unknown[]): unknown
  exec(): Promise<Array<[Error | null, unknown]> | null>
}

/** A superfície de comandos compartilhada por pipeline e transação. */
interface Chainable {
  get(key: string): Chainable
  set(key: string, value: unknown, opts?: SetOptions): Chainable
  del(key: string | string[]): Chainable
  exec(): Promise<unknown[]>
}

/**
 * Enfileira comandos e os envia em uma única ida ao servidor. `begin` escolhe o encadeador
 * subjacente: `pipeline()` para um lote simples, `multi()` para uma transação atômica.
 */
function buildChainable(ctx: OpsContext, begin: (c: RedisClient) => Chain): Chainable {
  const queue: Array<(p: Chain) => void> = []

  const api: Chainable = {
    get(key: string) {
      queue.push((p) => p.get(ek(ctx, key)))
      return api
    },
    set(key: string, value: unknown, opts?: SetOptions) {
      const args: unknown[] = [ek(ctx, key), ev(ctx, value)]
      if (opts?.ex !== undefined) args.push('EX', opts.ex)
      else if (opts?.px !== undefined) args.push('PX', opts.px)
      if (opts?.nx) args.push('NX')
      if (opts?.xx) args.push('XX')
      queue.push((p) => p.set(...args))
      return api
    },
    del(key: string | string[]) {
      const keys = (Array.isArray(key) ? key : [key]).map((k) => ek(ctx, k))
      queue.push((p) => p.del(...keys))
      return api
    },
    async exec() {
      return run(ctx, async (c) => {
        const p = begin(c)
        for (const enqueue of queue) enqueue(p)
        const results = await p.exec()
        if (!results) return []
        return results.map(([err, val]) => {
          if (err) throw err
          return val
        })
      })
    },
  }
  return api
}

/** Lote de comandos executado em uma única ida ao servidor. */
export function createPipeline(ctx: OpsContext): RedisPipeline {
  return buildChainable(ctx, (c) => c.pipeline() as unknown as Chain) as unknown as RedisPipeline
}

/** Transação atômica MULTI/EXEC: os comandos são aplicados sem que outro cliente intercale. */
export function createTransaction(ctx: OpsContext): RedisTransaction {
  return buildChainable(ctx, (c) => c.multi() as unknown as Chain) as unknown as RedisTransaction
}

/**
 * Executa um script Lua de forma atômica (usado na liberação e na renovação do lock).
 * `numKeys` corresponde ao `EVAL script numkeys key... arg...` do Redis.
 */
export function evalScript<T>(
  ctx: OpsContext,
  script: string,
  keys: string[],
  args: Array<string | number>,
): Promise<T> {
  return run(
    ctx,
    (c) =>
      (c as unknown as {
        eval: (...a: unknown[]) => Promise<unknown>
      }).eval(script, keys.length, ...keys, ...args) as Promise<T>,
    { retryable: false },
  )
}
