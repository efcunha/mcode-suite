# Full reference — dsh-redis

- [Installing on DSH](#installing-on-dsh)
- [1. Tool surface](#1-tool-surface)
- [2. Configuration](#2-configuration)
- [3. Core API](#3-core-api)
- [4. HTTP routes](#4-http-routes)
- [5. Host events](#5-host-events)
- [6. Architecture](#6-architecture)

## Installing on DSH

This plugin ships as an npm package and can be installed in the DSH **desktop** profile (local app) or the
**web** profile (DSH web).

**Desktop profile:**

```bash
dsh plugin --profile desktop add dsh-redis
```

**Web profile:**

```bash
dsh plugin --profile web add dsh-redis
```

From the UI, the equivalent is **Plugins → Add plugin** with the package name. **Restart the DSH** after
installing: the profile composition is rebuilt on boot.

Host requirement: DSH `>=0.2.2-rc.3`.

### npm version vs this repository

The command above installs the **latest version published on npm**, which may be **older** than the code in
this repository — check `npm view dsh-redis version` and compare it with the `version` in this package's
`package.json`. To run exactly the code here, install the local folder with `link:`, which creates a
symbolic link to the folder and loads the code from there, with no rebuild and nothing published:

```bash
dsh plugin --profile desktop add link:/absolute/path/dsh-suite/packages/redis
dsh plugin --profile web    add link:/absolute/path/dsh-suite/packages/redis
```

The suite's complete guide (package matrix, local install, removal, update and verification) is in
[`docs/INSTALL.md`](https://github.com/efcunha/dsh-suite/blob/main/docs/INSTALL.md).

## 1. Tool surface

### `redis_list`

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| — | — | — | Lists the connections and tests each one |

**Response**: `{ connections: [{ name, target, keyPrefix, readOnly, tls, ok, error, durationMs }], readOnly, writeApproval, allowDestructive, maxKeys, pool, executor, implicitLocalDefault? }`

### `redis_get`

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `key` | string | yes | The Redis key |
| `connection` | string | no | Connection name (default: the first configured) |

**Response**: `{ connection, key, value, exists, durationMs }` — `value` is the JSON string of the value, or `null` when the key does not exist.

### `redis_set`

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `key` | string | yes | The Redis key |
| `value` | string | yes | Value (JSON when parseable; plain text otherwise) |
| `ttlSeconds` | number | no | Time to live in seconds |
| `connection` | string | no | Connection name |

**Response**: `{ connection, key, ok, ttl, durationMs }`

### `redis_del`

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `keys` | string[] | yes | At least 1 key (1000 per operation ceiling) |
| `connection` | string | no | Connection name |

**Response**: `{ connection, keys, deleted, durationMs }` — requires `tools.allowDestructive`.

### `redis_scan`

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `match` | string | no | Glob pattern (default: `*`) |
| `limit` | number | no | Key ceiling (capped by `maxKeys`) |
| `connection` | string | no | Connection name |

**Response**: `{ connection, match, keys, count, truncated, durationMs }`

### `redis_exists` · `redis_ttl` · `redis_type`

| Parameter | Type | Required |
| :--- | :--- | :--- |
| `key` | string | yes |
| `connection` | string | no |

**Response**: `{ connection, key, exists }` · `{ connection, key, ttl }` · `{ connection, key, type }`

### `redis_hgetall`

| Parameter | Type | Required |
| :--- | :--- | :--- |
| `key` | string | yes |
| `connection` | string | no |

**Response**: `{ connection, key, value, fieldCount }`

### `redis_hset`

| Parameter | Type | Required |
| :--- | :--- | :--- |
| `key` | string | yes |
| `field` | string | yes |
| `value` | string | yes |
| `connection` | string | no |

**Response**: `{ connection, key, field, added, durationMs }` — `added` is 1 when the field was created.

### `redis_incrby`

| Parameter | Type | Required |
| :--- | :--- | :--- |
| `key` | string | yes |
| `amount` | number | no (default 1; negative decrements) | Integer: Redis's `INCRBY` only accepts integers |
| `connection` | string | no |

**Response**: `{ connection, key, value, durationMs }`

### `redis_lock` · `redis_unlock`

| Parameter | Type | Required | Notes |
| :--- | :--- | :--- | :--- |
| `key` | string | yes | The lock key |
| `ttlSeconds` | number | no | `redis_lock`: default 30 |
| `token` | string | `redis_unlock` | The token returned by the acquisition |

**Response**: `{ connection, key, acquired, token, heldCount, durationMs }` · `{ connection, key, released, heldCount, durationMs }`

## 2. Configuration

### `connections` block

| Field | Type | Default | Notes |
| :--- | :--- | :--- | :--- |
| `name` | string | — | **Required**; identifies the connection |
| `url` | string | — | `redis://` or `rediss://`; the individual fields win |
| `host` | string | `127.0.0.1` | |
| `port` | number | `6379` (`6380` with TLS) | 1–65535 |
| `username` | string | `''` | Redis 6+ with ACL |
| `password` | string | `''` | Or `DSH_REDIS_PASSWORD_<NAME>` |
| `db` | number | `0` | ≥ 0 |
| `tls` | boolean \| object | `false` | The object accepts `ca`, `cert`, `key`, `rejectUnauthorized` |
| `keyPrefix` | string | `''` | Key namespace for this connection |
| `readOnly` | boolean | `false` | Read-only lock for this connection only |

### Governance blocks

| Block | Field | Default | Range |
| :--- | :--- | :--- | :--- |
| `pool` | `min` | 2 | 0–64 (connections kept warm in the `default` segment) |
| | `max` | 16 | 1–256 (ceiling for the **whole pool**, across all segments) |
| | `idleTimeoutMs` | 30000 | 0–3600000 (0 disables) |
| | `healthCheckMs` | 15000 | 0–3600000 (0 disables) |
| `executor` | `coreSize` | 8 | 1–256 |
| | `maxSize` | 32 | 1–512 (≥ `coreSize`) |
| | `queueCapacity` | 1024 | 0–100000 |
| | `timeoutMs` | 3000 | 100–600000 |
| | `rejectPolicy` | `abort` | `abort` \| `discardOldest` \| `callerRuns` |
| | `retry.maxAttempts` | 3 | 1–10 |
| | `retry.backoffMs` | 200 | 0–60000 |
| `codec` | `value` | `json` | `json` \| `string` \| `raw` |
| | `typeHint` | `false` | Embeds `@type` for Date/Map/Set/Buffer |
| `lock` | `defaultTtlMs` | 30000 | 1000–86400000 |
| | `watchdogIntervalMs` | 1000 | 50–600000 |
| | `renewAheadMs` | 10000 | 0–3600000 |
| | `releaseOnDispose` | `false` | Releases the locks on shutdown |
| `tools` | `enabled` | `true` | Registers the tools |
| | `allowDestructive` | `false` | Enables `redis_del` |

### Global blocks

| Field | Type | Default | Effect |
| :--- | :--- | :--- | :--- |
| `readOnly` | boolean | `false` | Refuses every write tool |
| `writeApproval` | boolean | `true` | Requires confirmation before each write |
| `maxKeys` | number | 500 | Key ceiling per scan (1–100000) |

## 3. Core API

### `createRedis(params, options)`

```ts
createRedis(
  {
    connection: ResolvedRedisConnection,
    pool: RedisPoolConfig,
    executor: RedisExecutorConfig,
    codec: RedisCodecConfig,
    lock: RedisLockConfig,
  },
  { clientCtor?, logger? },
): RedisService
```

### `RedisService` surface

**Keys**: `del`, `exists`, `expire`, `expireAt`, `persist`, `ttl`, `type`, `rename`,
`renameIfAbsent`, `randomKey`, `scan`, `scanKeys`, `batchSearch`.

> `scanIter` and `scanKeys` accept the pattern as a shorthand: `scanKeys('user:*')` is the same as
> `scanKeys({ match: 'user:*' })`. The keys returned already come **without** the connection's
> prefix.

**Strings**: `get`, `set`, `setEx`, `setIfAbsent`, `getAndSet`, `getRange`, `setRange`, `size`,
`append`, `incrBy`, `incrByFloat`, `decrBy`, `getBit`, `setBit`, `multiGet`, `multiSet`,
`multiSetIfAbsent`.

**Hashes**: `hGet`, `hSet`, `hSetAll`, `hDel`, `hExists`, `hKeys`, `hVals`, `hGetAll`, `hLen`,
`hMGet`, `hIncrBy`, `hIncrByFloat`.

**Lists**: `lPush`, `rPush`, `lPop`, `rPop`, `lLen`, `lRange`, `lIndex`, `lSet`, `lRem`, `lTrim`,
`blPop`, `brPop`.

**Sets**: `sAdd`, `sRem`, `sMembers`, `sIsMember`, `sCard`, `sPop`, `sRandMember`, `sInter`,
`sUnion`, `sDiff`.

**Sorted sets**: `zAdd`, `zRem`, `zScore`, `zCard`, `zCount`, `zRank`, `zIncrBy`, `zRange`,
`zRangeWithScores`, `zRangeByScore`, `zRevRange`.

**Batch and transaction**: `pipeline()`, `multi()`.

**Lock**: `lock.tryLock`, `lock.tryLockWithRetry`, `lock.withLock`, `lock.unlock`, `lock.renew`,
`lock.isHeldByMe`, `lock.heldCount`, `lock.startWatchdog`, `lock.stopWatchdog`, `lock.dispose`.

> `tryLock(key, ttl, unit)` returns a `LockToken` object (`{ key, value, ttlMs, acquiredAt }`) or
> `null`. The default unit is `ms` — pass `'s'` for seconds. `isHeldByMe(key)` without a token
> answers whether the lock is held by this process; `isHeldByMe(key, token)` compares against a
> specific token.

**Lifecycle**: `start()`, `stats()`, `ping()`, `dispose()`.

> `pipeline()` and `multi()` return the **raw** command outputs: the values are still encoded by
> the codec. Use `service.get()` when you need the typed value.

### `resolveConfig(config, env?)`

Resolves and validates the configuration. Without `connections`, it returns the default local
connection. It throws an `Error` with an explanatory message when a value is out of range.

### `RedisRegistry`

Keeps the per-connection services in sync with the live configuration, recreating only what
changed:

```ts
const registry = new RedisRegistry()
registry.sync(resolveConfig(config))
registry.get('cache')     // by name
registry.defaultService() // the first connection
registry.names()
await registry.dispose()
```

## 4. HTTP routes

The panel uses two routes, both requiring the `X-DSH-REDIS: 1` header:

| Route | Description |
| :--- | :--- |
| `/api/dsh-redis/settings` | Authenticated host route (`connection` pipeline) |
| `/_dsh/dsh-redis/settings` | Loopback compatibility route (`webServer`) |

**GET** returns `{ snapshot }`.

**POST** takes `{ action, ... }` and returns `{ ...result, snapshot }`:

| `action` | Fields | Result |
| :--- | :--- | :--- |
| `saveConnection` | `connection`, `revision`, `originalName?`, `clearPassword?` | `{ saved }` |
| `removeConnection` | `name`, `revision` | `{ removed }` |
| `testConnection` | `name` or `connection` (+ `originalName?`, `clearPassword?`) | `{ test: { ok, durationMs, error? } }` |
| `saveGuardrails` | `revision`, `readOnly?`, `writeApproval?`, `allowDestructive?`, `maxKeys?`, `poolMin?`, `poolMax?`, `commandTimeoutMs?` | `{ saved: true }` |

**Error codes**: `400` (`invalid`, `invalid_json`, `invalid_action`), `403` (`origin`,
`local_only`, `readonly`), `404` (`not_found`), `405` (`method`), `409` (`conflict`), `413`
(`body_too_large`), `415` (`unsupported_media_type`), `401` (`unauthorized`).

The error body is `{ error, code, snapshot? }`. The message never contains the password: it is
redacted before it goes out.

## 5. Host events

| Event | Use in the plugin |
| :--- | :--- |
| `tools/pre-execute` | Approval gate: decides between `allow`, `ask`, and `deny` before each write |
| `ctx.tools.guard` | **Monotonic** denials: global and per-connection read-only, a blocked destructive tool, and the master switch. A guard cannot be reverted by any later listener |

The gate is always registered and reads the configuration on every execution, so saving a change
in the panel changes the behaviour on the next call, without restarting DSH.

## 6. Architecture

```
src/
  index.ts          plugin entry: configuration, tool registration, approval gate
  config.ts         configuration resolution and validation
  host-config.ts    host Config schema (volatile) and live reference
  service.ts        Redis facade (operations + lock + governance)
  registry.ts       per-connection services, with hot rotation
  tools.ts          the thirteen tools and the error hints
  web.ts            HTTP backend of the settings panel
  approval.ts       reading the host approval policy
  codec/            key and value serialization
  connection/       connection factory and pool
  executor/         task executor (admission, timeout, retry)
  operations/       operations per data type
  lock/             distributed lock, registry, Lua scripts, and watchdog
```

**Flow of a write**: `tools/pre-execute` → gate (reads the configuration and the host policy) →
executor (admission, timeout) → pool (borrows a connection) → ioredis → connection returned. On
timeout, the connection is dropped instead of going back to the pool.

**Hot rotation**: the configuration is marked `volatile` in the host. When the user saves, the
registry compares each connection's fingerprint with the previous one and recreates only the
services that changed; untouched connections keep the same pool.
