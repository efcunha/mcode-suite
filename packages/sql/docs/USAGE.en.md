# SQL plugin usage guide
**English** · [Português (Brasil)](docs/USAGE.md)


[Overview](../README.en.md) · [Full reference](REFERENCE.en.md) · [Plugin skill](../plugin/skills/sql/SKILL.md) · [Release notes](../CHANGELOG.md) · [Português (Brasil)](USAGE.md)

This guide covers the plugin installation in **MiniMax Code**, the user configuration file, the tunnel to remote databases, the write approval flow and the reference for the six tools.

## 1. Installation on MiniMax Code

The plugin is a **local plugin**: a stdio MCP server (`mcode-sql`) and the `sql` Skill. There is no registry publication; the package comes out of the suite build.

| | Path |
| :--- | :--- |
| Source code | `D:\Projetos\mcode-suite\packages\sql` |
| Installed package | `C:\Users\ECUNHA\.minimax\plugins\mcode-sql` |

At the suite root (`D:\Projetos\mcode-suite`):

```bash
npm install               # root dependencies (first time only)
npm run build             # packages plugins/<package>/ (manifest + server.mjs)
npm run install:plugins   # copies to C:\Users\ECUNHA\.minimax\plugins
```

**To reinstall after changing the code:** run `npm run build` and then `npm run install:plugins`, at the suite root. The build uses esbuild and produces a self-contained `server.mjs`, with no external `node_modules`; `install:plugins` rebuilds the plugin folder from `plugins/mcode-sql`.

After installing, **start a new MiniMax Code session**: the MCP servers enter the tool catalog of the next session.

### Verification

```bash
node scripts/smoke-mcp.mjs sql         # packages, boots the server and runs initialize + tools/list
node scripts/verify-install.mjs sql     # boots the installed package the way the Desktop does
node scripts/validate-plugin.mjs sql    # checks the MiniMax Plugin V1 format
npm run typecheck                       # tsc of the runtime and of the four packages
npm test                                # inherited suite of the four plugins
```

## 2. Configuration

### 2.1 Where the file lives

The configuration is a **user JSON file, outside the repository**. The resolution order is:

| Order | Source | Path |
| :-- | :--- | :--- |
| 1 | Environment variable | `MCODESUITE_SQL_CONFIG=<path to the JSON file>` |
| 2 | Configuration folder | `~/.mcode-suite/sql.json` (or `<MCODESUITE_HOME>/sql.json`, when `MCODESUITE_HOME` is set) |

The file is read when the MCP server boots. **Changing the configuration requires restarting MiniMax Code.**

If the file does not exist — or is invalid JSON — the server **still boots**, with a temporary in-memory SQLite connection named `default` (`:memory:`). `sql_list` and `sql_health` warn that you are on the in-memory database; do not draw business conclusions from a result that comes from that connection.

### 2.2 Full example

```json
{
  "connections": [
    {
      "name": "local",
      "engine": "sqlite",
      "file": "C:/data/app.db"
    },
    {
      "name": "prod",
      "engine": "postgres",
      "url": "postgres://readonly@db.internal:5432/app?sslmode=require",
      "readOnly": true
    },
    {
      "name": "legacy",
      "engine": "mysql",
      "host": "127.0.0.1",
      "port": 3306,
      "user": "root",
      "database": "legacy"
    }
  ],
  "maxRows": 1000,
  "queryTimeoutMs": 60000,
  "execTimeoutMs": 120000,
  "readOnly": false,
  "writeApproval": true,
  "redactColumns": false
}
```

### 2.3 Global fields

