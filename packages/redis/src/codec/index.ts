/**
 * Codec do mcode-redis: agrupa o serializador de chaves e o de valores, como o `RedisTemplate`
 * agrupa `keySerializer` / `valueSerializer`.
 *
 * @module mcode-redis/codec
 */
import type { RedisCodecConfig } from '../config.js'
import { PrefixedKeySerializer, type KeySerializer } from './key.js'
import { createValueSerializer, type ValueSerializer } from './value.js'

/** Codec completo usado por todas as operações. */
export interface Codec {
  readonly keys: KeySerializer
  readonly values: ValueSerializer
}

export function createCodec(config: RedisCodecConfig, keyPrefix = ''): Codec {
  return {
    keys: new PrefixedKeySerializer(keyPrefix),
    values: createValueSerializer(config.value, config.typeHint),
  }
}

export * from './key.js'
export * from './value.js'
