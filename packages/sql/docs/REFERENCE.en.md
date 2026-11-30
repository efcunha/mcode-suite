> Full reference for the MiniMax Code SQL plugin: tool parameters, configuration fields, limits, security mechanics and the error catalog.

# SQL — reference
**English** · [Português (Brasil)](docs/REFERENCE.pt-BR.md)


[English](./REFERENCE.en.md) · [Português (Brasil)](./REFERENCE.pt-BR.md) · [Overview](../README.en.md) · [Usage guide](USAGE.en.md)

## 1. Plugin identification

| Item | Value |
| :--- | :--- |
| Package name | `mcode-sql` |
| Display name | SQL |
| Manifest | `.minimax-plugin/plugin.json` |
| MCP server | `servers.mcp.json` → `mcode-sql`, type `stdio`, command `node ./server.mjs` |
| Skill | `skills/sql/SKILL.md` |
| Source code | `D:\Projetos\mcode-suite\packages\sql` |
| Installed at | `C:\Users\ECUNHA\.minimax\plugins\mcode-sql` |

The MCP server exposes six tools. Only `sql_exec` gets the extra `confirm` parameter, because it is the only one behind the approval gate.

## 2. Environment variables

| Variable | Effect |
| :--- | :--- |
| `MCODESUITE_SQL_CONFIG` | Path of the JSON configuration file; it takes precedence over the default path |
| `MCODESUITE_HOME` | Configuration folder; the file is still `<MCODESUITE_HOME>/sql.json` (default: `~/.mcode-suite`) |
| `MCODESUITE_SQL_PASSWORD_<NAME>` | Password of the <NAME> connection in uppercase, with everything that is not a letter or a digit turned into `_` |

## 3. Configuration fields

### 3.1 Global

| Field | Type | Default | Valid | Effect |
| :--- | :--- | :--- | :--- | :--- |
| `connections` | array of objects | one in-memory SQLite connection (`default`, `:memory:`) | each item needs `name` and `engine` | Defines the plugin connections |
| `maxRows` | integer | `1000` | > 0; capped at 10000 | Row limit for every read-only query |
| `queryTimeoutMs` | number | `60000` | > 0; clamped to 5000–600000 | Timeout of each `sql_query` |
| `execTimeoutMs` | number | `120000` | > 0; clamped to 5000–600000 | Timeout of each `sql_exec` |
| `readOnly` | boolean | `false` | true/false | `true` disables `sql_exec` on every connection |
| `writeApproval` | boolean | `true` | true/false | `false` turns the write approval off |
| `redactColumns` | boolean or string array | `false` | true/false or a non-empty array | Sensitive column redaction |

### 3.2 Connection

| Field | Type | Default | Valid | Effect |
| :--- | :--- | :--- | :--- | :--- |
| `name` | string | — | non-empty, unique case-insensitively | Identifies the connection on the tools |
| `engine` | string | — | `sqlite`, `mysql`, `postgres` | Database engine |
| `url` | string | — | `postgres://`, `postgresql://`, `mysql://`, `sqlite:`, `file:` | Connection URI; accepts `?sslmode=` and `?ssl=` |
| `host` | string | `localhost` | — | Server (MySQL/PostgreSQL) |
| `port` | number | `5432` / `3306` | integer from 1 to 65535 | Port (MySQL/PostgreSQL) |
| `user` | string | `` | — | User (MySQL/PostgreSQL) |
| `password` | string | `` | — | Password; prefer the environment variable |
| `database` | string | — | non-empty, required on MySQL/PostgreSQL | Database |
| `file` | string | `:memory:` | existing path or `:memory:` | SQLite file |
| `readOnly` | boolean | `false` | true/false | Blocks `sql_exec` on that connection only |
| `ssl` | boolean, string or object | — | `true`/`false`, `disable`, `allow`, `prefer`, `require`, `verify-ca`, `verify-full`, `{ rejectUnauthorized, ca }` | TLS (MySQL/PostgreSQL) |

When the same field appears in two places, the precedence is: explicit field > `url`. The password is the exception: `password` > password in the `url` > environment variable.

### 3.3 Examples

CloudPilot environment:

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

Generic example:

```json
{
  "connections": [
    { "name": "local", "engine": "sqlite", "file": "C:/data/app.db" },
    {
      "name": "prod",
      "engine": "postgres",
      "host": "db.internal",
      "port": 5432,
      "user": "readonly",
      "database": "app",
      "readOnly": true,
      "ssl": "require"
    },
    { "name": "legacy", "engine": "mysql", "url": "mysql://root@127.0.0.1:3306/legacy" }
  ],
  "maxRows": 1000,
  "queryTimeoutMs": 60000,
  "execTimeoutMs": 120000,
  "readOnly": false,
  "writeApproval": true,
  "redactColumns": false
}
```

