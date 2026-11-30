/**
 * Lock distribuído com renovação automática.
 *
 * O lock é adquirido de forma atômica com `SET chave token NX PX ttl` e liberado ou estendido por
 * scripts Lua que conferem o token antes de alterar a chave: um dono nunca apaga nem renova um
 * lock que já foi adquirido por outra pessoa. Uma rotina periódica estende os locks retidos por
 * este processo, para que uma região crítica longa nunca perca o lock por expiração do TTL.
 *
 * @module mcode-redis/lock/redis-lock
 */
import { randomUUID } from 'node:crypto'
import type { RedisLockConfig } from '../config.js'
import { ek, run } from '../operations/context.js'
import { evalScript } from '../operations/pipeline.js'
import type { OpsContext } from '../operations/context.js'
import { RedisPluginError, toMillis, type LockToken, type TimeUnit, type WithLockOptions } from '../types.js'
import { LockRegistry, type LockEntry } from './registry.js'
import { RENEW_SCRIPT, UNLOCK_SCRIPT } from './scripts.js'
import { WatchdogScheduler, type WatchdogLogger } from './watchdog.js'

type AnyCall = (...args: unknown[]) => Promise<unknown>

/** Lock distribuído do mcode-redis. */
export class RedisLock {
  readonly registry = new LockRegistry()
  private readonly watchdog: WatchdogScheduler
  private readonly cfg: RedisLockConfig
  private readonly ctx: OpsContext

  constructor(ctx: OpsContext, cfg: RedisLockConfig, logger?: WatchdogLogger) {
    this.ctx = ctx
    this.cfg = cfg
    this.watchdog = new WatchdogScheduler({
      registry: this.registry,
      intervalMs: cfg.watchdogIntervalMs,
      renewAheadMs: cfg.renewAheadMs,
      renew: (entry) => this.renewRaw(entry),
      logger,
    })
  }

  /** Tenta adquirir o lock uma vez; devolve o token (acompanhado pela rotina) ou null. */
  async tryLock(key: string, ttl?: number, unit: TimeUnit = 'ms'): Promise<LockToken | null> {
    const ttlMs = ttl === undefined ? this.cfg.defaultTtlMs : toMillis(ttl, unit)
    const token = randomUUID()
    const encodedKey = ek(this.ctx, key)
    const res = await run(
      this.ctx,
      (c) => (c.set as AnyCall)(encodedKey, token, 'PX', ttlMs, 'NX') as Promise<'OK' | null>,
    )
    if (res !== 'OK') return null

    const now = Date.now()
    const lockToken: LockToken = { key, value: token, ttlMs, acquiredAt: now }
    // A renovação entra em vigor quando o TTL está a menos de `renewAheadMs` do fim, mas nunca
    // antes de metade do TTL: com `renewAheadMs` maior que o TTL, o lock seria renovado em toda
    // passada e nunca expiraria.
    const ahead = Math.min(this.cfg.renewAheadMs, Math.floor(ttlMs / 2))
    this.registry.add({
      key,
      encodedKey,
      token: lockToken,
      ttlMs,
      nextRenewAt: now + Math.max(0, ttlMs - ahead),
    })
    return lockToken
  }

  /** Adquire o lock com retentativas enquanto ele estiver ocupado. */
  async tryLockWithRetry(
    key: string,
    ttl: number,
    retryInterval: number,
    retryCount: number,
    unit: TimeUnit = 'ms',
  ): Promise<LockToken | null> {
    let attempt = 0
    for (;;) {
      const token = await this.tryLock(key, ttl, unit)
      if (token) return token
      if (attempt >= retryCount) return null
      attempt++
      await sleep(retryInterval)
    }
  }

