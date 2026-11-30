# dsh-redis validation record

[Português (Brasil)](VALIDATION.md)

This document records **what was verified** in this delivery and **what was not**. Each item
below is reproducible: the command shown produces the described result.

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

## Environment

| Item | Value |
| :--- | :--- |
| Host | DeepSeek Harness `0.2.2-rc.5` (official desktop build) |
| Node | `v24.13.1` |
| npm | `11.8.0` |
| OS | Windows 11 |
| Integration Redis | `redis:7-alpine` in Docker, listening on `127.0.0.1:6399` |

## Automated checks

```bash
cd packages/redis
npm run typecheck     # tsc --noEmit, no errors
npm run build         # tsc + settings panel build
npm test              # node --test "test/*.test.mjs"
```

**164 checks, all passing**, across 14 files (178 with the real integration):

| File | Covers |
| :--- | :--- |
| `config.test.mjs` | URI vs field precedence, defaults, ranges, validation, environment variable |
| `codec.test.mjs` | key serialization with prefix, JSON/string/raw, type hints, errors |
| `pool.test.mjs` | warming, borrowing, the `max` ceiling, queue with `AbortSignal`, disposal, idleness, health check (including in parallel) |
| `executor.test.mjs` | admission, queueing, back-pressure, timeout, retries of idempotent commands only, metrics |
| `operations.test.mjs` | keys, strings, hashes, lists, sets, sorted sets, `pipeline`, `multi`, scanning |
| `lock.test.mjs` | atomic acquisition, mutual exclusion, token-guarded release, renewal, watchdog, `withLock` |
| `tools.test.mjs` | the thirteen tools, description and rendering, `parseToolValue`, error hints |
| `approval-gate.test.mjs` | the `tools/pre-execute` gate: reads allowed, global and per-connection read-only, destructive blocked, `ask` under the `ask` policy, `deny` under `never` |
| `settings-web.test.mjs` | snapshot without secrets, save, remove, revision conflict, read-only, connectivity test, body and origin limits |
| `logging.test.mjs` | log rate limiting and the ioredis `error` listener |
| `host-contract.test.mjs` | mirror of the host's JSON Schema validator, `Config` serialization, and output contracts |
| `manifest.test.mjs` | manifest, `exports`, `files`, `cordis.patch.yml`, locales, icon |
| `registry.test.mjs` | hot rotation: connection added, removed, and changed; untouched ones are preserved |
| `factory.test.mjs` | URI vs field precedence in the ioredis client, environment password, TLS, pool warming |
| `hardening.test.mjs` | pool-wide ceiling, key cap, integer `amount`, fail-closed classification |
| `lock-races.test.mjs` | release vs renewal, `onLost` on a normal release, short TTL vs the renewal routine |
| `integration.test.mjs` | 14 checks against a **real Redis 7** (skipped without `DSH_REDIS_TEST_URL`) |

The `dsh-sql` package (repository root) is unaffected: `npm run typecheck` and `npm test` at the
root pass with **216 checks and 1 skipped** (the optional PostgreSQL integration, which requires
the `DSH_SQL_TEST_POSTGRES` variable).

## Integration against a real Redis

```bash
docker run -d --rm --name dsh-redis-test -p 6399:6379 redis:7-alpine
$env:DSH_REDIS_TEST_URL='redis://127.0.0.1:6399/0'
npm run test:integration
```

**14 checks, all passing** against the real Redis 7: `PING`, string write/read/expiry, the
`string` codec, hash, list, set, sorted set, atomic counter, cursor-based scanning, `pipeline`,
`multi`, lock mutual exclusion, an invalid token not releasing someone else's lock, the watchdog
keeping the lock alive past its TTL, key-prefix isolation, the tools working end to end, and the
pool keeping connections alive.

Without `DSH_REDIS_TEST_URL` those 14 checks are **skipped** — the file never tries to download,
start, or contact any service. With the variable set, the full suite passes 150 checks (136 + 14).

## Real-host verification

Done in an **isolated scratch profile** (`dsh --profile redis-check`), created only for this round
and removed afterwards. The user's `desktop` profile was not touched.

1. **Bundle installation** — `dsh plugin --profile redis-check add <package path>`: the package
   `dsh-redis@0.1.0` was installed and the `dsh-redis` line entered the profile's bundle list.
2. **Configuration composition** — `dsh --profile redis-check --dump-config` showed the `redis`
   row with the `cordis.patch.yml` config applied (`pool.min/max`, `tools.enabled`,
   `tools.allowDestructive`, `readOnly`).
