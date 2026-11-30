/**
 * Rotina periódica que renova os locks retidos por este processo.
 *
 * Sem ela, uma região crítica longa perderia o lock por expiração do TTL, permitindo a entrada de
 * um segundo dono e escritas concorrentes.
 *
 * @module mcode-redis/lock/watchdog
 */
import type { LockEntry, LockRegistry } from './registry.js'

/** Logger usado pela rotina de renovação. */
export interface WatchdogLogger {
  info(...args: unknown[]): void
  warn(...args: unknown[]): void
  error(...args: unknown[]): void
}

export interface WatchdogOptions {
  registry: LockRegistry
  /** Intervalo da varredura, em ms. */
  intervalMs: number
  /** Renova o lock quando faltam menos de tanto tempo até a expiração. */
  renewAheadMs: number
  /** Estende um lock; resolve true quando ainda é de fato do dono. */
  renew: (entry: LockEntry) => Promise<boolean>
  logger?: WatchdogLogger
}

const noopLogger: WatchdogLogger = {
  info: () => void 0,
  warn: () => void 0,
  error: () => void 0,
}

/**
 * Laço de renovação. O timer é criado por {@link start}, que devolve um descartador para que o
 * plugin o registre como efeito reversível (limpo no unload/HMR).
 */
export class WatchdogScheduler {
  private readonly opts: WatchdogOptions
  private readonly log: WatchdogLogger
  private timer?: NodeJS.Timeout
  private ticking = false

  constructor(opts: WatchdogOptions) {
    this.opts = opts
    this.log = opts.logger ?? noopLogger
  }

  /** Inicia o laço; devolve um descartador que o para. Idempotente. */
  start(): () => void {
    if (this.timer) return () => this.stop()
    const interval = Math.max(50, this.opts.intervalMs)
    this.timer = setInterval(() => void this.tick(), interval)
    if (typeof this.timer.unref === 'function') this.timer.unref()
    return () => this.stop()
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = undefined
    }
  }

  /** Uma passada de renovação. Exposta para testes determinísticos. */
  async tick(now = Date.now()): Promise<void> {
    if (this.ticking) return
    this.ticking = true
    try {
      for (const entry of this.opts.registry.list()) {
        if (now < entry.nextRenewAt) continue
        let ok = false
        try {
          ok = await this.opts.renew(entry)
        } catch (err) {
          this.log.error(`[mcode-redis] erro ao renovar o lock ${entry.key}: ${String(err)}`)
        }
        // A entrada pode ter sido retirada do registro enquanto a renovação rodava (uma liberação
        // normal remove a entrada antes do script). Conferir de novo evita tratar uma liberação
        // bem-sucedida como perda de lock — o que dispararia `onLost` numa operação que deu certo.
        const stillHeld = this.opts.registry.get(entry.token.value)
        if (stillHeld === undefined) continue
        if (ok) {
          entry.nextRenewAt = Date.now() + this.renewDelayMs(entry.ttlMs)
          this.log.info(`[mcode-redis] lock renovado: ${entry.key}`)
        } else {
          // Perdido ou adquirido por outra pessoa: para de acompanhar e avisa.
          this.opts.registry.remove(entry.token.value)
          this.log.warn(`[mcode-redis] lock perdido (não renovável): ${entry.key}`)
          try {
            entry.onLost?.(entry.key)
          } catch {
            /* erros do callback do usuário não podem quebrar o laço */
          }
        }
      }
    } finally {
      this.ticking = false
    }
  }

  /**
   * Quanto tempo falta para a próxima renovação.
   *
   * A renovação acontece quando o TTL está a menos de `renewAheadMs` do fim — mas nunca antes de
   * metade do TTL. Sem essa trava, um lock curto (TTL de 5 s) com `renewAheadMs` grande seria
   * renovado em toda passada e nunca expiraria, e a rotina passaria a disparar um comando no
   * Redis a cada segundo.
   */
  private renewDelayMs(ttlMs: number): number {
    const ahead = Math.min(this.opts.renewAheadMs, Math.floor(ttlMs / 2))
    return Math.max(0, ttlMs - ahead)
  }
}
