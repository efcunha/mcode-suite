<p align="center">
  <img src="assets/cover.png" alt="Capa do plugin Redis" width="720">
<p align="center">
  <picture>
    <source media="(max-width: 700px) and (prefers-color-scheme: dark)" srcset="docs/assets/intro/workflow-en-mobile-dark.svg">
    <source media="(max-width: 700px)" srcset="docs/assets/intro/workflow-en-mobile-light.svg">
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/intro/workflow-en-dark.svg">
    <img alt="Redis plugin workflow" src="docs/assets/intro/workflow-en-light.svg" width="1200">
  </picture>
</p>


</p>


# Redis — plugin for MiniMax Code

[Português (Brasil)](README.md) · **English**

> **Redis cache and datastore for the agent: reads and writes with a bounded pool, a distributed lock, and approval before every write.**

A local **MiniMax Code** plugin that exposes Redis as a **stdio MCP server**, with thirteen
tools: multiple connections, a connection pool that is bounded and health-checked with `PING`,
safe cursor-based scanning (never `KEYS`), a per-connection value codec, a distributed lock
with automatic renewal, and three independent layers of protection against accidental writes.

The source code lives in `D:\Projetos\mcode-suite\packages\redis` and is packaged as the
MiniMax Plugin `mcode-redis`.

## Features

| Module | Main capabilities |
| :--- | :--- |
| **Multiple connections** | Configure as many instances as you need (`cache`, `sessions`, `queue`…). Each one has its own host/port/database, TLS, key namespace prefix, and read-only flag; the password comes from the environment (`MCODESUITE_REDIS_PASSWORD_<NAME>`) |
| **Bounded, healthy pool** | Connections warmed up to `pool.min`, capped at `pool.max`, health-checked with `PING`, and idle connections past the timeout are dropped — Redis `connected_clients` does not grow forever |
| **Command governance** | A ceiling on in-flight operations, a queue with back-pressure, a per-command timeout, and automatic retries **only** for idempotent operations (`INCRBY` is never retried) |
| **Safe scanning** | `redis_scan` uses the `SCAN` cursor, respects the key limit, and reports when the result was truncated. The blocking `KEYS` command is not exposed |
| **Distributed lock** | Atomic acquisition (`SET NX PX`), token-guarded release and renewal through Lua scripts, and a watchdog that renews held locks so a long critical section never loses the lock to TTL expiry |
| **Three protection layers** | Read-only mode (global and per connection), human approval before every write (showing the connection, key, and value on the card), and a block on destructive tools (`redis_del` ships disabled) |

## Installing on MiniMax Code

The plugin is packaged from the `mcode-suite` repository and copied into the MiniMax Code
plugins folder. At the root of the suite (`D:\Projetos\mcode-suite`):

```bash
npm run build             # packages plugins/<package>/ (manifest + server.mjs)
npm run install:plugins   # copies to C:\Users\ECUNHA\.minimax\plugins
```

The installed package is `C:\Users\ECUNHA\.minimax\plugins\mcode-redis` — the name comes
from `packages/redis/plugin/.minimax-plugin/plugin.json`.

After the install, the Desktop recognizes the plugin and its MCP servers enter the tool
catalog of the **next session**.

### Reinstalling after a code change

Run `npm run build` and `npm run install:plugins` again, at the root of the suite. The
install step clears the destination before copying, so the reinstall is complete.

## Configuration

The configuration is a **user JSON file**, outside the plugin package and outside the
repository:

