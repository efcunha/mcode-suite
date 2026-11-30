# Usage guide — mcode-redis
**English** · [Português (Brasil)](docs/USAGE.md)


This guide covers day-to-day use of the Redis plugin for **MiniMax Code**.

- [1. Installing on MiniMax Code](#1-installing-on-minimax-code)
- [2. Configuration](#2-configuration)
- [3. First steps](#3-first-steps)
- [4. Tools](#4-tools)
- [5. Write approval](#5-write-approval)
- [6. Write guardrails](#6-write-guardrails)
- [7. Multiple connections](#7-multiple-connections)
- [8. Codec and namespaces](#8-codec-and-namespaces)
- [9. Distributed lock](#9-distributed-lock)
- [10. Pool and executor](#10-pool-and-executor)
- [11. Use as a library](#11-use-as-a-library)
- [12. Troubleshooting](#12-troubleshooting)

## 1. Installing on MiniMax Code

The plugin is packaged from the `mcode-suite` repository and copied into the MiniMax Code
plugins folder. At the root of the suite (`D:\Projetos\mcode-suite`):

```bash
npm run build             # packages plugins/<package>/ (manifest + server.mjs)
npm run install:plugins   # copies to C:\Users\ECUNHA\.minimax\plugins
```

The installed package is `C:\Users\ECUNHA\.minimax\plugins\mcode-redis`. The name comes from
the manifest `packages/redis/plugin/.minimax-plugin/plugin.json`, and the MCP server is a
`node ./server.mjs` process that speaks JSON-RPC over stdio.

After the install, the Desktop recognizes the plugin and its MCP servers enter the tool catalog
of the **next session**.

The plugin source code lives in `D:\Projetos\mcode-suite\packages\redis`. To reinstall after
a code change, run `npm run build` and `npm run install:plugins` again, at the root of the
suite.

## 2. Configuration

The configuration is a **user JSON file**, outside the plugin package and outside the
repository:

- `~/.mcode-suite/redis.json` (default);
- or the path pointed at by `MCODESUITE_REDIS_CONFIG`;
- the base folder can be changed with `MCODESUITE_HOME`.

The file is read when the MCP server starts. An invalid configuration (a field out of range, a
wrong type) is reported on `stderr` and the server starts without the plugin's tools instead of
taking the process down.

### Accepted fields

| Block | Field | Default | Range / values |
| :--- | :--- | :--- | :--- |
| `connections[]` | `name` | — | **Required**; identifies the connection |
| | `url` | — | `redis://` or `rediss://`; the individual fields win |
| | `host` | `127.0.0.1` | |
| | `port` | `6379` (`6380` with TLS) | 1–65535 |
| | `username` | `''` | Redis 6+ with ACL |
| | `password` | `''` | Or `MCODESUITE_REDIS_PASSWORD_<NAME>` |
| | `db` | `0` | ≥ 0 |
| | `keyPrefix` | `''` | Key namespace for this connection |
| | `tls` | `false` | Boolean or `{ ca, cert, key, rejectUnauthorized }` |
| | `readOnly` | `false` | Read-only lock for this connection only |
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
| Global | `readOnly` | `false` | Refuses every write tool |
| | `writeApproval` | `true` | Requires confirmation before each write |
| | `maxKeys` | 500 | Key ceiling per scan (1–100000) |

### Generic example

```json
{
  "connections": [
    {
      "name": "cache",
      "host": "redis.internal",
      "port": 6379,
      "username": "default",
      "db": 0,
      "keyPrefix": "cache:",
      "tls": false,
      "readOnly": false
    }
  ],
  "tools": { "enabled": true, "allowDestructive": false },
  "writeApproval": true,
  "maxKeys": 500
}
```

### Real example from the CloudPilot environment

```json
{
  "connections": [
    {
      "name": "cloudpilot",
      "host": "127.0.0.1",
      "port": 16379,
      "username": "",
      "password": "",
      "db": 0,
      "keyPrefix": "",
      "tls": false,
      "readOnly": true
    }
  ],
  "pool": { "min": 1, "max": 8, "idleTimeoutMs": 30000, "healthCheckMs": 15000 },
  "executor": { "coreSize": 4, "maxSize": 16, "queueCapacity": 256, "timeoutMs": 5000 },
  "codec": { "value": "json", "typeHint": false },
  "lock": { "defaultTtlMs": 30000, "watchdogIntervalMs": 1000, "renewAheadMs": 10000, "releaseOnDispose": false },
  "tools": { "enabled": true, "allowDestructive": false },
  "readOnly": false,
  "writeApproval": true,
  "maxKeys": 200
}
```

### Password

The password is never written to the repository. It comes from the environment variable
`MCODESUITE_REDIS_PASSWORD_<CONNECTION NAME IN UPPERCASE>`:

| Connection | Variable |
| :--- | :--- |
| `cache` | `MCODESUITE_REDIS_PASSWORD_CACHE` |
| `cloudpilot` | `MCODESUITE_REDIS_PASSWORD_CLOUDPILOT` |

Characters outside `A-Z`, `0-9`, and `_` become `_`. The precedence is: the `password`
field in the file → the password embedded in the `url` → the environment variable. With no
`username`, the plugin uses `AUTH <password>` (what Redis's `requirepass` expects); with a
`username`, it uses `AUTH <username> <password>` (the ACL form).

### Redis behind an SSH tunnel

The plugin speaks plain Redis (TCP) and **cannot** open an SSH tunnel itself. In the CloudPilot
environment the tunnel is opened by `D:\Projetos\Login-Cloud-Services.ps1`, which listens on
`127.0.0.1:16379` and forwards to the `redis` container on the VPS. The `cloudpilot`
connection in the configuration uses that port.

**If the tunnel is not up, the connection fails** with `ECONNREFUSED`: run the script before
using the connection.

## 3. First steps

Without any configuration, the plugin connects to the local Redis at `127.0.0.1:6379`, database
0, without a password. That is enough to try it out, but it is almost never the desired
destination — `redis_list` warns you while the local fallback is in use.

1. Write `~/.mcode-suite/redis.json` with the connection you want to use.
2. Restart the plugin (reopen the session) so the MCP server reads the file.
3. Call `redis_list` and confirm the connection shows up with `ok: true`.
4. Explore with `redis_scan` before writing.

## 4. Tools

The plugin registers thirteen tools. The README table summarises them; this section details the
behaviour.

### `redis_list`

For every configured connection it returns: name, target (`host:port/database`), key prefix,
whether it is read-only, whether it uses TLS, and the result of a `PING` (with the duration). It
also reports the global guardrails in force (`readOnly`, `writeApproval`, `allowDestructive`,
`maxKeys`).

This is the first call to make: it shows both the state of Redis and the state of the plugin.

### `redis_get`

Reads a key and returns the value **deserialized** according to the connection's codec:

| `codec.value` | What `redis_get` returns |
| :--- | :--- |
| `json` (default) | the object/array/number the JSON represents |
| `string` | the exact stored text |
| `raw` | the raw buffer |

When the key does not exist, the tool returns `exists: false` and `value: null` — that is not
an error.

### `redis_set`

Writes a key. The `value` arrives as text and is parsed as JSON when the content is valid JSON;
otherwise it is stored as text. `ttlSeconds` is optional; without it the key does not expire.

### `redis_del`

Deletes one or more keys. It is **destructive** and ships blocked: to enable it, turn on
`tools.allowDestructive` in the configuration. Even when enabled, it still goes through write
approval. The ceiling is **1000 keys per call** — delete in smaller batches.

### `redis_scan`

Cursor-based scan (`SCAN`), never `KEYS`. Accepts `match` (glob pattern) and `limit`. The
result is capped by `maxKeys` (default 500) and the response says `truncated: true` when the
limit cut the list — refine the pattern in that case to see the rest.

### `redis_exists`, `redis_ttl`, `redis_type`

Point reads. `redis_ttl` returns seconds; `-1` means "no expiry" and `-2` means "key does not
exist".

### `redis_hgetall`, `redis_hset`

Read and write hash fields. `redis_hset` requires approval.

### `redis_incrby`

Atomically increments (or decrements, with a negative value) a counter. The key must hold an
integer: **do not** use a key created by `redis_set` with the `json` codec, because there the
value is stored as JSON text (`"1"`) and Redis rejects the operation with
`ERR value is not an integer or out of range`. Use a key created by `redis_incrby` itself, or
switch `codec.value` to `string`.

### `redis_lock`, `redis_unlock`

Distributed lock. `redis_lock` returns an opaque token; pass it to `redis_unlock`. See
[section 9](#9-distributed-lock).

## 5. Write approval

The write tools (`redis_set`, `redis_hset`, `redis_incrby`), the destructive one
(`redis_del`), and the lock tools receive the boolean `confirm` parameter in the MCP schema.

With `writeApproval` on (the default), the first call **does not run**: it returns the
**CONFIRMACAO NECESSARIA** text, with the destination, the key (or keys), the field, the value,
and the TTL. After the user confirms, the same tool is called again with `confirm: true` — and
only then does it run.

The approval card shows the destination, the key (or keys), the field, the value, and the TTL.
Long values are truncated to 120 characters, and line breaks become `\n` so the card does not
break.

The read tools (`redis_list`, `redis_get`, `redis_scan`, `redis_exists`, `redis_ttl`,
`redis_type`, `redis_hgetall`) have no `confirm`: they go straight through.

`redis_lock` and `redis_unlock` receive the parameter for schema uniformity, but **do not ask
for confirmation**: requiring approval on every step would make the acquire/release pair
unusable. They follow the read-only mode.

## 6. Write guardrails

Three independent, combinable layers:

| Guardrail | Where | Effect |
| :--- | :--- | :--- |
| Global read-only | `readOnly` | Every write tool is refused, including the lock pair |
| Per-connection read-only | `readOnly` on the connection | Writes are refused on that connection only; the others keep working |
| Write approval | `writeApproval` (on by default) | A write becomes a confirmation card showing connection, key, and value |
| Destructive tool | `tools.allowDestructive` (off by default) | `redis_del` is refused |

The master switch `tools.enabled` turns **every** tool off, reads included.

A refusal carries the reason and the next step. Do not work around it by trying another tool: if
the connection is in read-only mode, even `redis_lock` is refused.

## 7. Multiple connections

Each connection has a name, and it is how the model picks the destination (the `connection`
parameter in the tools).

```json
{
  "connections": [
    { "name": "cache", "host": "redis.internal", "port": 6379, "db": 0, "keyPrefix": "cache:" },
    { "name": "sessions", "host": "redis-sessions.internal", "port": 6380, "tls": true, "readOnly": true }
  ]
}
```

Important details:

- **The name is required** and unique (the comparison ignores case). A duplicated name breaks the
  configuration.
- **URI and individual fields**: when both are filled in, the individual fields (host, port,
  database) win; the URI fills in whatever was left blank.
- **Key prefix**: each connection has its own. Two connections pointing at the same instance do
  not mix.
- **Unknown connection**: asking for a connection by a name that does not exist is refused, with
  the instruction to call `redis_list` to see the names.

## 8. Codec and namespaces

`codec.value` defines how values are stored:

| Value | Behaviour |
| :--- | :--- |
| `json` (default) | `JSON.stringify` on write, `JSON.parse` on read. Objects, arrays, numbers, and booleans come back as they are |
| `string` | Plain text, no parsing. Use it when values are tokens, identifiers, or markup |
| `raw` | Binary (Buffer/Uint8Array). Only makes sense for binary data |

`codec.typeHint` embeds an `@type` hint in the JSON, allowing `Date`, `Map`, `Set`, and
`Buffer` to round-trip. Without the hint, a `Date` comes back as an ISO string.

> The codec applies to the value, and the key prefix always applies. Do not mix codecs on the
> same key.

## 9. Distributed lock

The flow with the tools is:

1. `redis_lock` with the key and the desired TTL (`ttlSeconds`, default 30);
2. the plugin returns `acquired: true` and an **opaque token** (or `acquired: false`, when
   another session already holds the lock);
3. `redis_unlock` with the same key and the token, once the critical section is done.

Guarantees:

- Acquisition is atomic (`SET key token NX PX ttl`).
- Release and renewal use Lua scripts that **check the token**: an owner never deletes or extends
  a lock that someone else has already acquired.
- Renewal is automatic while the process holds the lock, so a long critical section never loses
  the lock to TTL expiry. Renewal starts when the TTL is less than `renewAheadMs` from the end,
  and never before half the TTL.
- If `acquired` comes back `false`, another session already holds the lock: do not try again
  in a loop.
- By default, shutdown does **not** release the locks: they expire on their own. To release them
  actively, use `lock.releaseOnDispose: true`.

## 10. Pool and executor

The pool keeps connections alive without letting them grow forever:

| Parameter | Default | Effect |
| :--- | :--- | :--- |
| `pool.min` | 2 | Connections kept open (`default` segment) |
| `pool.max` | 16 | Ceiling on simultaneous pool connections |
| `pool.idleTimeoutMs` | 30000 | Idle time before a connection is dropped |
| `pool.healthCheckMs` | 15000 | Health-check `PING` interval (0 disables it) |

The executor limits in-flight operations and applies a per-command timeout:

| Parameter | Default | Effect |
| :--- | :--- | :--- |
| `executor.coreSize` | 8 | Operations running in parallel without queueing |
| `executor.maxSize` | 32 | Ceiling on in-flight operations |
| `executor.queueCapacity` | 1024 | Queue size when the core is busy |
| `executor.timeoutMs` | 3000 | Per-command timeout |
| `executor.rejectPolicy` | `abort` | Behaviour when the queue saturates |
| `executor.retry.maxAttempts` | 3 | Retries of **idempotent** commands only |

Automatic retries apply only to idempotent operations (`GET`, `SET`, `EXISTS`, `DEL`...).
`INCRBY` is never retried, so the effect is never duplicated.

When a command runs out of time, the connection in use is dropped immediately (instead of going
back to the pool) and the error explains the next step.

Each tool also has its own timeout: 30 seconds for `redis_list` and `redis_scan`, 15 seconds
for the rest.

## 11. Use as a library

The core (`mcode-redis/core`) does not depend on the host and can be used directly in your own
code:

```ts
import { createRedis, resolveConfig } from 'mcode-redis/core'

const cfg = resolveConfig({ connections: [{ name: 'cache', host: '127.0.0.1' }] })
const redis = createRedis({
  connection: cfg.connections[0],
  pool: cfg.pool,
  executor: cfg.executor,
  codec: cfg.codec,
  lock: cfg.lock,
})
await redis.start()
await redis.set('greeting', { text: 'hello' }, { ex: 60 })
await redis.lock.withLock('resource', async () => {
  // critical section protected by a distributed lock
})
await redis.dispose()
```

## 12. Troubleshooting

| Symptom | Likely cause | Solution |
| :--- | :--- | :--- |
| `redis_list` shows `127.0.0.1:6379` without you configuring anything | No external connection configured | Add `connections` to `~/.mcode-suite/redis.json` and restart the plugin |
| `ECONNREFUSED` | Service stopped, wrong host/port, firewall, or the SSH tunnel is down | Check the destination with `redis_list`; in the CloudPilot environment, run `D:\Projetos\Login-Cloud-Services.ps1` |
| `ENOTFOUND` / DNS failure | Wrong host name or DNS unavailable | Check the spelling of the host in the configuration |
| `NOAUTH` / `WRONGPASS` | Wrong credentials | Set `MCODESUITE_REDIS_PASSWORD_<NAME>` or fix the `password` field |
| `LOADING` / `MISCONF` / `READONLY` | The server refused the write: still loading the dump, out of memory (`maxmemory`), or a replica | Check the server state before retrying |
| `ERR value is not an integer` from `redis_incrby` | The key was written by `redis_set` and is JSON text | Use a key created by `redis_incrby`, or `codec.value: string` |
| Timeout exceeded | Redis is slow or unreachable | Check the network and the server load; raise `executor.timeoutMs` |
| `redis_del` refused | Destructive tool blocked | Enable `tools.allowDestructive` in the configuration |
| `Nenhuma conexão Redis chamada "X" foi encontrada` | Unknown connection name | Call `redis_list` to see the available names |
| Every tool refused | `tools.enabled: false` | Turn on `tools.enabled` in the configuration |

Every plugin error message carries a **"Next step"** line with the suggested action.