3. **Plugin load** — booting the profile logged `[dsh-redis] conectando ao Redis...`, confirming
   that `apply` ran and the registry was built.
4. **Tool registration** — a disposable probe plugin (created only for this round, removed
   afterwards) read `ctx.tools.definitions()` inside the host: **42 tools in total, 13 of them
   from Redis**, namely `redis_del`, `redis_exists`, `redis_get`, `redis_hgetall`, `redis_hset`,
   `redis_incrby`, `redis_list`, `redis_lock`, `redis_scan`, `redis_set`, `redis_ttl`,
   `redis_type`, and `redis_unlock`.
5. **Schemas in the model-facing set** — `ctx.tools.schemas()` returned the same 42 items, with
   each Redis tool's `parameters` in the JSON Schema format the host accepts (no
   `minimum`/`maximum`, `oneOf` only where there is a `null`).
6. **Monotonic guard available** — `ctx.tools.guard` exists in host `0.2.2-rc.5` and the plugin
   uses it for the synchronous denials (global and per-connection read-only, the destructive tool,
   and the master switch). The host's guard is monotonic: no later listener can turn a denial back
   into permission.
7. **Host against the real Redis** — with a patch overlay pointing at the Docker Redis 7
   (`127.0.0.1:6399`), the host loaded the plugin, connected for real, and warmed the pool
   (`[dsh-redis] conexão 1/1 estabelecida`, `[dsh-redis] pool aquecido: 1/1 conexões prontas`).
8. **Packaging** — `npm pack --dry-run` listed 74 files (112 kB), including `lib/`,
   `lib/client.js`, `cordis.patch.yml`, `locale/*.json`, `assets/plugin-icon.webp`, both READMEs,
   the CHANGELOG, and `docs/`.

## Deployment against the production Redis (VPS)

The plugin was deployed against the **real CloudPilot Redis**, which lives on a VPS's private
network (`admin@86.48.21.112`) and is **not** exposed publicly. Because the plugin speaks plain
Redis (TCP), the path is an SSH tunnel — the same design the `dsh-sql` already uses for
PostgreSQL.

| Piece | Where | What |
| :--- | :--- | :--- |
| `redis-tunnel` sidecar | VPS, `cloudpilot` network | `alpine/socat` with `--restart unless-stopped`, publishing `127.0.0.1:16379` → `redis:6379` |
| SSH tunnel | `E:\Login-Cloud-Services.ps1` | `Start-CloudPilotTunnel`, a generic function that now serves PostgreSQL (`15432`) and Redis (`16379`) |
| `cloudpilot` connection | profile's `cordis.patch.yml` | `127.0.0.1:16379`, `readOnly: true`, `allowDestructive: false`, `writeApproval: true`, `maxKeys: 200` |

Checks performed:

1. **Authentication** — the VPS Redis uses `requirepass` (the password comes from the container's
   `REDIS_PASSWORD`). With no `username` in the configuration, the plugin sends `AUTH <password>`,
   which is what `requirepass` expects; with a `username`, it would send `AUTH <username>
   <password>`, the ACL form.
2. **All 14 integration checks passed** against that Redis, through the tunnel.
3. **In the host**, with the desktop profile's configuration block copied into a test profile:
   `[dsh-redis] conexão 1/1 estabelecida`, `[dsh-redis] pool aquecido: 1/1 conexões prontas`, and
   the **13 `redis_*` tools registered**.
4. **The read-only protection holds** — `redis_list` returns the connection with `readOnly: true`,
   and the gate refuses any write on it.
5. **The tunnel is idempotent** — a second call finds the port open and does not open another
   tunnel; if the sidecar is stopped on the VPS, it is started first.

The Redis in question holds production data (metrics, operations snapshots, billing), which is why
the connection is **read-only** by default.

## Defects found and fixed during validation

