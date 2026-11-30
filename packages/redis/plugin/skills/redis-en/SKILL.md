---
name: redis-en
description: Use when the task involves Redis - listing configured connections, reading or writing keys, inspecting TTL/type/hash, scanning keys, counting with INCRBY, deleting keys, or acquiring and releasing a distributed lock. This is the English version of the Redis plugin for MiniMax Code.
---

# Redis

Thirteen Redis tools: a bounded connection pool, a per-connection value codec, three layers of
write protection (global and per-connection read-only, write approval, and blocking of the
destructive tools) and a distributed lock with automatic renewal.

## Before you start

1. Call `redis_list`: it shows the configured connections, the target of each one
   (host:port/database), the key prefix, the read-only mode, TLS and the result of the
   PING. It is the diagnostic for the whole environment.
2. If `127.0.0.1:6379` shows up without you having configured anything, the plugin is on its
   automatic local fallback. This is not an error, but it is almost never the target you want:
   configure the real connection (see the "Configuration" section below).
3. Pick the destination with the `connection` parameter (the connection name). Without it, the
   first connection in the configuration is used.

## Tools

| Tool | Use |
| :-- | :-- |
| `redis_list` | State of the connections, destination, protections in force and the PING of each one |
| `redis_get` | Reads the key and returns the **decoded** value, according to the codec of the connection |
| `redis_set` | Writes the key (`value` as text, parsed as JSON when valid); `ttlSeconds` optional |
| `redis_del` | Deletes one or more keys - **destructive**, blocked by configuration |
| `redis_scan` | Cursor-based scan (SCAN, never KEYS); accepts `match` and `limit` |
| `redis_exists` | Whether the key exists |
| `redis_ttl` | Seconds until it expires (-1 = no expiry, -2 = key does not exist) |
| `redis_type` | Type of the value stored in the key |
| `redis_hgetall` | All the fields of the hash |
| `redis_hset` | Writes a field of the hash |
| `redis_incrby` | Increments (or decrements, with a negative value) a counter atomically |
| `redis_lock` | Acquires the distributed lock and returns the opaque token |
| `redis_unlock` | Releases the lock, checking the token |

## How to request approval

The write tools (`redis_set`, `redis_hset`, `redis_incrby`, `redis_del`) and the lock
tools receive the boolean `confirm` parameter. When a call comes back with
"CONFIRMACAO NECESSARIA":

1. show the user the reason returned (destination connection, key, value, TTL) and **ask**;
2. only after an affirmative answer, call the same tool with `confirm: true`;
3. if the user declines, do not repeat the call.

The read tools (`redis_list`, `redis_get`, `redis_scan`, `redis_exists`,
`redis_ttl`, `redis_type`, `redis_hgetall`) have no `confirm`: they go straight through.

## Write protections

| Protection | Configuration | Effect |
| :-- | :-- | :-- |
| Global read-only | `readOnly: true` | Refuses every write, the lock included |
| Per-connection read-only | `readOnly` on the connection | Refuses the write on that connection only |
| Write approval | `writeApproval` (on by default) | A write becomes a confirmation card |
| Destructive tool | `tools.allowDestructive` (off by default) | `redis_del` is refused |

The refusal comes with the reason and the next step. Do not work around it by trying another
tool: if the connection is read-only, even `redis_lock` is refused.

## Distributed lock

`redis_lock` returns an opaque token; `redis_unlock` requires that token and only releases the
lock if it is still yours (the release checks the token in a Lua script, like the renewal).

- It **does not ask for confirmation**: it is a coordination primitive with a TTL, and requiring
  approval on every step would make the acquire/release pair impractical. It follows the
  read-only mode.
- The renewal is automatic while the process holds the lock, so a long critical section does not
  lose the lock to expiry.
- Always release with `redis_unlock` passing the token, when the critical section ends.
- If `acquired` comes back `false`, another session already holds the lock: do not try again in
  a loop.

## Best practices

- `redis_incrby` requires the key to hold an integer. A key created by `redis_set` with the
  `json` codec stays as JSON text (`"1"`) and Redis refuses it with
  `ERR value is not an integer`: use a key created by `redis_incrby` itself, or
  `codec.value: string`.
- `redis_scan` is bounded by `maxKeys` (500 by default) and warns when the list was truncated:
  refine the `match` instead of repeating the same scan.
- `redis_del` deletes at most 1000 keys per call: delete in smaller batches.
- Codec: `json` (default) parses/stringifies, `string` stores plain text, `raw` stores
  binary. Do not mix codecs on the same key.

## Configuration

The plugin reads the configuration from the user's JSON file, outside the package:

- `~/.mcode-suite/redis.json` (or the path pointed at by `MCODESUITE_REDIS_CONFIG`).

Example:

```json
{
  "connections": [
    { "name": "cache", "host": "redis.internal", "port": 6379, "db": 0, "keyPrefix": "cache:" }
  ],
  "tools": { "allowDestructive": false },
  "writeApproval": true
}
```

The password does not go in the file: use the environment variable
`MCODESUITE_REDIS_PASSWORD_<CONNECTION NAME IN UPPERCASE>` (for the `cache` connection,
`MCODESUITE_REDIS_PASSWORD_CACHE`). The plugin speaks plain Redis
(TCP): for a Redis that only exists in the private network of another machine, open an SSH tunnel
and point the connection at the local port.

In the CloudPilot environment the Redis tunnel already exists: it is opened by
`D:\Projetos\Login-Cloud-Services.ps1` and listens on `127.0.0.1:16379`, forwarding to the
`redis` container on the VPS. The `cloudpilot` connection in the configuration uses that port.

## When the configuration is missing

- Without a configuration file, the plugin connects to the local Redis `127.0.0.1:6379`,
  database 0, with no password. The read tools work; the writes fail with `NOAUTH` or
  `ECONNREFUSED`.
- `NOAUTH` / `WRONGPASS`: wrong credential - fix the password in the file or set
  `MCODESUITE_REDIS_PASSWORD_<NAME>`.
- `ECONNREFUSED`: service stopped, wrong host/port or firewall - check the destination with
  `redis_list`.
- `Nenhuma conexão Redis chamada X foi encontrada`: the connection name does not exist - use
  `redis_list` to see the names.
- Destructive tool blocked: `tools.allowDestructive: true` is missing from the configuration.
- `Erro de configuração` in the server log: the JSON has an invalid field (port, pool, timeout).
  The plugin starts without the tools until the configuration is fixed.
