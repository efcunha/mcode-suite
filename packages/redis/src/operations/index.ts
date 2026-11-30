/**
 * Superfície única das operações Redis: a união de todas as famílias de tipo de dado.
 *
 * @module mcode-redis/operations
 */
import { hashOps } from './hash.js'
import { keyOps } from './key.js'
import { listOps } from './list.js'
import { createPipeline, createTransaction } from './pipeline.js'
import { setOps } from './set.js'
import { stringOps } from './string.js'
import { zsetOps } from './zset.js'
import type { OpsContext } from './context.js'

/** Todas as operações de tipo de dato reunidas em uma superfície plana. */
export function createOperations(ctx: OpsContext) {
  return {
    ...keyOps(ctx),
    ...stringOps(ctx),
    ...hashOps(ctx),
    ...listOps(ctx),
    ...setOps(ctx),
    ...zsetOps(ctx),
    pipeline: () => createPipeline(ctx),
    multi: () => createTransaction(ctx),
  }
}

export type Operations = ReturnType<typeof createOperations>

export * from './context.js'
export * from './key.js'
export * from './string.js'
export * from './hash.js'
export * from './list.js'
export * from './set.js'
export * from './zset.js'
export * from './pipeline.js'
