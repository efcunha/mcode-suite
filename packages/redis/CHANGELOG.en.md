# Changelog

[Português (Brasil)](CHANGELOG.md) · **English**

All notable changes to this plugin are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the versioning follows
[SemVer](https://semver.org/spec/v2.0.0.html/).

## [Unreleased]

## [0.1.0] — 2026-11-29

### Added

- `mcode-redis` plugin for the the original host (`>=0.2.2-rc.3`), with a host-independent core
  (`mcode-redis/core`).
- Multiple Redis connections, each one with its own host/port/database, TLS, namespace prefix,
  read-only flag, and password from a masked field or the `DSH_REDIS_PASSWORD_<NOME>` environment
  variable.
- Bounded connection pool (`min`/`max`), with a `PING` health check and the discarding of idle
  connections that time out.
- Command executor with a ceiling on in-flight operations, a queue with back-pressure, a
  per-command timeout, and automatic retries only for idempotent commands.
- Value codec (`json`, `string`, `raw`) with an optional type hint for `Date`, `Map`, `Set` and
  `Buffer`.
- Operations by data type: keys, strings, hashes, lists, sets, and sorted sets, plus `pipeline()`
  and `multi()`.
- Cursor-based scanning (`SCAN`) with a key limit; the `KEYS` command is not exposed.
- Distributed lock with atomic acquisition, release, and renewal through Lua scripts with token
  checking, plus a renewal routine (watchdog) for the locks held by this process.
- Thirteen tools visible to the model: `redis_list`, `redis_get`, `redis_set`, `redis_del`,
  `redis_scan`, `redis_exists`, `redis_ttl`, `redis_type`, `redis_hgetall`, `redis_hset`,
  `redis_incrby`, `redis_lock` and `redis_unlock`.
- Three layers of write protection: read-only mode (global and per connection), human approval
  before every write (with the connection, key, and value on the card), and blocking of the
  destructive tools.
- The read-only and destructive-tool denials are enforced by the host's `ctx.tools.guard`, which
  is monotonic: no later listener can turn a denial into a permission.
- Visual settings panel (DSH "Settings → Redis") with one-click connectivity testing, connection
  editing and removal, and protection editing; the changes apply immediately, without restarting
  the DSH.
- Hot rotation: saving in the panel recreates only the pool of the changed connections. The
  registry owns the lifecycle of each service: the pool is warmed up and the lock renewal routine
  starts working along with it.
- `volatile` configuration schema for the host's native Config, with descriptions in Portuguese.
- Error messages with a "Next step" line for the most common failures (connection refused, DNS,
  timeout, authentication, read-only, memory, and invalid counter).
- 178 automated tests covering configuration, codec, pool, executor, operations, lock, tools,
  approval gate, manifest, settings backend, and integration against a real Redis 7.
- Documentation for use behind an SSH tunnel: the plugin speaks plain Redis (TCP) and does not
  open a tunnel on its own; the connection points to the local port of the tunnel.

### Verified against the production Redis

The plugin was deployed against the CloudPilot Redis, which sits on the private network of a VPS
and is not exposed publicly. The path is an SSH tunnel over a `socat` sidecar on the VPS, with the
same design already used by `mcode-sql` for PostgreSQL. The 14 integration checks passed against
that Redis, and on the host the 13 tools were registered with the connection marked as read-only.

[Unreleased]: https://github.com/efcunha/dsh-database/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/efcunha/dsh-database/releases/tag/mcode-redis-v0.1.0
