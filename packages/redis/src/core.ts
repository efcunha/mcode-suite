/**
 * Superfície pública independente do framework: o núcleo do Redis pode ser testado isoladamente e
 * usado como biblioteca comum:
 *
 *   import { createRedis } from 'mcode-redis/core'
 *
 * Este módulo não depende do host original (Cordis).
 *
 * @module mcode-redis/core
 */
export { createRedis } from './service.js'
export type { RedisService, CreateRedisOptions, RedisServiceParams } from './service.js'
export { RedisRegistry } from './registry.js'

export {
  resolveConfig,
  parseRedisUrl,
  passwordEnvName,
  describeTarget,
  DEFAULT_POOL,
  DEFAULT_EXECUTOR,
  DEFAULT_CODEC,
  DEFAULT_LOCK,
  DEFAULT_TOOLS,
  DEFAULT_MAX_KEYS,
} from './config.js'
export type {
  RedisConfig,
  ResolvedRedisConfig,
  RedisConnectionConfig,
  ResolvedRedisConnection,
  RedisPoolConfig,
  RedisExecutorConfig,
  RedisCodecConfig,
  RedisLockConfig,
  RedisToolsConfig,
  RedisTlsOptions,
} from './config.js'

export * from './types.js'
export { createCodec } from './codec/index.js'
export type { Codec } from './codec/index.js'
export { TaskExecutor, isRetryable } from './executor/task-executor.js'
export type { SubmitOptions } from './executor/task-executor.js'
export { ConnectionPool } from './connection/pool.js'
export type { Lease, PoolLogger } from './connection/pool.js'
export { createConnectionFactory, buildClientOptions, assertTopology } from './connection/factory.js'
export type { ClientCtor, ConnectionFactory, RedisClient } from './connection/factory.js'
export { RedisLock } from './lock/redis-lock.js'
export { LockRegistry } from './lock/registry.js'
export type { LockEntry } from './lock/registry.js'
export { WatchdogScheduler } from './lock/watchdog.js'
export type { WatchdogLogger, WatchdogOptions } from './lock/watchdog.js'
export { UNLOCK_SCRIPT, RENEW_SCRIPT } from './lock/scripts.js'
export { createOperations } from './operations/index.js'
export type { Operations } from './operations/index.js'