| Field | Type | Default | Range / effect |
| :--- | :--- | :--- | :--- |
| `connections` | array | one in-memory SQLite connection (`default`, `:memory:`) | The connection list; without it, the plugin uses the in-memory database |
| `maxRows` | integer | `1000` | Must be > 0; capped at `10000`. Limits every read-only query |
| `queryTimeoutMs` | number (ms) | `60000` | Must be > 0; clamped to the 5 s to 600 s range |
| `execTimeoutMs` | number (ms) | `120000` | Must be > 0; clamped to the 5 s to 600 s range |
| `readOnly` | boolean | `false` | `true` disables `sql_exec` across the plugin |
| `writeApproval` | boolean | `true` | `false` turns the write approval off (use with care) |
| `redactColumns` | boolean or string array | `false` | `true` enables the built-in redaction rules; an array defines the patterns |

### 2.4 Connection fields

| Field | Type | Default | Notes |
| :--- | :--- | :--- | :--- |
| `name` | string | — | **Required**. Unique, case-insensitive. This is the value used in `connection` on the tools |
| `engine` | string | — | **Required**: `sqlite`, `mysql` or `postgres` |
| `url` | string | — | `postgres://`, `postgresql://`, `mysql://`, `sqlite:` or `file:`. Accepts `?sslmode=` and `?ssl=` |
| `host` | string | `localhost` | Only for `mysql`/`postgres` |
| `port` | number | `5432` (PostgreSQL) · `3306` (MySQL) | From 1 to 65535 |
| `user` | string | `` | Only for `mysql`/`postgres` |
| `password` | string | `` | Prefer the environment variable (see below) |
| `database` | string | — | **Required** for `mysql`/`postgres`; the plugin refuses a connection without it |
| `file` | string | `:memory:` | Only for `sqlite`; path to the database file |
| `readOnly` | boolean | `false` | `true` blocks `sql_exec` **on that connection only** |
| `ssl` | boolean, string or object | — | Only for `mysql`/`postgres`; see `TLS and SSL` |

When the same field appears in the `url` and explicitly, **the explicit field wins** — except for the password, which follows the precedence in section 2.6.

### 2.5 Examples

**CloudPilot environment** (PostgreSQL on the VPS, reached through the SSH tunnel on `127.0.0.1:15432`):

```json
{
  "connections": [
    {
      "name": "cloudpilot",
      "engine": "postgres",
      "host": "127.0.0.1",
      "port": 15432,
      "user": "cloudpilot",
      "database": "cloudpilot",
      "readOnly": true
    }
  ],
  "maxRows": 1000,
  "readOnly": true,
  "writeApproval": true
}
```

**Local SQLite:**

```json
{
  "connections": [
    { "name": "local", "engine": "sqlite", "file": "D:/Projetos/app/data/app.db" }
  ]
}
```

**MySQL with the password in the environment:**

```json
{
  "connections": [
    {
      "name": "mysql-dev",
      "engine": "mysql",
      "host": "127.0.0.1",
      "port": 3306,
      "user": "app",
      "database": "app"
    }
  ]
}
```

### 2.6 Password

The password **does not go into the repository**. Every connection reads its password from its own environment variable:

```powershell
$env:MCODESUITE_SQL_PASSWORD_CLOUDPILOT = '<password>'
```

The variable name is the connection name in uppercase, with everything that is not a letter or a digit turned into `_`:

| Connection | Variable |
| :--- | :--- |
| `cloudpilot` | `MCODESUITE_SQL_PASSWORD_CLOUDPILOT` |
| `prod` | `MCODESUITE_SQL_PASSWORD_PROD` |
| `mysql-dev` | `MCODESUITE_SQL_PASSWORD_MYSQL_DEV` |

Precedence, from highest to lowest:

1. the connection `password` field;
2. the password embedded in the `url` (`postgres://user:password@host/database`);
3. the `MCODESUITE_SQL_PASSWORD_<NAME>` environment variable.

The password never shows up in the approval card, in the connection listing or in the error logs.

### 2.7 TLS and SSL

The `ssl` field accepts:

| Value | Meaning |
| :--- | :--- |
| `true` / `false` | Turns TLS on or off |
| `"disable"` | No TLS (only on a trusted local network) |
| `"allow"` | Optional TLS |
| `"prefer"` | TLS if the server offers it |
| `"require"` | Mandatory TLS, without certificate validation |
| `"verify-ca"` | TLS with chain validation |
| `"verify-full"` | TLS with chain and host name validation |
| `{ "rejectUnauthorized": false }` | Accepts a self-signed certificate |
| `{ "ca": "<path or PEM>" }` | Trusts the given CA |