  /**
   * Executa `fn` segurando o lock; sempre libera no `finally`.
   * A rotina de renovação mantém o lock vivo durante toda a execução de `fn`.
   */
  async withLock<T>(key: string, fn: () => Promise<T>, opts: WithLockOptions = {}): Promise<T> {
    const unit = opts.unit ?? 'ms'
    const token =
      opts.retryCount && opts.retryCount > 0
        ? await this.tryLockWithRetry(
            key,
            opts.ttl ?? this.cfg.defaultTtlMs,
            opts.retryInterval ?? 100,
            opts.retryCount,
            unit,
          )
        : await this.tryLock(key, opts.ttl, unit)

    if (!token) throw new RedisPluginError('Não foi possível adquirir o lock: ' + key)

    // Liga o callback onLost à entrada acompanhada pela rotina de renovação.
    if (opts.onLost) {
      const entry = this.registry.get(token.value)
      if (entry) entry.onLost = opts.onLost
    }

    try {
      return await fn()
    } finally {
      await this.unlock(key, token)
    }
  }

  /**
   * Liberação atômica com conferência do token.
   *
   * A entrada sai do registro **antes** do script Lua: se saísse depois, a rotina de renovação
   * poderia tirar um retrato do registro enquanto a chave ainda existia, tentar renová-la depois
   * da liberação e concluir que o lock foi perdido — disparando `onLost` numa liberação que deu
   * certo.
   */
  async unlock(key: string, token: LockToken): Promise<boolean> {
    const encodedKey = ek(this.ctx, key)
    this.registry.remove(token.value)
    try {
      const res = await evalScript<number>(this.ctx, UNLOCK_SCRIPT, [encodedKey], [token.value])
      return Number(res) > 0
    } catch (error) {
      // A falha do Redis não devolve o lock ao registro: a posse já foi abandonada por este
      // processo, e voltar a renovar seria pior do que deixar o TTL expirar.
      throw error
    }
  }

  /** Renovação atômica com conferência do token. */
  async renew(key: string, token: LockToken, ttl?: number, unit: TimeUnit = 'ms'): Promise<boolean> {
    const ttlMs = ttl === undefined ? token.ttlMs : toMillis(ttl, unit)
    const encodedKey = ek(this.ctx, key)
    const res = await evalScript<number>(this.ctx, RENEW_SCRIPT, [encodedKey], [token.value, ttlMs])
    return Number(res) > 0
  }

  /**
   * Indica se o lock continua sendo deste token.
   *
   * Sem `token`, verifica se o lock está sendo retido por **este processo** — isto é, se existe
   * uma entrada viva no registro para a chave e se o valor no Redis ainda é o token dela.
   */
  async isHeldByMe(key: string, token?: LockToken): Promise<boolean> {
    const encodedKey = ek(this.ctx, key)
    const raw = await run(this.ctx, (c) => c.get(encodedKey) as Promise<string | null>, {
      retryable: true,
    })
    if (raw === null) return false
    if (token !== undefined) return raw === token.value
    // Sem token: vale se alguma entrada viva deste processo for dona do valor guardado.
    for (const entry of this.registry.list()) {
      if (entry.key === key && entry.token.value === raw) return true
    }
    return false
  }

  /** Quantidade de locks retidos por este processo. */
  get heldCount(): number {
    return this.registry.size
  }

  /** Inicia a rotina de renovação; devolve um descartador (registre via ctx.effect). */
  startWatchdog(): () => void {
    return this.watchdog.start()
  }

  stopWatchdog(): void {
    this.watchdog.stop()
  }

  /**
   * Desligamento. Por padrão, apenas para de renovar e deixa o TTL expirar, para não apagar um lock
   * cuja região crítica ainda possa estar rodando. Com `releaseOnDispose`, os locks retidos são
   * liberados ativamente.
   */
  async dispose(): Promise<void> {
    this.watchdog.stop()
    if (!this.cfg.releaseOnDispose) {
      this.registry.clear()
      return
    }
    const held = this.registry.clear()
    await Promise.all(held.map((e) => this.unlock(e.key, e.token).catch(() => false)))
  }

  private async renewRaw(entry: LockEntry): Promise<boolean> {
    const res = await evalScript<number>(
      this.ctx,
      RENEW_SCRIPT,
      [entry.encodedKey],
      [entry.token.value, entry.ttlMs],
    )
    return Number(res) > 0
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => {
    const t = setTimeout(r, ms)
    if (typeof t.unref === 'function') t.unref()
  })
}
