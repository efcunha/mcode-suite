/**
 * Operações de lista: empilhamento, corte, ranges e bloqueio.
 *
 * @module mcode-redis/operations/list
 */
import { dv, ek, ev, run, runDedicated, type OpsContext } from './context.js'

/** Operações de lista do mcode-redis. */
export function listOps(ctx: OpsContext) {
  return {
    /** Empilha valores no início da lista. */
    async lPush(key: string, ...values: unknown[]): Promise<number> {
      const k = ek(ctx, key)
      if (values.length === 0) return 0
      const encoded = values.map((v) => ev(ctx, v))
      return run(ctx, (c) => (c.lpush as (...a: unknown[]) => Promise<number>)(k, ...encoded))
    },

    /** Empilha valores no fim da lista. */
    async rPush(key: string, ...values: unknown[]): Promise<number> {
      const k = ek(ctx, key)
      if (values.length === 0) return 0
      const encoded = values.map((v) => ev(ctx, v))
      return run(ctx, (c) => (c.rpush as (...a: unknown[]) => Promise<number>)(k, ...encoded))
    },

    /** Remove e devolve o primeiro elemento da lista. */
    async lPop<T>(key: string): Promise<T | null> {
      const k = ek(ctx, key)
      const raw = await run(ctx, (c) => c.lpop(k) as Promise<string | null>)
      return dv<T>(ctx, raw)
    },

    /** Remove e devolve o último elemento da lista. */
    async rPop<T>(key: string): Promise<T | null> {
      const k = ek(ctx, key)
      const raw = await run(ctx, (c) => c.rpop(k) as Promise<string | null>)
      return dv<T>(ctx, raw)
    },

    /** Comprimento da lista. */
    async lLen(key: string): Promise<number> {
      const k = ek(ctx, key)
      return run(ctx, (c) => c.llen(k), { retryable: true })
    },

    /** Intervalo de elementos da lista. */
    async lRange<T>(key: string, start: number, stop: number): Promise<T[]> {
      const k = ek(ctx, key)
      const rows = await run(ctx, (c) => c.lrange(k, start, stop) as Promise<string[]>, {
        retryable: true,
      })
      return rows.map((r) => dv<T>(ctx, r)) as T[]
    },

    /** Elemento da lista na posição informada. */
    async lIndex<T>(key: string, index: number): Promise<T | null> {
      const k = ek(ctx, key)
      const raw = await run(ctx, (c) => c.lindex(k, index) as Promise<string | null>, {
        retryable: true,
      })
      return dv<T>(ctx, raw)
    },

    /** Grava o elemento na posição informada. */
    async lSet(key: string, index: number, value: unknown): Promise<void> {
      const k = ek(ctx, key)
      await run(ctx, (c) => c.lset(k, index, ev(ctx, value)))
    },

    /** Remove ocorrências de um valor na lista. */
    async lRem(key: string, count: number, value: unknown): Promise<number> {
      const k = ek(ctx, key)
      return run(ctx, (c) => c.lrem(k, count, ev(ctx, value)))
    },

    /** Corta a lista para o intervalo informado. */
    async lTrim(key: string, start: number, stop: number): Promise<void> {
      const k = ek(ctx, key)
      await run(ctx, (c) => c.ltrim(k, start, stop))
    },

    /**
     * Espera por um elemento no início da lista, usando uma conexão dedicada para nunca bloquear
     * por head-of-line os comandos comuns. `timeoutSec` igual a 0 espera indefinidamente.
     */
    async blPop<T>(key: string, timeoutSec = 0): Promise<[string, T] | null> {
      const k = ek(ctx, key)
      const res = await runDedicated(
        ctx,
        'blocking',
        (c) => c.blpop(k, timeoutSec) as Promise<[string, string] | null>,
        { timeoutMs: timeoutSec > 0 ? (timeoutSec + 5) * 1000 : 0 },
      )
      return res ? [res[0], dv<T>(ctx, res[1]) as T] : null
    },

    /** Espera por um elemento no fim da lista, usando uma conexão dedicada. */
    async brPop<T>(key: string, timeoutSec = 0): Promise<[string, T] | null> {
      const k = ek(ctx, key)
      const res = await runDedicated(
        ctx,
        'blocking',
        (c) => c.brpop(k, timeoutSec) as Promise<[string, string] | null>,
        { timeoutMs: timeoutSec > 0 ? (timeoutSec + 5) * 1000 : 0 },
      )
      return res ? [res[0], dv<T>(ctx, res[1]) as T] : null
    },
  }
}

export type ListOps = ReturnType<typeof listOps>