The `url` accepts the same set through `?sslmode=` or `?ssl=` (with `true`/`false`/`1`/`0`). When both exist, the explicit `ssl` field wins. For a self-signed certificate use `{ "rejectUnauthorized": false }` or provide a valid `ca`: a non-existent path fails with an explicit error.

### 2.8 Configuration validation

The configuration is validated when the server boots. Common errors:

| Message | Cause |
| :--- | :--- |
| `Each connection in connections needs a name field.` | Connection without `name` |
| `Duplicate connection name: ...` | Two equal names, ignoring case |
| `The engine of connection ... must be sqlite / mysql / postgres.` | Missing or invalid `engine` |
| `Connection ... has no database field.` | `mysql`/`postgres` without `database` |
| `maxRows must be an integer greater than 0.` | `maxRows` zeroed or negative |
| `Invalid ssl configuration for connection ...` | `ssl` outside the accepted modes, or an object with an unknown field |
| `redactColumns must be a boolean or a non-empty string array.` | `redactColumns` with an invalid type |

An invalid configuration **does not bring the server down**: the error is reported and the plugin boots without configuration.

## 3. Remote databases over an SSH tunnel

The plugin talks TCP straight to the database; it **does not open an SSH tunnel by itself**. If PostgreSQL or MySQL is only reachable through the server (firewall, container with no published port, restricted `pg_hba`), open a local port forward and point the connection at `127.0.0.1`.

### 3.1 CloudPilot environment

The CloudPilot PostgreSQL runs on the VPS, inside the `postgres` container, with no port published on the host. The tunnel is opened by the script `D:\Projetos\Login-Cloud-Services.ps1`, which listens on `127.0.0.1:15432` and forwards to the container.

```powershell
pwsh -File D:\Projetos\Login-Cloud-Services.ps1
```

The matching connection:

```json
{
  "connections": [
    {
      "name": "cloudpilot",
      "engine": "postgres",
      "host": "127.0.0.1",
      "port": 15432,
      "user": "cloudpilot",
      "database": "cloudpilot",
      "readOnly": true
    }
  ]
}
```

**If the tunnel is not up, the connection fails with `ECONNREFUSED`.** Run the script before using the tools: it is idempotent and, if the port is already open, it only reports that the tunnel is active.

### 3.2 Any other server

Example with OpenSSH on Windows, forwarding local port 15432 to the server's PostgreSQL:

```powershell
ssh -i $env:USERPROFILE\.ssh\id_ed25519_contabo -N `
  -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 `
  -L 127.0.0.1:15432:127.0.0.1:5432 admin@server.example
```

And the connection:

```json
{
  "connections": [
    {
      "name": "remote",
      "engine": "postgres",
      "host": "127.0.0.1",
      "port": 15432,
      "user": "reader",
      "database": "app",
      "readOnly": true,
      "ssl": "disable"
    }
  ]
}
```

The `"ssl": "disable"` setting is the right one here, because the traffic is already encrypted inside the SSH tunnel.

Recommendations:

- Use a dedicated read-only database user (`GRANT pg_read_all_data`, `ALTER ROLE ... SET default_transaction_read_only = on`) instead of the application credential.
- The tunnel is a user process: it goes down when the machine reboots. Run the script again (or schedule it) before using the connection.
- If the remote endpoint changes (recreated container), update the forward target and restart the tunnel.

## 4. Writes: always with confirmation

`sql_exec` (writes and DDL) goes through the approval gate. Over MCP, the boolean `confirm` parameter shows up on that tool only.

1. Call `sql_exec` normally.
2. The **first call runs nothing**: the answer is the approval card, with the target connection, the bound parameters, the separated statements and the risk warnings.
3. Show the card to the user and **ask for confirmation**.
4. Only after the confirmation, repeat the **same** call with `confirm: true`.
5. If the change needs verification, check it with a `sql_query`.