- `~/.mcode-suite/redis.json` (default);
- or the path pointed at by `MCODESUITE_REDIS_CONFIG`;
- the base folder can be changed with `MCODESUITE_HOME`.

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
  "pool": {
    "min": 2,
    "max": 16,
    "idleTimeoutMs": 30000,
    "healthCheckMs": 15000
  },
  "executor": {
    "coreSize": 8,
    "maxSize": 32,
    "queueCapacity": 1024,
    "timeoutMs": 3000,
    "rejectPolicy": "abort",
    "retry": { "maxAttempts": 3, "backoffMs": 200 }
  },
  "codec": {
    "value": "json",
    "typeHint": false
  },
  "lock": {
    "defaultTtlMs": 30000,
    "watchdogIntervalMs": 1000,
    "renewAheadMs": 10000,
    "releaseOnDispose": false
  },
  "tools": {
    "enabled": true,
    "allowDestructive": false
  },
  "readOnly": false,
  "writeApproval": true,
  "maxKeys": 500
}
```

### Real example from the CloudPilot environment

In the CloudPilot environment Redis runs on the VPS and is reached through a local SSH tunnel
(`127.0.0.1:16379`). The `cloudpilot` connection points at that port:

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

### Password through an environment variable

The password **never enters the repository**. Use the environment variable
`MCODESUITE_REDIS_PASSWORD_<CONNECTION NAME IN UPPERCASE>` — for the `cloudpilot` connection,
`MCODESUITE_REDIS_PASSWORD_CLOUDPILOT`; for the `cache` connection,
`MCODESUITE_REDIS_PASSWORD_CACHE`. Characters outside `A-Z`, `0-9`, and `_` become `_`.

The password precedence is: the `password` field in the file → the password embedded in the
`url` → the environment variable.

### Redis behind an SSH tunnel

The plugin speaks plain Redis (TCP): it does not open an SSH tunnel on its own. In the
CloudPilot environment the tunnel is opened by `D:\Projetos\Login-Cloud-Services.ps1`,
which listens on `127.0.0.1:16379` and forwards to the `redis` container on the VPS. **If the
tunnel is not up, the connection fails** with `ECONNREFUSED` — run the script before using the
`cloudpilot` connection.

## Tools

| Tool | What it does | Confirmation |
| :--- | :--- | :--- |
| `redis_list` | Lists connections, pings each one, and shows the guardrails in force | no |
| `redis_get` | Reads a key and returns it deserialized according to the codec | no |
| `redis_set` | Writes a key, with optional TTL | **yes** |
| `redis_del` | Deletes one or more keys | **yes** + requires `allowDestructive` |
| `redis_scan` | Cursor-based scan with a key limit | no |
| `redis_exists` / `redis_ttl` / `redis_type` | Existence, remaining TTL, and stored type | no |
| `redis_hgetall` | Reads the fields of a hash | no |
| `redis_hset` | Writes one field of a hash | **yes** |
| `redis_incrby` | Atomically increments (or decrements) a counter | **yes** |
| `redis_lock` / `redis_unlock` | Distributed lock with an opaque token | no |

## Write approval

The write tools (`redis_set`, `redis_hset`, `redis_incrby`), the destructive one
(`redis_del`), and the lock tools receive the boolean `confirm` parameter in the MCP schema.
When `writeApproval` is on (the default), the first call returns **CONFIRMACAO NECESSARIA**
with the destination, key, and value; it only runs after the user confirms, by repeating the
same call with `confirm: true`.

The read tools have no `confirm`. `redis_lock` and `redis_unlock` receive the parameter for
schema uniformity, but **do not require confirmation**: they follow read-only mode and are
coordination primitives with a TTL.

## Quick troubleshooting

| Symptom | Likely cause | Solution |
| :--- | :--- | :--- |
| `redis_list` shows `127.0.0.1:6379` without you configuring anything | No external connection configured | Add `connections` to `~/.mcode-suite/redis.json` and restart the plugin |
| `ECONNREFUSED` | Redis service stopped, wrong host/port, or the SSH tunnel is down | Check the destination with `redis_list`; in the CloudPilot environment, run `D:\Projetos\Login-Cloud-Services.ps1` |
| `NOAUTH` / authentication failure | Wrong credentials | Set `MCODESUITE_REDIS_PASSWORD_<NAME>` or fix the `password` field |
| `ERR value is not an integer or out of range` from `redis_incrby` | The key was written by `redis_set` (JSON) and is not a counter | Use a key created by `redis_incrby` itself, or switch `codec.value` to `string` |
| `redis_del` refused | Destructive tool blocked by default | Enable `tools.allowDestructive` in the configuration |
| Write refused | Global or per-connection read-only mode | Review `readOnly` (global and per connection) |
| The write comes back asking for confirmation | `writeApproval` is on (the default) | Confirm with the user and repeat with `confirm: true` |

## Documentation

- [Usage guide](docs/USAGE.en.md) · [Full reference](docs/REFERENCE.en.md) · [Release notes](CHANGELOG.md)
- Suite: [mcode-suite overview](../../README.md)

## License

[MIT](LICENSE)
