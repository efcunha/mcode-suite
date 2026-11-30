/**
 * Operações de chave: expiração, renomeação e varredura por cursor.
 *
 * O comando `KEYS` não é exposto de propósito: em bancos com muitas chaves ele bloqueia o
 * servidor. Use `scan`/`scanKeys`, que percorrem o conjunto de chaves por cursor.
 *
 * @module mcode-redis/operations/key
 */
import type { ScanOptions, TimeUnit } from '../types.js'
import { toMillis } from '../types.js'
import { dk, dv, ek, run, type OpsContext } from './context.js'

/** Operações de chave do mcode-redis. */
export function keyOps(ctx: OpsContext) {
  /**
   * Varredura por cursor (substitui o `KEYS` obsoleto).
   * Devolve as chaves já sem o prefixo de namespace.
   *
   * Aceita o padrão como atalho: `scanIter('usuario:*')` é o mesmo que
   * `scanIter({ match: 'usuario:*' })`.
   */
  async function* scanIter(options: ScanOptions | string = {}): AsyncIterableIterator<string> {
    const opts: ScanOptions = typeof options === 'string' ? { match: options } : options
    const match = opts.match ? ctx.codec.keys.serializePattern(opts.match) : undefined
    const count = opts.count ?? 100
    let cursor = '0'
    do {
      const args: (string | number)[] = [cursor]
      if (match) args.push('MATCH', match)
      args.push('COUNT', count)
      if (opts.type) args.push('TYPE', opts.type)
      const [next, keys] = await run(
        ctx,
        (c) => (c.scan as (...a: unknown[]) => Promise<[string, string[]]>)(...args),
        { retryable: true },
      )
      cursor = next
      for (const k of keys) yield dk(ctx, k)
    } while (cursor !== '0')
  }

  /**
   * Coleta em um array todas as chaves que casam com o padrão.
   *
   * Aceita o padrão como atalho: `scanKeys('usuario:*')`.
   */
  async function scanKeys(options: ScanOptions | string = {}): Promise<string[]> {
    const out: string[] = []
    for await (const k of scanIter(options)) out.push(k)
    return out
  }

  return {
    /** Apaga uma ou mais chaves; devolve quantas foram removidas. */
    async del(key: string | string[]): Promise<number> {
      const keys = (Array.isArray(key) ? key : [key]).map((k) => ek(ctx, k))
      if (keys.length === 0) return 0
      return run(ctx, (c) => c.del(...keys), { retryable: true })
    },

    /** Indica se a chave existe. */
    async exists(key: string): Promise<boolean> {
      const k = ek(ctx, key)
      const n = await run(ctx, (c) => c.exists(k), { retryable: true })
      return n > 0
    },

    /** Define o prazo de expiração da chave. */
    async expire(key: string, ttl: number, unit: TimeUnit = 's'): Promise<boolean> {
      const k = ek(ctx, key)
      const ms = toMillis(ttl, unit)
      const n = await run(ctx, (c) => c.pexpire(k, ms), { retryable: true })
      return n === 1
    },

    /** Define o prazo de expiração para um instante absoluto. */
    async expireAt(key: string, date: Date): Promise<boolean> {
      const k = ek(ctx, key)
      const n = await run(ctx, (c) => c.pexpireat(k, date.getTime()), { retryable: true })
      return n === 1
    },

    /** Remove o prazo de expiração da chave. */
    async persist(key: string): Promise<boolean> {
      const k = ek(ctx, key)
      const n = await run(ctx, (c) => c.persist(k), { retryable: true })
      return n === 1
    },

    /** Tempo restante de expiração; -1 sem expiração, -2 chave inexistente. */
    async ttl(key: string, unit: TimeUnit = 's'): Promise<number> {
      const k = ek(ctx, key)
      const ms = await run(ctx, (c) => c.pttl(k), { retryable: true })
      if (unit === 'ms') return ms
      return ms < 0 ? ms : Math.round(ms / toMillis(1, unit))
    },

    /** Tipo do dado armazenado na chave (string / list / set / zset / hash / none). */
    async type(key: string): Promise<string> {
      const k = ek(ctx, key)
      return run(ctx, (c) => c.type(k), { retryable: true })
    },

    /** Renomeia uma chave. */
    async rename(oldKey: string, newKey: string): Promise<void> {
      const a = ek(ctx, oldKey)
      const b = ek(ctx, newKey)
      await run(ctx, (c) => c.rename(a, b))
    },

    /**
     * Renomeia uma chave somente se o novo nome ainda não existir.
     *
     * Não é repetível: se a primeira tentativa renomear e a resposta se perder, a segunda
     * encontraria a origem ausente e devolveria 0 — fazendo o chamador acreditar que a
     * renomeação não aconteceu, quando aconteceu.
     */
    async renameIfAbsent(oldKey: string, newKey: string): Promise<boolean> {
      const a = ek(ctx, oldKey)
      const b = ek(ctx, newKey)
      const n = await run(ctx, (c) => c.renamenx(a, b), { retryable: false })
      return n === 1
    },

    /** Sorteia uma chave existente. */
    async randomKey(): Promise<string | null> {
      const raw = await run(ctx, (c) => c.randomkey(), { retryable: true })
      return raw ? dk(ctx, raw) : null
    },

    /** Varredura por cursor (substitui o `KEYS` obsoleto). */
    scan: scanIter,

    /** Coleta todas as chaves que casam com o padrão. */
    scanKeys,

    /**
     * Busca em lote os valores de todas as chaves com determinado prefixo, usando uma única ida ao
     * servidor. O prefixo casa com `*`.
     */
    async batchSearch<T>(prefix: string): Promise<Record<string, T>> {
      const keys = await scanKeys({ match: prefix + '*' })
      if (keys.length === 0) return {}
      const encoded = keys.map((k) => ek(ctx, k))
      const rows = await run(
        ctx,
        (c) => c.mget(...encoded) as Promise<Array<string | null>>,
        { retryable: true },
      )
      const result: Record<string, T> = {}
      keys.forEach((k, i) => {
        const v = dv<T>(ctx, rows[i] ?? null)
        if (v !== null) result[k] = v
      })
      return result
    },
  }
}

export type KeyOps = ReturnType<typeof keyOps>