The first call answers like this:

```text
CONFIRMACAO NECESSARIA — a operacao exige aprovacao do usuario.
```

The card carries:

- the **target connection** (name, engine and address, never the password);
- the **bound parameters** (`$1=...` on PostgreSQL, `[1]=...` on SQLite/MySQL);
- the **separated statements**, following the target engine lexer, with the count per type;
- the **risk warnings** (`⚠️`): `DROP`, `TRUNCATE` and `DELETE`/`UPDATE` without `WHERE`.

### 4.1 Read-only mode

- `readOnly: true` **globally** disables `sql_exec` on every connection.
- `readOnly: true` **on the connection** disables `sql_exec` on that one only.
- In both cases the refusal is immediate and the confirmation changes nothing: it is configuration, not approval.
- Reading through `sql_query` stays allowed, and `sql_health` reports the state.

For a query-only workflow, prefer a global `readOnly: true` over relying on the approval gate.

## 5. Row limit, timeout and redaction

### 5.1 Row limit

- `maxRows` limits every read-only query: **1000 by default**, **10000 at most**.
- `limit` narrows a query further and can never go above `maxRows`.
- The result carries `rowCount` and `truncated` (`true` when the limit was reached).
- If `truncated` comes back `true`, refine the filter (`WHERE`) or ask for a larger `limit` before concluding.

### 5.2 Timeout

- `queryTimeoutMs` (60 s by default) applies to `sql_query`.
- `execTimeoutMs` (120 s by default) applies to `sql_exec`.
- On PostgreSQL and MySQL the timeout is also sent to the server; on SQLite the query runs in a separate process, so a long query does not block the agent.

### 5.3 Sensitive column redaction

- `redactColumns: true` enables 12 built-in substring rules, case-insensitive: `password`, `passwd`, `pwd`, `secret`, `token`, `api_key`, `apikey`, `access_key`, `private_key`, `credential`, `auth_key`, `session_key`.
- `redactColumns: ["phone", "/^card_/i"]` defines your own patterns: a case-insensitive substring, or a regular expression `/pattern/` or `/pattern/flags` (only the `i` and `u` flags).
- The **non-null** cells that match are replaced by `[REDACTED]` before rendering, in every format (`table`, `markdown`, `csv`, `json`). `NULL` is preserved.
- The result carries `redactedColumns` with the columns that were hit, and `sql_health` reports whether redaction is on.

## 6. Tool reference

### 6.1 Overview

| Tool | What it does | Confirmation | Timeout |
| :--- | :--- | :--- | :--- |
| `sql_list` | Lists the connections and tests each one with `SELECT 1`, in parallel | no | 30 s |
| `sql_health` | Tests the connections and summarizes the security configuration | no | 30 s |
| `sql_schema` | Lists tables or inspects columns, indexes and foreign keys | no | 30 s |
| `sql_stats` | Number of tables and rows, and space used | no | 30 s |
| `sql_query` | Read-only query with limit, parameters and format | no | `queryTimeoutMs` |
| `sql_exec` | Writes and DDL | **yes** | `execTimeoutMs` |

### 6.2 `sql_list`

No parameters. For every connection it returns `name`, `engine`, the target (`file` or `host:port/database`), `readOnly`, `ssl` and the test result (`ok` or `error`). When there is no configuration, it adds `implicitMemoryDefault: true`.

```json
{ "name": "sql_list", "arguments": {} }
```

### 6.3 `sql_health`

No parameters. It returns `ok`, the state of each connection and the policy summary: `readOnly`, `writeApproval` (and `writeApprovalDetail`), `maxRows`, `queryTimeoutMs`, `execTimeoutMs`, `redactColumns` and `redactPatternCount`.

```json
{ "name": "sql_health", "arguments": {} }
```

It is the first call to make when something fails: every error comes with a next-step hint.

