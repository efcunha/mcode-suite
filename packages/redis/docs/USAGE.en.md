# Usage guide — dsh-redis

This guide covers day-to-day use of the Redis plugin for the DeepSeek Harness.

- [1. Installing on DSH](#1-installing-on-dsh)
- [2. First steps](#2-first-steps)
- [3. Tools](#3-tools)
- [4. Write guardrails](#4-write-guardrails)
- [5. Multiple connections](#5-multiple-connections)
- [6. Codec and namespaces](#6-codec-and-namespaces)
- [7. Distributed lock](#7-distributed-lock)
- [8. Pool and executor](#8-pool-and-executor)
- [9. Settings panel](#9-settings-panel)
- [10. Use as a library](#10-use-as-a-library)
- [11. Troubleshooting](#11-troubleshooting)

## 1. Installing on DSH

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

The package does not depend on the host SDK: `ioredis` is the only runtime dependency, and the
core (`dsh-redis/core`) does not depend on DSH at all.

### Redis behind an SSH tunnel

The plugin speaks plain Redis (TCP) and **cannot** open an SSH tunnel itself. For a Redis that
only exists on another machine's private network, open the tunnel and point the connection at the
local port:

```powershell
ssh -i $env:USERPROFILE\.ssh\id_ed25519_contabo -N `
  -L 127.0.0.1:16379:127.0.0.1:16379 admin@86.48.21.112
```

In the profile's `cordis.patch.yml`:

```yaml
- id: redis
  name: 'dsh-redis'
  config:
    connections:
      - name: cloudpilot
        host: 127.0.0.1
        port: 16379
        password: '<redis password>'
        db: 0
        tls: false
        readOnly: true
```

The password can come from the `DSH_REDIS_PASSWORD_CLOUDPILOT` environment variable instead of
the file, so it never lands on disk. With no `username`, the plugin uses `AUTH <password>`, which
is what Redis's `requirepass` expects; with a `username` set, it uses `AUTH <username>
<password>`, the ACL form.

## 2. First steps

Without any configuration, the plugin connects to the local Redis at `127.0.0.1:6379`, database 0,
without a password. That is enough to try it out, but it is not the recommended end state: the
settings panel shows a notice while the local fallback is in use.

1. Open **DSH Settings → Redis**.
2. Click **Add connection**, fill in name, host, port, and database.
3. Click **Test** and confirm the test passed.
4. Click **Save connection**. The change applies immediately: that connection's pool is recreated
   without bringing DSH down.

## 3. Tools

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

When the key does not exist, the tool returns `exists: false` and `value: null` — that is not an
error.

### `redis_set`

Writes a key. The `value` arrives as text and is parsed as JSON when the content is valid JSON;
otherwise it is stored as text. `ttlSeconds` is optional; without it the key does not expire.

### `redis_del`

Deletes one or more keys. It is **destructive** and ships blocked: to enable it, turn on
**Destructive tools** in *Settings → Redis* (`tools.allowDestructive`). Even when enabled, it still
goes through write approval.

### `redis_scan`

Cursor-based scan (`SCAN`), never `KEYS`. Accepts `match` (glob pattern) and `limit`. The result
is capped by `maxKeys` (default 500) and the response says `truncated: true` when the limit cut
the list — refine the pattern in that case to see the rest.

### `redis_exists`, `redis_ttl`, `redis_type`

Point reads. `redis_ttl` returns seconds; `-1` means "no expiry" and `-2` means "key does not
exist".

### `redis_hgetall`, `redis_hset`

Read and write hash fields. `redis_hset` requires approval.

### `redis_incrby`

Atomically increments (or decrements, with a negative value) a counter. The key must hold an
integer: **do not** use a key created by `redis_set` with the `json` codec, because there the value
is stored as JSON text (`"1"`) and Redis rejects the operation with
`ERR value is not an integer or out of range`. Use a key created by `redis_incrby` itself, or
switch `codec.value` to `string`.

### `redis_lock`, `redis_unlock`

Distributed lock. `redis_lock` returns an opaque token; pass it to `redis_unlock`. See
[section 7](#7-distributed-lock).

## 4. Write guardrails

Three independent, combinable layers:

| Guardrail | Where | Effect |
| :--- | :--- | :--- |
| Global read-only | `readOnly` | Every write tool is refused, including the lock pair |
| Per-connection read-only | `readOnly` on the connection | Writes are refused on that connection only; the others keep working |
| Write approval | `writeApproval` (on by default) | A write becomes a confirmation card showing connection, key, and value |
| Destructive tool | `tools.allowDestructive` (off by default) | `redis_del` is refused |

The approval card shows the destination, the key (or keys), the field, the value, and the TTL.
Long values are truncated to 120 characters, and line breaks become `\n` so the card does not
break.

The lock primitives follow the read-only mode but do **not** ask for confirmation: requiring
approval on every step would make the acquire/release pair unusable.

When the session's approval policy is `never` (the host blocks interactive cards), the write is
refused with a message explaining what to do — nothing is written.

## 5. Multiple connections

Each connection has a name, and it is how the model picks the destination (`connection` in the
tools, or `ctx.redis` in the library API).

```yaml
connections:
  - name: cache
    host: redis.internal
    port: 6379
    db: 0
    keyPrefix: 'cache:'
  - name: sessions
    host: redis-sessions.internal
    port: 6380
    tls: true
    readOnly: true        # this connection is never written to
```

Important details:

- **The password never comes back in the snapshot.** The panel only shows whether a password
  exists and where it came from (`config` or environment variable).
- **Environment variable**: `DSH_REDIS_PASSWORD_<NAME in upper case, with `_>`. For the `cache`
  connection it is `DSH_REDIS_PASSWORD_CACHE`. It takes precedence over an empty password in the
  form and is never copied into the saved configuration.
- **URI and individual fields**: when both are filled in, the individual fields (host, port,
  database) win; the URI fills in whatever was left blank.
- **Key prefix**: each connection has its own. Two connections pointing at the same instance do
  not mix.

## 6. Codec and namespaces

`codec.value` defines how values are stored:

| Value | Behaviour |
| :--- | :--- |
| `json` (default) | `JSON.stringify` on write, `JSON.parse` on read. Objects, arrays, numbers, and booleans come back as they are |
| `string` | Plain text, no parsing. Use it when values are tokens, identifiers, or markup |
| `raw` | Binary (Buffer/Uint8Array). Only makes sense for binary data |

`codec.typeHint` embeds an `@type` hint in the JSON, allowing `Date`, `Map`, `Set`, and `Buffer`
to round-trip. Without the hint, a `Date` comes back as an ISO string.

> The codec applies to the value, and the key prefix always applies. Do not mix connections with
> different codecs under the same prefix: a key written as `string` and read as `json` returns the
> raw text (the `JSON.parse` fails and the text is returned as is) instead of an error.

## 7. Distributed lock

```ts
const token = await redis.lock.tryLock('resource', 30, 's')   // null if someone else holds it
if (token === null) return
try {
  // critical section
} finally {
  await redis.lock.unlock('resource', token)
}
```

> `tryLock` returns a `LockToken` object (`{ key, value, ttlMs, acquiredAt }`). The TTL unit is
> **milliseconds by default** — pass `'s'` for seconds, as in the example above. To check whether
> the lock is still yours after a while, use `redis.lock.isHeldByMe('resource')`, which answers
> whether the lock is held by this process.

Or, as a shorthand, with `withLock`:

```ts
await redis.lock.withLock('resource', async () => {
  // the watchdog keeps the lock alive for the whole run
}, { ttl: 30_000, retryCount: 10, retryInterval: 100, onLost: (key) => log.warn('lock lost', key) })
```

Guarantees:

- Acquisition is atomic (`SET key token NX PX ttl`).
- Release and renewal use Lua scripts that **check the token**: an owner never deletes or extends a
  lock that someone else has already acquired.
- The renewal routine (the "watchdog") extends the locks held by this process, so a long critical
  section never loses the lock to TTL expiry. When renewal fails, `onLost` is called.
- By default, shutdown does **not** release the locks: they expire on their own, which avoids
  deleting the lock of a critical section that may still be running. To release them actively, use
  `lock.releaseOnDispose: true`.

## 8. Pool and executor

The pool keeps connections alive without letting them grow forever:

| Parameter | Default | Effect |
| :--- | :--- | :--- |
| `pool.min` | 2 | Connections kept open |
| `pool.max` | 16 | Ceiling on simultaneous connections per configured connection |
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

Automatic retries apply only to idempotent commands (`GET`, `SET`, `HGET`, `EXISTS`...). `INCR`,
`LPUSH`, and the like are never retried, so the effect is never duplicated.

When a command runs out of time, the connection in use is dropped immediately (instead of going
back to the pool) and the error explains the next step.

## 9. Settings panel

The panel lives under **DSH Settings → Redis** (and **Plugins → Redis (`dsh-redis`)**). It offers:

- the connection list, with badges for read-only, TLS, prefix, and password source;
- **Test** on a saved connection and **Test draft** on one not saved yet (the draft test persists
  nothing);
- editing, deletion (with confirmation), and creation of connections;
- the guardrails: global read-only, write approval, destructive tools, scan limit, pool size, and
  per-command timeout.

Everything you save applies immediately, without restarting DSH. Changing a connection recreates
only that connection's pool; the others are left alone.

When two windows edit at the same time, the second one gets an explicit conflict ("the
configuration changed; reload before saving") instead of overwriting the first one's work.

If the host does not expose the settings service, the panel reports that the page is read-only,
and the plugin keeps working with the configuration from `cordis.patch.yml`.

## 10. Use as a library

The core (`dsh-redis/core`) does not depend on the host:

```ts
import { createRedis, resolveConfig } from 'dsh-redis/core'

const cfg = resolveConfig({ connections: [{ name: 'cache', host: '127.0.0.1' }] })
const redis = createRedis({
  connection: cfg.connections[0],
  pool: cfg.pool,
  executor: cfg.executor,
  codec: cfg.codec,
  lock: cfg.lock,
})
await redis.start()
```

Inside DSH, other plugins in the same profile access the service through `ctx.redis`:

```ts
export const inject = ['redis']
// ctx.redis.get('key'), ctx.redis.lock.withLock(...), ...
```

## 11. Troubleshooting

| Symptom | Likely cause | Solution |
| :--- | :--- | :--- |
| `redis_list` shows `127.0.0.1:6379` without you configuring anything | No external connection configured | Add and test a connection in *Settings → Redis* and save |
| `ECONNREFUSED` | Service stopped, wrong host/port, or firewall | Check host, port, and service status; click **Test** |
| `ENOTFOUND` / DNS failure | Wrong host name or DNS unavailable | Check the spelling in *Settings → Redis* |
| `NOAUTH` / `WRONGPASS` | Wrong credentials | Update the password (confirm with **Test**) or set `DSH_REDIS_PASSWORD_<NAME>` |
| `LOADING` / `MISCONF` / `READONLY` | The server refused the write: still loading the dump, out of memory (`maxmemory`), or a replica | Check the server state before retrying |
| `ERR value is not an integer` from `redis_incrby` | The key was written by `redis_set` and is JSON text | Use a key created by `redis_incrby`, or `codec.value: string` |
| Timeout exceeded | Redis is slow or unreachable | Check the network and the server load; raise `executor.timeoutMs` |
| `redis_del` refused | Destructive tool blocked | Enable **Destructive tools** in *Settings → Redis* |
| Write refused under the `never` policy | The session blocks interactive cards | Return to interactive mode (`ask`) or enable `readOnly` |

Every plugin error message carries a **"Next step"** line with the suggested action.
