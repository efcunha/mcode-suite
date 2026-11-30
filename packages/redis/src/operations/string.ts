/**
 * Operações de string: leitura, escrita com TTL, contadores e operações em lote.
 *
 * @module mcode-redis/operations/string
 */
import type { SetOptions, TimeUnit } from '../types.js'
import { toMillis } from '../types.js'
import { dv, ek, ev, run, type OpsContext } from './context.js'

/** Chamada frouxa para métodos do ioredis com sobrecargas complexas (por exemplo, SET). */
type AnyCall = (...args: unknown[]) => Promise<unknown>

/** Operações de string do mcode-redis. */
export function stringOps(ctx: OpsContext) {
  function setArgs(opts?: SetOptions): Array<string | number> {
    const args: Array<string | number> = []
    if (!opts) return args
    if (opts.ex !== undefined) args.push('EX', opts.ex)
    else if (opts.px !== undefined) args.push('PX', opts.px)
    if (opts.nx) args.push('NX')
    if (opts.xx) args.push('XX')
    return args
  }

  return {
    /** Lê o valor de uma chave, desserializado conforme o codec. */
    async get<T>(key: string): Promise<T | null> {
      const k = ek(ctx, key)
      const raw = await run(ctx, (c) => c.get(k) as Promise<string | null>, { retryable: true })
      return dv<T>(ctx, raw)
    },

    /** Grava uma chave; aceita TTL (ex/px) e as condições NX/XX. */
    async set(key: string, value: unknown, opts?: SetOptions): Promise<'OK' | null> {
      const k = ek(ctx, key)
      const v = ev(ctx, value)
      const extra = setArgs(opts)
      return run(
        ctx,
        (c) => (c.set as AnyCall)(k, v, ...extra) as Promise<'OK' | null>,
        { retryable: extra.length === 0 || !opts?.nx },
      )
    },

    /** Grava uma chave com TTL em milissegundos. */
    async setEx(key: string, value: unknown, ttl: number, unit: TimeUnit = 's'): Promise<void> {
      const k = ek(ctx, key)
      const v = ev(ctx, value)
      await run(ctx, (c) => c.psetex(k, toMillis(ttl, unit), v))
    },

    /** Grava somente se a chave ainda não existir; devolve true quando gravou. */
    async setIfAbsent(key: string, value: unknown, ttl?: number, unit: TimeUnit = 'ms'): Promise<boolean> {
      const k = ek(ctx, key)
      const v = ev(ctx, value)
      const extra: Array<string | number> = ['NX']
      if (ttl !== undefined) extra.push('PX', toMillis(ttl, unit))
      const res = await run(ctx, (c) => (c.set as AnyCall)(k, v, ...extra) as Promise<'OK' | null>)
      return res === 'OK'
    },

    /** Troca o valor da chave e devolve o valor anterior. */
    async getAndSet<T>(key: string, value: unknown): Promise<T | null> {
      const k = ek(ctx, key)
      const v = ev(ctx, value)
      const raw = await run(ctx, (c) => c.getset(k, v) as Promise<string | null>)
      return dv<T>(ctx, raw)
    },

    /** Recorta um trecho do valor da chave. */
    async getRange(key: string, start: number, end: number): Promise<string> {
      const k = ek(ctx, key)
      return run(ctx, (c) => c.getrange(k, start, end), { retryable: true })
    },

    /** Sobrescreve um trecho do valor da chave a partir do deslocamento. */
    async setRange(key: string, value: string, offset: number): Promise<number> {
      const k = ek(ctx, key)
      return run(ctx, (c) => c.setrange(k, offset, value))
    },

    /** Tamanho do valor da chave em bytes. */
    async size(key: string): Promise<number> {
      const k = ek(ctx, key)
      return run(ctx, (c) => c.strlen(k), { retryable: true })
    },

    /** Concatena um texto ao valor da chave. */
    async append(key: string, value: string): Promise<number> {
      const k = ek(ctx, key)
      return run(ctx, (c) => c.append(k, value))
    },

    /** Incrementa um contador. Não é idempotente: nunca é repetido automaticamente. */
    async incrBy(key: string, increment = 1): Promise<number> {
      const k = ek(ctx, key)
      return run(ctx, (c) => c.incrby(k, increment))
    },

    /** Incrementa um contador de ponto flutuante. */
    async incrByFloat(key: string, increment: number): Promise<number> {
      const k = ek(ctx, key)
      const res = await run(ctx, (c) => c.incrbyfloat(k, increment))
      return Number(res)
    },

    /** Decrementa um contador. */
    async decrBy(key: string, decrement = 1): Promise<number> {
      const k = ek(ctx, key)
      return run(ctx, (c) => c.decrby(k, decrement))
    },

    /** Lê um bit do valor da chave. */
    async getBit(key: string, offset: number): Promise<number> {
      const k = ek(ctx, key)
      return run(ctx, (c) => c.getbit(k, offset), { retryable: true })
    },

    /** Grava um bit do valor da chave. */
    async setBit(key: string, offset: number, value: 0 | 1): Promise<number> {
      const k = ek(ctx, key)
      return run(ctx, (c) => c.setbit(k, offset, value))
    },

    /** Lê várias chaves em uma única ida ao servidor. */
    async multiGet<T>(keys: string[]): Promise<Array<T | null>> {
      const encoded = keys.map((k) => ek(ctx, k))
      if (encoded.length === 0) return []
      const rows = await run(
        ctx,
        (c) => c.mget(...encoded) as Promise<Array<string | null>>,
        { retryable: true },
      )
      return rows.map((r) => dv<T>(ctx, r))
    },

    /** Grava várias chaves em uma única ida ao servidor. */
    async multiSet(map: Record<string, unknown>): Promise<void> {
      const flat: Array<string | Buffer> = []
      for (const [k, v] of Object.entries(map)) {
        flat.push(ek(ctx, k), ev(ctx, v))
      }
      if (flat.length === 0) return
      await run(ctx, (c) => (c.mset as AnyCall)(...flat) as Promise<unknown>)
    },

    /** Grava várias chaves somente se nenhuma delas existir. */
    async multiSetIfAbsent(map: Record<string, unknown>): Promise<boolean> {
      const flat: Array<string | Buffer> = []
      for (const [k, v] of Object.entries(map)) {
        flat.push(ek(ctx, k), ev(ctx, v))
      }
      if (flat.length === 0) return true
      const n = await run(ctx, (c) => (c.msetnx as AnyCall)(...flat) as Promise<number>)
      return n === 1
    },
  }
}

export type StringOps = ReturnType<typeof stringOps>