### 6.4 `sql_schema`

| Parameter | Type | Optional | What it does |
| :--- | :--- | :--- | :--- |
| `table` | string | yes | One table; accepts `schema.table`. Without it, lists the tables |
| `tables` | string array | yes | Up to 20 tables in parallel; `table` has priority |
| `connection` | string | yes | Connection name; default: the first configured one |
| `schema` | string | yes | Filters the list by schema (PostgreSQL) |
| `pattern` | string | yes | Name filter: a case-insensitive substring or the `*` wildcard |

With `table`, the answer carries the columns (name, type, nullable, primary key, default value, PostgreSQL `enum` values and comment), the indexes and the foreign keys. With `tables`, the same for up to 20 tables.

```json
{ "name": "sql_schema", "arguments": { "connection": "cloudpilot", "pattern": "order*" } }
```

```json
{
  "name": "sql_schema",
  "arguments": { "connection": "cloudpilot", "tables": ["orders", "users"] }
}
```

### 6.5 `sql_stats`

| Parameter | Type | Optional | What it does |
| :--- | :--- | :--- | :--- |
| `connection` | string | yes | Connection name; default: the first configured one |

For each table it returns the name, the row count (approximate when the database only allows estimates) and the space used, plus the total size of the database.

```json
{ "name": "sql_stats", "arguments": { "connection": "cloudpilot" } }
```

### 6.6 `sql_query`

| Parameter | Type | Optional | What it does |
| :--- | :--- | :--- | :--- |
| `sql` | string | **no** | The read-only SQL statement |
| `connection` | string | yes | Connection name; default: the first configured one |
| `limit` | integer | yes | Maximum rows for this query (>= 1, never above `maxRows`) |
| `params` | array | yes | Bound values (`?` on SQLite/MySQL, `$1`/`$2` on PostgreSQL) |
| `format` | string | yes | `table` (default), `markdown`, `csv` or `json` |

Accepted statements: `SELECT`, `WITH`, `PRAGMA`, `SHOW`, `DESCRIBE` and `EXPLAIN`. The validation refuses multiple statements, a `CTE` that modifies data, `SELECT INTO`, `FOR UPDATE`/`FOR SHARE` and `PRAGMA` outside the allowed list. On MySQL and PostgreSQL every query runs in an independent read-only transaction with rollback.

The answer carries `columns`, `rows`, `rowCount`, `truncated`, `maxRows`, `durationMs` and `redactedColumns`. In the `markdown`, `csv` and `json` formats the text also comes in `formatted`.

```json
{
  "name": "sql_query",
  "arguments": {
    "connection": "cloudpilot",
    "sql": "SELECT id, status, total FROM orders WHERE status = $1 ORDER BY created_at DESC",
    "params": ["paid"],
    "limit": 200,
    "format": "markdown"
  }
}
```

### 6.7 `sql_exec`

| Parameter | Type | Optional | What it does |
| :--- | :--- | :--- | :--- |
| `sql` | string | **no** | The write or DDL statement (a multi-statement script is accepted) |
| `connection` | string | yes | Connection name; default: the first configured one |
| `params` | array | yes | Bound values of the parameterized statement |
| `confirm` | boolean | yes | `true` runs the write; without it, the plugin returns the approval card |

It accepts `INSERT`, `UPDATE`, `DELETE`, `CREATE`, `ALTER`, `DROP` and the like. It returns `changes` (affected rows), `connection` and `durationMs`.

First call, which **does not run**:

```json
{
  "name": "sql_exec",
  "arguments": {
    "connection": "cloudpilot",
    "sql": "UPDATE orders SET status = $1 WHERE id = $2",
    "params": ["paid", 42]
  }
}
```

After the user confirms, the same call with `confirm`:

```json
{
  "name": "sql_exec",
  "arguments": {
    "connection": "cloudpilot",
    "sql": "UPDATE orders SET status = $1 WHERE id = $2",
    "params": ["paid", 42],
    "confirm": true
  }
}
```