## 4. Tools

### 4.1 Summary

| Tool | Confirmation | Timeout | Main input |
| :--- | :--- | :--- | :--- |
| `sql_list` | no | 30 s | — |
| `sql_health` | no | 30 s | — |
| `sql_schema` | no | 30 s | `table` / `tables` / `schema` / `pattern` |
| `sql_stats` | no | 30 s | `connection` |
| `sql_query` | no | `queryTimeoutMs` | `sql` |
| `sql_exec` | **yes** (`confirm`) | `execTimeoutMs` | `sql` |

### 4.2 `sql_list`

Lists the configured connections and tests connectivity in parallel with `SELECT 1`. For each connection it returns: name, engine, target (`file` or `host:port/database`), `readOnly`, `ssl` and the test result (`ok` or `error`). Without configuration it also returns `implicitMemoryDefault: true`.

No parameters.

```json
{ "name": "sql_list", "arguments": {} }
```

### 4.3 `sql_health`

Self test: it tests every connection in parallel and summarizes the policy in effect — `readOnly`, `writeApproval` (with `writeApprovalDetail`), `maxRows`, `queryTimeoutMs`, `execTimeoutMs`, `redactColumns` and `redactPatternCount`. Errors carry a next-step hint.

No parameters.

```json
{ "name": "sql_health", "arguments": {} }
```

### 4.4 `sql_schema`

| Parameter | Type | Optional | Description |
| :--- | :--- | :--- | :--- |
| `table` | string | yes | One table; accepts `schema.table`; without it, lists the tables |
| `tables` | string array | yes | Up to 20 tables in parallel; `table` has priority |
| `connection` | string | yes | Connection name; default: the first configured one |
| `schema` | string | yes | Filters the list by schema (PostgreSQL) |
| `pattern` | string | yes | Name filter: a case-insensitive substring or the `*` wildcard |

With `table`: columns (name, type, nullable, primary key, default value, PostgreSQL `enum` values and comment), indexes and foreign keys.

```json
{ "name": "sql_schema", "arguments": { "connection": "cloudpilot", "table": "public.orders" } }
```

```json
{
  "name": "sql_schema",
  "arguments": { "connection": "cloudpilot", "tables": ["orders", "users", "subscriptions"] }
}
```

### 4.5 `sql_stats`

| Parameter | Type | Optional | Description |
| :--- | :--- | :--- | :--- |
| `connection` | string | yes | Connection name; default: the first configured one |

For each table it returns the name, the row count (flagged as approximate when the database only allows estimates) and the space used, plus the total size of the database.

```json
{ "name": "sql_stats", "arguments": { "connection": "cloudpilot" } }
```

### 4.6 `sql_query`

| Parameter | Type | Optional | Description |
| :--- | :--- | :--- | :--- |
| `sql` | string | **no** | The single read-only SQL statement |
| `connection` | string | yes | Connection name; default: the first configured one |
| `limit` | integer | yes | Maximum rows for this query (>= 1; never above `maxRows`) |
| `params` | array | yes | Bound values: `?` on SQLite/MySQL, `$1`/`$2` on PostgreSQL |
| `format` | string | yes | `table` (default), `markdown`, `csv` or `json` |

Accepted statements: `SELECT`, `WITH`, `PRAGMA`, `SHOW`, `DESCRIBE`, `EXPLAIN`.

Response: `columns`, `rows`, `rowCount`, `truncated`, `maxRows`, `durationMs`, `redactedColumns`, `format` and, in the non-tabular formats, `formatted`.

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

### 4.7 `sql_exec`

| Parameter | Type | Optional | Description |
| :--- | :--- | :--- | :--- |
| `sql` | string | **no** | The write or DDL statement; a multi-statement script is accepted |
| `connection` | string | yes | Connection name; default: the first configured one |
| `params` | array | yes | Bound values of the parameterized statement |
| `confirm` | boolean | yes | `true` runs it; without it, the plugin returns the approval card |

It accepts `INSERT`, `UPDATE`, `DELETE`, `CREATE`, `ALTER`, `DROP` and the like. Response: `changes` (affected rows), `connection`, `readOnly` and `durationMs`.

