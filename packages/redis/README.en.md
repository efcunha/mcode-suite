[Português (Brasil)](README.md) · **English**

# Redis

> **Redis for the agent: bounded pool, distributed lock, and approval before every write.**

Redis plugin for the DeepSeek Harness (`>=0.2.2-rc.3`) with multiple connections, a bounded and health-checked connection pool, safe cursor-based scanning (never `KEYS`), a distributed lock with automatic renewal, a live settings panel, and three independent layers of protection against accidental writes.

## Features

| Module | Main capabilities |
| :--- | :--- |
| **Multiple connections** | Configure as many instances as you need (`cache`, `sessions`, `queue`). Each one has its own host/port/database, TLS, key namespace prefix, and read-only flag; the password comes from a masked field or from `DSH_REDIS_PASSWORD_<NAME>` |
| **Bounded, healthy pool** | Connections warmed up to `pool.min`, capped at `pool.max`, health-checked with `PING`, and idle connections past the timeout are dropped — Redis `connected_clients` does not grow forever |
| **Command governance** | A ceiling on in-flight operations, a queue with back-pressure, a per-command timeout, and automatic retries **only** for idempotent commands (`INCR` is never retried) |
| **Safe scanning** | `redis_scan` uses the `SCAN` cursor, respects the key limit, and reports when the result was truncated. The blocking `KEYS` command is not exposed |
| **Distributed lock** | Atomic acquisition (`SET NX PX`), token-guarded release and renewal through Lua scripts, and a watchdog that renews held locks so a long critical section never loses the lock to TTL expiry |
| **Three protection layers** | Read-only mode (global and per connection), human approval before every write (showing the connection, key, and value on the card), and a block on destructive tools (`redis_del` ships disabled) |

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

## Get started in 3 steps

1. **Configure the connection**: open **DSH Settings → Redis** (also reachable through **Settings → Integrated plugins → Redis** or **Plugins → Redis (`dsh-redis`)**), fill in host/port/database, and click **Test**. With nothing configured, the plugin uses the local Redis at `127.0.0.1:6379/0`.
2. **Explore before writing**: ask for the connection list and a key scan (`redis_list` and `redis_scan`) to learn what exists.
3. **Write with approval**: writes go through a confirmation card that shows the connection, key, and value. Turning off `readOnly` and `writeApproval` makes writes immediate, but leaves them irreversible.

### Ready-made prompts

- **Diagnosis**: `List my Redis connections and test the connectivity of each one.`
- **Safe inventory**: `Scan the keys matching ` + "`session:*`" + ` and tell me how many there are and what they hold.`
- **Reviewed write**: `Write the value 10 to ` + "`counter:orders`" + ` and then give me back that key's TTL.`

## Tools

| Tool | What it does | Confirmation |
| :--- | :--- | :--- |
| `redis_list` | Lists connections, pings each one, and shows the guardrails in force | no |
| `redis_get` | Reads a key and returns it deserialized | no |
| `redis_set` | Writes a key, with optional TTL | **yes** |
| `redis_del` | Deletes one or more keys | **yes** + requires `allowDestructive` |
| `redis_scan` | Cursor-based scan with a key limit | no |
| `redis_exists` / `redis_ttl` / `redis_type` | Existence, remaining TTL, and stored type | no |
| `redis_hgetall` / `redis_hset` | Read and write hash fields | `hset`: **yes** |
| `redis_incrby` | Atomically increments (or decrements) a counter | **yes** |
| `redis_lock` / `redis_unlock` | Distributed lock with an opaque token | no |

## Configuration

Everything is configurable from **DSH Settings → Redis** (applies live, no restart) or from your profile's `cordis.patch.yml`:

```yaml
- id: redis
  name: 'dsh-redis'
  config:
    connections:
      - name: cache
        host: redis.internal
        port: 6379
        username: default
        password: <from your secret manager>   # or the DSH_REDIS_PASSWORD_CACHE variable
        db: 0
        keyPrefix: 'cache:'                    # key namespace for this connection
        tls: false
        readOnly: false                        # read-only lock for this connection only
    pool:
      min: 2
      max: 16
      idleTimeoutMs: 30000
      healthCheckMs: 15000
    executor:
      coreSize: 8
      maxSize: 32
      queueCapacity: 1024
      timeoutMs: 3000
      rejectPolicy: abort                     # abort | discardOldest | callerRuns
      retry:
        maxAttempts: 3
        backoffMs: 200
    codec:
      value: json                             # json | string | raw
      typeHint: false                         # embed @type for Date/Map/Set/Buffer
    lock:
      defaultTtlMs: 30000
      watchdogIntervalMs: 1000
      renewAheadMs: 10000
      releaseOnDispose: false
    tools:
      enabled: true
      allowDestructive: false                 # blocks redis_del until enabled
    readOnly: false                           # true disables every write tool
    writeApproval: true                       # writes require approval first
    maxKeys: 500                              # key ceiling for redis_scan
```