| Defect | How it showed up | Fix |
| :--- | :--- | :--- |
| `redis_del` never reached the approval card | The gate only handled `kind === 'write'`, so a destructive write passed straight through with `writeApproval: true` | The gate now handles `write` and `destructive`; `kind === 'lock'` still asks for nothing |
| `ECONNREFUSED` became an unhandled Node event | Without an `error` listener, ioredis brought the process down on every connection attempt | Every client gets an `error` listener; the same failure is logged at most once every 5 minutes |
| Noisy connection log | `[dsh-redis] conectando ao Redis...` and the connection error repeated on every retry | Rate-limited logging (`src/logging.ts`) |
| Serialized health check | The `PING`s ran one after another, adding up each remote Redis's latency | The `PING`s of a segment run in parallel; a failing connection leaves the pool and a healthy one goes back |
| `redis_set` with a TTL returned `ttl: null` against an `output.schema` that demanded an integer | The host contract test caught the mismatch | The schema now accepts `integer` or `null`; the same applies to `value` and `token` |
| `scanKeys('pattern')` returned an empty list without a word | The function only looked at `options.match`; a pattern passed as text fell into the void | `scanIter`/`scanKeys` now accept the pattern as a shorthand (`string` or `{ match }`) |
| `isHeldByMe(key)` without a token crashed | The signature demanded a token; calling it without one raised a `TypeError` | Without a token, the function answers whether the lock is held by this process |
| `stats().pool.total` did not exist | The pool metrics did not count live connections | `PoolStats` gained `total` (active + idle + being health-checked) |

### Defects found by code review

An independent code review (an agent focused on resource leaks, races, the approval gate, output
contracts, secrets, and idempotency) found defects the tests had not reached. All were fixed and
each got a regression test:

| Defect | Severity | Fix |
| :--- | :--- | :--- |
| The raw URL went to ioredis, ignoring the explicit password, the environment password, and `tls: false` | high | The client is always built from the already-resolved fields; the URL only fills in what was missing |
| A service created during hot rotation was never warmed and had no watchdog | high | The registry owns the lifecycle: `sync()` warms the pool and starts the renewal routine for every service it creates |
| The `pool.max` ceiling applied per segment instead of pool-wide | high | The ceiling is now pool-wide, with one segment's queue served by a connection released in another |
| An unclassified plugin tool would pass without approval | medium | Classification became a field of the definition itself, checked at build time, and the default is now "write" (fail closed) |
| The read-only denials were ordinary listeners, not guards | high | The three synchronous denials moved to the host's `ctx.tools.guard`, which is monotonic |
| An unknown approval policy blocked every write forever | medium | An unreadable policy is now treated as `ask` (request confirmation), not as a permanent denial |
| A retry started while the abandoned attempt was still running | medium | The next attempt only starts after the previous one finishes |
| A normal release was reported as "lock lost" (`onLost`) | medium | The entry leaves the registry before the Lua script, and the routine re-checks the registry before declaring a loss |
| `renewAheadMs` larger than the TTL made the lock eternal | low | Renewal is deferred to at most half the TTL |
| The host's `update` received the write without the revision | medium | The expected revision is now passed on the fallback path |
| `tools.enabled` was not honoured | low | The switch turns off every plugin tool at the gate, without restarting DSH |
| The service fingerprint stored the password in cleartext | medium | The secret enters as a SHA-256 digest |
| `redis_incrby` accepted a fractional value | medium | It now requires an integer, with a message that says what to adjust |
| `redis_del` accepted a list with no size limit | low | A ceiling of 1000 keys per operation, and the approval card summarises the list |
| A 1 or 2 character password came back in cleartext in an error message | low | Secrets of any length are redacted |

## What was **not** verified

These points are still open and should be exercised before the delivery is treated as accepted in
production:

- **The visual panel was not opened in a browser.** The HTTP backend has 15 automated checks
  (snapshot, save, remove, conflict, read-only, connectivity test, body and origin limits), but
  the React rendering, the **Test** button, the edit flow, and the confirmation behavior **were
  not** visually inspected.
- **Approval was not exercised with a real user.** The gate was tested with a mock host context
  and confirmed in the real host (the `ctx.tools.guard` exists and fires), but the confirmation
  card the host draws from the `reason` was not visually inspected.
- **The `settings` service injection is the most fragile point.** If the host does not inject
  `settings` into the plugin, the panel stays read-only and nothing is persisted; that has not
  been confirmed in the real host yet.
- **Hot rotation was not observed in the host.** Reconfiguring to recreate only the pool of the
  changed connection has unit coverage in the registry (and the registry now owns the service
  lifecycle), but the effect in the host (saving in the panel and seeing the change apply on the
  next call) was **not** observed.
- **TLS and ACL were not exercised.** The integration used a Redis 7 without TLS and without an
  ACL user. The VPS Redis uses `requirepass` (password authentication), which **was** exercised;
  ACL with a username and password was not.
- **Live pool reconfiguration was not observed.** `registry.sync()` has unit coverage, but the
  rotation with open connections was not seen in the host.
- **Writing to the production Redis was not exercised.** The connection is read-only and the gate
  was verified refusing the write; the write path against a real Redis was exercised only against
  the Docker test Redis.
