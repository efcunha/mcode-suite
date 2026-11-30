/**
 * Serializador de chaves: aplica o prefixo de namespace da conexão a todas as chaves de saída e o
 * remove das chaves devolvidas pelo Redis.
 *
 * @module mcode-redis/codec/key
 */

/** Serializador de chaves de saída e de entrada. */
export interface KeySerializer {
  /** Aplica o prefixo; usado em toda chave enviada ao Redis. */
  serialize(key: string): string
  /** Remove o prefixo; usado nas chaves devolvidas por SCAN / RANDOMKEY. */
  deserialize(raw: string): string
  /** Aplica o prefixo a um padrão glob, mantendo o curinga no lugar certo. */
  serializePattern(pattern: string): string
  readonly prefix: string
}

/** Serializador de chaves com prefixo de namespace (ex.: `cache:`). */
export class PrefixedKeySerializer implements KeySerializer {
  readonly prefix: string

  constructor(prefix = '') {
    this.prefix = prefix
  }

  serialize(key: string): string {
    return this.prefix ? this.prefix + key : key
  }

  deserialize(raw: string): string {
    return this.prefix && raw.startsWith(this.prefix) ? raw.slice(this.prefix.length) : raw
  }

  serializePattern(pattern: string): string {
    return this.prefix ? this.prefix + pattern : pattern
  }
}