### URI versus individual fields

When you fill in the **connection URI** (`redis://…`) *and* the individual fields (host, port, database), the **individual fields win**: the URI only fills in what was left blank. The password is never copied from the URI into the saved configuration — prefer the masked field or the environment variable.

### Redis behind an SSH tunnel

The plugin speaks plain Redis (TCP): it does not open an SSH tunnel on its own. For a Redis that
only exists on another machine's private network, open the tunnel and point the connection at the
local port:

```powershell
ssh -i $env:USERPROFILE\.ssh\id_ed25519_contabo -N `
  -L 127.0.0.1:16379:127.0.0.1:16379 admin@86.48.21.112
```

```yaml
- id: redis
  name: 'dsh-redis'
  config:
    connections:
      - name: cloudpilot
        host: 127.0.0.1
        port: 16379
        password: '<password>'               # or DSH_REDIS_PASSWORD_CLOUDPILOT
        db: 0
        tls: false
        readOnly: true                     # query production without changing it
```

With no `username`, the plugin uses `AUTH <password>` (what `requirepass` expects); with a
`username`, it uses `AUTH <username> <password>` (the ACL form). Against a production Redis,
`readOnly: true` on the connection and `allowDestructive: false` are the safe choices: the agent
reads, but changes nothing.

## Quick troubleshooting

| Symptom | Likely cause | Solution |
| :--- | :--- | :--- |
| `redis_list` shows `127.0.0.1:6379` without you configuring anything | No external connection configured | Open **DSH Settings → Redis**, add and test a connection, and save (applies live) |
| `ECONNREFUSED` | Redis service stopped, wrong host/port, or firewall | Check host, port, and service status; click **Test** in the panel |
| `NOAUTH` / authentication failure | Wrong credentials | Update the password in the panel (confirm with **Test**) or set `DSH_REDIS_PASSWORD_<NAME>` |
| `ERR value is not an integer or out of range` from `redis_incrby` | The key was written by `redis_set` (JSON) and is not a counter | Use a key created by `redis_incrby` itself, or switch `codec.value` to `string` |
| `redis_del` refused | Destructive tool blocked by default | Enable **Destructive tools** in **Settings → Redis** |
| Write blocked under the `never` policy | The session blocks interactive approval cards | Return to interactive mode (`ask`) or enable `readOnly` for read-only flows |

## Use as a library

The core does not depend on the DSH host and can be used directly in your own code:

```ts
import { createRedis } from 'dsh-redis/core'

const redis = createRedis({
  connection: { name: 'default', host: '127.0.0.1', port: 6379, username: '', password: '', db: 0, tls: false, keyPrefix: '', readOnly: false },
  pool: { min: 2, max: 16, idleTimeoutMs: 30_000, healthCheckMs: 15_000 },
  executor: { coreSize: 8, maxSize: 32, queueCapacity: 1024, timeoutMs: 3_000, rejectPolicy: 'abort', retry: { maxAttempts: 3, backoffMs: 200 } },
  codec: { value: 'json', typeHint: false },
  lock: { defaultTtlMs: 30_000, watchdogIntervalMs: 1_000, renewAheadMs: 10_000, releaseOnDispose: false },
})

await redis.start()
await redis.set('greeting', { text: 'hello' }, { ex: 60 })
await redis.lock.withLock('resource', async () => {
  // critical section protected by a distributed lock
})
await redis.dispose()
```

Inside DSH, other plugins in the same profile can use the service exposed on `ctx.redis`.

## Documentation and feedback

- [Usage guide](docs/USAGE.en.md) · [Full reference](docs/REFERENCE.en.md) · [Release notes](CHANGELOG.md)
- Suite: [installation guide and overview](https://github.com/efcunha/dsh-suite/blob/main/README.md)
- Stars, [issues](https://github.com/efcunha/dsh-suite/issues), and [PRs](https://github.com/efcunha/dsh-suite/pulls) are welcome (remove credentials first).

## License

[MIT](LICENSE)
