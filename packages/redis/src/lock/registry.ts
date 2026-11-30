/**
 * Registro em memória dos locks retidos por este processo, usado pela rotina de renovação.
 *
 * @module mcode-redis/lock/registry
 */
import type { LockToken } from '../types.js'

/** Um lock retido por este processo. */
export interface LockEntry {
  /** Chave lógica (sem prefixo). */
  key: string
  /** Chave codificada realmente gravada no Redis (com o prefixo aplicado). */
  encodedKey: string
  token: LockToken
  ttlMs: number
  /** Instante (epoch ms) da próxima renovação. */
  nextRenewAt: number
  /** Chamado quando a renovação detecta que o lock foi perdido. */
  onLost?: (key: string) => void
}

/**
 * Registro de locks retidos, indexado pelo valor do token.
 *
 * A chave de indexação é o token único do lock, e não a thread: o Node não tem identidade de thread
 * para tarefas assíncronas, e o token é justamente a credencial de posse correta.
 */
export class LockRegistry {
  private readonly entries = new Map<string, LockEntry>()

  add(entry: LockEntry): void {
    this.entries.set(entry.token.value, entry)
  }

  get(tokenValue: string): LockEntry | undefined {
    return this.entries.get(tokenValue)
  }

  remove(tokenValue: string): boolean {
    return this.entries.delete(tokenValue)
  }

  /** Cópia de todos os locks retidos (segura para iterar enquanto o registro muda). */
  list(): LockEntry[] {
    return [...this.entries.values()]
  }

  /** Esvazia o registro e devolve os locks que estavam retidos. */
  clear(): LockEntry[] {
    const all = this.list()
    this.entries.clear()
    return all
  }

  get size(): number {
    return this.entries.size
  }
}