## 7. How to talk to the agent

- **Explore an unknown database**
  > Check the health of all my database connections and then show me which tables exist in the `cloudpilot` connection and how many rows each one has, approximately.
- **Natural language query (so column names are not guessed)**
  > First read the structure of the `users` and `subscriptions` tables to confirm the column names; then find out how many users signed up in the last 30 days, grouped by plan.
- **Export to CSV or JSON**
  > Use a read-only query to fetch the 50 most recent failure rows from the `failed_jobs` table and give it back to me in `csv` format.
- **Safe data fix, verified before and after**
  > First query the current value and status of order `ORD-2026-09` in the `orders` table so I can check it; if everything is fine, send the update statement for my approval and, after it runs, query it again to validate.

Recommended procedure for an unknown database:
`sql_health` → `sql_list` → `sql_schema` → `sql_query`.

## 8. Troubleshooting

| Symptom | Common cause | One-step fix |
| :--- | :--- | :--- |
| Only `default (sqlite @ :memory:)` shows up and no table | No external database was configured | Create `~/.mcode-suite/sql.json` with `connections`, restart MiniMax Code and run `sql_list` |
| `ECONNREFUSED` / `ETIMEDOUT` | Database not started, wrong `host`/`port`, firewall or closed tunnel | Check host and port; in CloudPilot, run `D:\Projetos\Login-Cloud-Services.ps1` |
| TLS/SSL negotiation failure (`self-signed`, `certificate`, `no encryption`) | The database requires TLS, the self-signed certificate did not pass, or the `ssl.ca` path does not exist | Configure `ssl` or `?sslmode=`; use `{ "rejectUnauthorized": false }` or an existing `ca`; `"disable"` only on a trusted local network |
| `Access denied` / `password authentication failed` | Wrong user or password | Check `user` and the `MCODESUITE_SQL_PASSWORD_<NAME>` variable |
| `Unknown database` / `database "…" does not exist` | Wrong `database` or the database was not created | Check the connection's `database` field |
| `SQLITE_CANTOPEN` | The SQLite path does not exist or the process has no permission | Check the path and the directory permissions |
| `no such table` / `relation "…" does not exist` | Case mismatch or incompatible schema | Run `sql_schema` without `table`/`tables` (combine with `schema`/`pattern`) to get the real names |
| `sql_exec` refused because of `readOnly` | `readOnly: true` globally or on the connection | Fix the configuration file and restart the server; it is configuration, not approval |
| The write reports "0 rows affected" | The `WHERE` matched nothing, or it is DDL / a script | Recheck the target rows with `sql_query` |
| `sql_exec` returns "CONFIRMACAO NECESSARIA" and nothing happens | The user confirmation did not reach the agent | Show the card to the user and, if they confirm, repeat the same call with `confirm: true` |

## 9. Security rules in practice

- No credential goes into the repository: the configuration lives in `~/.mcode-suite/sql.json` and the password in the environment variable.
- Use `readOnly: true` for replicas and a dedicated read-only database user, instead of the application credential.
- Turn on `redactColumns` when the result may contain secrets.
- Keep `maxRows` low by default: it is what stops a query from dragging the whole database into the conversation.
- Always write through `sql_exec`, with bound parameters (`params`) instead of concatenating values into the statement.
- Ask the user for confirmation **before** repeating the call with `confirm: true`.

## 10. Development

The package inherits the code and the tests from the suite. To work on the plugin:

```bash
# at the suite root
npm run typecheck          # tsc of the runtime and of the four packages
npm test                   # suite of the four plugins
npm run build              # packages the plugins
npm run install:plugins    # reinstalls into C:\Users\ECUNHA\.minimax\plugins
```

Inside `packages/sql`:

```bash
npm run build           # tsc of the package
npm test                # build + node --test
```

After any change to the code, **reinstall** (`npm run build` + `npm run install:plugins`) and start a new MiniMax Code session, so the MCP server boots with the new code.

## License

[MIT](../LICENSE)