First call — **does not run**, it returns the approval card:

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

## 5. Limits and defaults

| Item | Value |
| :--- | :--- |
| Default row limit | 1000 |
| Maximum row limit | 10000 |
| `limit` per query | >= 1 and never above `maxRows` |
| Default query timeout | 60 s (5000–600000 ms) |
| Default write timeout | 120 s (5000–600000 ms) |
| Default PostgreSQL / MySQL port | 5432 / 3306 |
| Default host | `localhost` |
| Default SQLite database | `:memory:` |
| Output formats | `table`, `markdown`, `csv`, `json` |
| Redacted cell marker | `[REDACTED]` (`NULL` is preserved) |
| Risk markers on the card | `DROP`, `TRUNCATE`, `DELETE`/`UPDATE` without `WHERE` |

## 6. Security and execution mechanics

- **Per-engine lexical validation**: `sql_query` refuses multiple statements, a `CTE` that modifies data, `SELECT INTO`, `FOR UPDATE`/`FOR SHARE` and `PRAGMA` outside the allowed list.
- **Engine-level read-only**: SQLite applies `PRAGMA query_only = ON` on every query; MySQL and PostgreSQL run each read in an independent `READ ONLY` transaction, with rollback afterwards. On PostgreSQL, limited queries without parameters use `NO SCROLL CURSOR` and safely return the connection to the pool.
- **Timeout and cancellation**: `queryTimeoutMs`/`execTimeoutMs` is honored and pushed to the server (on PostgreSQL, `statement_timeout`; on MySQL, the driver timeout). On abort, the plugin still tries to cancel the query on the server (`KILL QUERY` / `pg_cancel_backend`) and discards the dedicated connection.
- **Isolated SQLite**: the query runs in a separate process, so a long query does not block the agent; on timeout or cancellation the database process is terminated.
- **Redaction**: `redactColumns: true` enables 12 built-in rules (case-insensitive substring). An array defines your own patterns: a substring or a regular expression `/pattern/` or `/pattern/flags`, with the `i` and `u` flags. Non-null cells that match become `[REDACTED]` before rendering, in every format.
- **Write approval**: `sql_exec` goes through the gate; the card shows the target connection, the bound parameters (`$1=...` on PostgreSQL, `[1]=...` on SQLite/MySQL), the statements separated by type and the risk warnings. The `confirm` parameter exists on `sql_exec` only.
- **Write lock**: a global or per-connection `readOnly: true` refuses `sql_exec` right away, without going through the gate.
- **Secrets out of the code**: the configuration lives in the user file and the password in the environment variable; the approval card and the connection listing never show the password.

## 7. Error catalog

| Error | Cause | Action |
| :--- | :--- | :--- |
| `There is no database connection named ...` | Unknown connection name | Run `sql_list` and use the right name |
| `The current global configuration has readOnly=true and sql_exec is disabled.` | Global `readOnly: true` | Fix the file and restart the server |
| `Connection ... has a per-connection write lock (readOnly=true) ...` | `readOnly: true` on the connection | Fix that connection and restart the server |
| `Authentication failed: check user and password ...` | Invalid credentials | Check `user` and `MCODESUITE_SQL_PASSWORD_<NAME>` |
| `ECONNREFUSED` / `ETIMEDOUT` | Database down, wrong port or closed SSH tunnel | Check host/port; in CloudPilot, run the tunnel script |
| `Unknown database` / `database "…" does not exist` | Wrong `database` | Check the `database` field |
| `SQLITE_CANTOPEN` | Missing SQLite file or no permission | Check path and permissions |
| `no such table` / `relation "…" does not exist` | Incompatible name or schema | Run `sql_schema` without `table` to see the real names |
| `The params parameter must be an array ...` | `params` in the wrong shape | Send an array in the order of the placeholders |
| `maxRows must be an integer greater than 0.` | Invalid `maxRows` | Use a positive integer |
| `Invalid ssl configuration for connection ...` | `ssl` outside the accepted modes | Use one of the listed modes or `{ rejectUnauthorized, ca }` |

## 8. Recommended sequence

`sql_health` → `sql_list` → `sql_schema` → `sql_query` → (`sql_exec` with confirmation, when needed).

## 9. Related documentation

- [Overview](../README.en.md) · [Usage guide](USAGE.en.md) · [Plugin skill](../plugin/skills/sql/SKILL.md) · [Release notes](../CHANGELOG.md)
- Suite: `D:\Projetos\mcode-suite\README.md`

## License

[MIT](../LICENSE)
