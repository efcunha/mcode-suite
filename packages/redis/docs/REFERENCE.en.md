# Full reference — mcode-redis
**English** · [Português (Brasil)](docs/REFERENCE.pt-BR.md)


- [Installing on MiniMax Code](#installing-on-minimax-code)
- [1. Tool surface](#1-tool-surface)
- [2. Configuration](#2-configuration)
- [3. Environment variables](#3-environment-variables)
- [4. Behaviour over MCP](#4-behaviour-over-mcp)
- [5. Core API](#5-core-api)
- [6. Architecture](#6-architecture)

## Installing on MiniMax Code

The plugin is packaged from the `mcode-suite` repository and copied into the MiniMax Code
plugins folder. At the root of the suite (`D:\Projetos\mcode-suite`):

```bash
npm run build             # packages plugins/<package>/ (manifest + server.mjs)
npm run install:plugins   # copies to C:\Users\ECUNHA\.minimax\plugins
```

The installed package is `C:\Users\ECUNHA\.minimax\plugins\mcode-redis`; the name comes
from `packages/redis/plugin/.minimax-plugin/plugin.json`. The source code lives in
`D:\Projetos\mcode-suite\packages\redis`.

The manifest declares a Skill (`skills/redis/SKILL.md`) and a stdio MCP server
(`node ./server.mjs`, 120 s timeout). After the install, the Desktop recognizes the plugin and
the MCP servers enter the tool catalog of the next session.

## 1. Tool surface

The thirteen tools fall into four categories, which drive the approval gate:

| Category | Tools | Effect |
| :--- | :--- | :--- |
| Read | `redis_list`, `redis_get`, `redis_scan`, `redis_exists`, `redis_ttl`, `redis_type`, `redis_hgetall` | They do not change Redis and never ask for confirmation |
| Write | `redis_set`, `redis_hset`, `redis_incrby` | They change data and ask for confirmation when `writeApproval` is on |
| Destructive | `redis_del` | It deletes keys and is only enabled when `tools.allowDestructive` is on |
| Lock | `redis_lock`, `redis_unlock` | Coordination primitives with a TTL; they follow read-only mode but do not ask for confirmation |

All write tools, the destructive one, and the lock tools receive the boolean `confirm` parameter
in the MCP schema (default `false`). The read tools do not receive it.

### `redis_list`

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| — | — | — | Lists the connections and tests each one |

**Response**: `{ connections: [{ name, target, keyPrefix, readOnly, tls, ok, error, durationMs }], readOnly, writeApproval, allowDestructive, maxKeys, pool, executor, implicitLocalDefault? }`

`target` is `host:port/database`. `implicitLocalDefault` shows up when no connection was
configured and the local fallback `127.0.0.1:6379/0` is in use.

### `redis_get`

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `key` | string | yes | The Redis key |
| `connection` | string | no | Connection name (default: the first configured) |

**Response**: `{ connection, key, value, exists, durationMs }` — `value` is the JSON string of
the value, or `null` when the key does not exist.

### `redis_set`

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `key` | string | yes | The Redis key |
| `value` | string | yes | Value (JSON when parseable; plain text otherwise) |
| `ttlSeconds` | number | no | Time to live in seconds (must be greater than 0) |
| `connection` | string | no | Connection name |
| `confirm` | boolean | no | Runs the write after the user confirms |

**Response**: `{ connection, key, ok, ttl, durationMs }` — `ttl` is `null` when there is no
TTL.

### `redis_del`

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `keys` | string[] | yes | At least 1 key (1000 per operation ceiling) |
| `connection` | string | no | Connection name |
| `confirm` | boolean | no | Runs the deletion after the user confirms |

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

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `key` | string | yes | The Redis hash key |
| `field` | string | yes | The hash field |
| `value` | string | yes | Field value (JSON when parseable) |
| `connection` | string | no | Connection name |
| `confirm` | boolean | no | Runs the write after the user confirms |

**Response**: `{ connection, key, field, added, durationMs }` — `added` is 1 when the field was
created.

### `redis_incrby`

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `key` | string | yes | The counter key |
| `amount` | number | no (default 1; negative decrements) | Integer: Redis's `INCRBY` only accepts integers |
| `connection` | string | no | Connection name |
| `confirm` | boolean | no | Runs the change after the user confirms |

**Response**: `{ connection, key, value, durationMs }`

### `redis_lock` · `redis_unlock`

| Parameter | Type | Required | Notes |
| :--- | :--- | :--- | :--- |
| `key` | string | yes | The lock key |
| `ttlSeconds` | number | no | `redis_lock`: default 30 |
| `token` | string | `redis_unlock` | The token returned by the acquisition |
| `connection` | string | no | Connection name |
| `confirm` | boolean | no | Present in the schema, but not required |

**Response**: `{ connection, key, acquired, token, heldCount, durationMs }` ·
`{ connection, key, released, heldCount, durationMs }`

### Per-tool timeout

| Tool | Timeout |
| :--- | :--- |
| `redis_list`, `redis_scan` | 30 s |
| All the others | 15 s |

## 2. Configuration

The plugin reads a user JSON file:

1. `MCODESUITE_REDIS_CONFIG` → path to a JSON file;
2. `MCODESUITE_HOME/<plugin>.json` (default: `~/.mcode-suite/redis.json`).

The configuration is validated when the server starts. A value out of range breaks the
configuration with a message saying what to adjust; in that case the server starts without the
plugin's tools and the error goes to `stderr`.

### `connections` block

| Field | Type | Default | Notes |
| :--- | :--- | :--- | :--- |
| `name` | string | — | **Required**; identifies the connection and must be unique (case-insensitive comparison) |
| `url` | string | — | `redis://` or `rediss://`; the individual fields win |
| `host` | string | `127.0.0.1` | |
| `port` | number | `6379` (`6380` with TLS) | 1–65535 |
| `username` | string | `''` | Redis 6+ with ACL |
| `password` | string | `''` | Or `MCODESUITE_REDIS_PASSWORD_<NAME>` |
| `db` | number | `0` | ≥ 0 |
| `keyPrefix` | string | `''` | Key namespace for this connection |
| `tls` | boolean \| object | `false` | The object accepts `ca`, `cert`, `key`, `rejectUnauthorized` |
| `readOnly` | boolean | `false` | Read-only lock for this connection only |

Without `connections`, the plugin uses an implicit local connection (`127.0.0.1:6379`,
database 0, no password) and `redis_list` warns that the fallback is in use.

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

### URI versus individual fields

When you fill in the `url` (`redis://…`) *and* the individual fields (host, port, database),
the **individual fields win**: the URI only fills in what was left blank. The URI path indicates
the logical database (`redis://host:6379/2`). `rediss://` turns TLS on.

### Redis behind an SSH tunnel

The plugin speaks plain Redis (TCP) and does not open an SSH tunnel on its own. In the CloudPilot
environment the tunnel is opened by `D:\Projetos\Login-Cloud-Services.ps1`, which listens on
`127.0.0.1:16379` and forwards to the `redis` container on the VPS; the `cloudpilot` connection
points at that port. **If the tunnel is not up, the connection fails** with `ECONNREFUSED`.

## 3. Environment variables

| Variable | Effect |
| :--- | :--- |
| `MCODESUITE_REDIS_CONFIG` | Path to the JSON configuration file |
| `MCODESUITE_HOME` | Configuration base folder (default: `~/.mcode-suite`) |
| `MCODESUITE_REDIS_PASSWORD_<NAME>` | Password for the `<NAME>` connection (uppercase, with `_` in place of other characters) |

## 4. Behaviour over MCP

### Approval gate

The plugin classifies the tools into four categories and the gate acts before every execution:

| Situation | Result of the call |
| :--- | :--- |
| Read tool | Runs |
| Write tool with `writeApproval` on | Returns **CONFIRMACAO NECESSARIA** with destination, key, value, and TTL; runs only on the repeat with `confirm: true` |
| Lock tool | Runs straight through (it follows read-only mode) |
| `readOnly` global or on the destination connection | Refused, with the reason |
| `tools.allowDestructive: false` and a destructive tool | Refused, with the reason |
| `tools.enabled: false` | Every tool is refused, reads included |
| Unknown connection name | Refused, with the instruction to call `redis_list` |

The denials are **monotonic**: no later step can turn a refusal into permission. The refusal
comes back as an error on the call and nothing runs.

### Approval card

The text returned on the first call carries the connection destination, the key (or the keys, up
to 20 on screen), the field, the value, and the TTL. Values over 120 characters are truncated
and line breaks become `\n`.

### Errors

Every error message carries a **"Next step"** line with the suggested action — wrong destination,
tunnel down, invalid credential, Redis replica, non-integer counter, memory exhausted, and so
on.

## 5. Core API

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

> `scanIter` and `scanKeys` accept the pattern as a shorthand: `scanKeys('user:*')` is the
> same as `scanKeys({ match: 'user:*' })`. The keys returned already come **without** the
> connection's prefix.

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
> `null`. The default unit is `ms` — pass `'s'` for seconds.
> `isHeldByMe(key)` without a token answers whether the lock is held by this process;
> `isHeldByMe(key, token)` compares against a specific token.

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

## 6. Architecture

```text
packages/redis/
  src/
    mcp.ts          MCP entry point: loads the configuration and starts the stdio server
    index.ts        plugin apply(): configuration, tool registration, approval gate
    config.ts       configuration resolution and validation
    service.ts      Redis facade (operations + lock + governance)
    registry.ts     per-connection services, with hot rotation
    tools.ts        the thirteen tools and the error hints
    approval.ts     reading the approval policy
    codec/          key and value serialization
    connection/     connection factory and pool
    executor/       task executor (admission, timeout, retry)
    operations/     operations per data type
    lock/           distributed lock, registry, Lua scripts, and watchdog
  plugin/
    .minimax-plugin/plugin.json   MiniMax Plugin manifest
    servers.mcp.json              stdio MCP server descriptor
    skills/redis/SKILL.md         agent usage Skill
```

The shared runtime lives in `runtime/src/`: `host.ts` simulates the host (tool registration,
monotonic guard, `tools/pre-execute` waterfall, lifecycle) and `start.ts` translates the
registered tools into the MCP protocol, adding the `confirm` parameter to the tools subject to
approval.

**Flow of a write**: `tools/pre-execute` → gate (reads the configuration and the approval
policy) → executor (admission, timeout) → pool (borrows a connection) → ioredis → connection
returned. On timeout, the connection is dropped instead of going back to the pool.

**Key codec**: each connection has its own `keyPrefix`, applied to every key sent to Redis and
removed from the keys returned by `SCAN`.

**Hot rotation**: when the effective configuration changes, the registry compares each
connection's fingerprint with the previous one and recreates only the services that changed;
untouched connections keep the same pool. In MiniMax Code the configuration comes from a file
read when the MCP server starts, so a file change takes effect on the next server start.
