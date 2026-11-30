---
name: sql-en
description: Use to work with SQLite, MySQL and PostgreSQL databases - list connections and tables, inspect the schema, run read-only SQL queries and execute writes with the user's confirmation. Load this English version of the SQL plugin skill when the request involves querying records, tables, columns, indexes or the volume of a database in MiniMax Code.
---

# Databases (SQL)

Engineering tools for MySQL, PostgreSQL and SQLite. Day-to-day queries are read-only;
writes require explicit user confirmation.

## 1. Configure the connections (once)

The configuration is a JSON file **outside the repository**, read by the MCP server:

- `~/.mcode-suite/sql.json` (default), or
- `MCODESUITE_SQL_CONFIG=<path to the JSON file>` in the server environment.

Format (every key is optional):

```json
{
  "connections": [
    { "name": "local", "engine": "sqlite", "file": "C:/data/app.db" },
    { "name": "prod", "engine": "postgres", "host": "db.internal", "port": 5432,
      "user": "readonly", "database": "app", "readOnly": true, "ssl": "require" },
    { "name": "legacy", "engine": "mysql", "url": "mysql://root@127.0.0.1:3306/legacy" }
  ],
  "maxRows": 1000,
  "readOnly": false,
  "writeApproval": true,
  "queryTimeoutMs": 60000,
  "execTimeoutMs": 120000,
  "redactColumns": false
}
```

- `engine`: `sqlite` | `mysql` | `postgres`. On MySQL/PostgreSQL, `database` is mandatory.
- `url` is also accepted (`postgres://`, `mysql://`, `sqlite:`, `file:`, with `?sslmode=`/`?ssl=`); explicit fields take priority over the url.
- **Password**: use the environment variable `MCODESUITE_SQL_PASSWORD_<CONNECTION_NAME_IN_UPPERCASE>`
  (e.g. `MCODESUITE_SQL_PASSWORD_PROD`). Precedence: `password` field > password inside the `url` > environment variable.
  Never leave a password in a repository file.
- `ssl`: `disable` | `allow` | `prefer` | `require` | `verify-ca` | `verify-full`, or
  `{ "rejectUnauthorized": false, "ca": "<path or PEM>" }`.

The plugin talks TCP directly to the database. If PostgreSQL/MySQL only answers through the
server (firewall or container with no published port), open an SSH tunnel and point the
connection at `127.0.0.1:<local port>`.

In the CloudPilot environment, the PostgreSQL tunnel already exists: it is opened by
`D:\Projetos\Login-Cloud-Services.ps1` and listens on `127.0.0.1:15432`, forwarding to the
`postgres` container on the VPS. The `cloudpilot` connection in the configuration uses that port.

## 2. Pick the right tool

| Tool | Use it for |
| :--- | :--- |
| `sql_list` | See the configured connections and test connectivity (`SELECT 1`) in parallel. It is the first step when you do not know the connection name. |
| `sql_schema` | Without `table`/`tables`: lists the tables (`schema` and `pattern` filters). With `table`: columns, types, primary key, default value, indexes and foreign keys. With `tables`: up to 20 tables in parallel. |
| `sql_stats` | Database volume: number of tables, rows and space used per table. |
| `sql_query` | **Read-only** query (`SELECT` / `WITH` / `PRAGMA` / `SHOW` / `DESCRIBE` / `EXPLAIN`). Accepts `connection`, `limit`, `params` (`?` on SQLite/MySQL, `$1`/`$2` on PostgreSQL) and `format` (`table` | `markdown` | `csv` | `json`). |
| `sql_exec` | Writes and DDL (`INSERT` / `UPDATE` / `DELETE` / `CREATE` / `ALTER` / `DROP`). Accepts `connection` and `params`. **Requires confirmation.** |
| `sql_health` | Self-test: exercises every connection and summarizes the protections (read-only, write approval, redaction, row limit). Run it first when something fails. |

Recommended procedure for an unknown database:
`sql_health` -> `sql_list` -> `sql_schema` -> `sql_query`.

## 3. Row limit

- `maxRows` limits every read-only query (default **1000**, maximum **10000**).
- `limit` narrows a query further and can never go above `maxRows`.
- The result carries `rowCount` and `truncated` (`true` when the limit was reached).
  If `truncated` comes back `true`, refine the filter or ask for a larger `limit` before concluding.

## 4. Read-only mode

- A global `readOnly: true`, or one set per connection, **denies** `sql_exec` on the spot (the operation does
  not run and the confirmation changes nothing).
- Reading through `sql_query` stays allowed; `sql_health` reports the configuration.
- Use `readOnly: true` per connection for replicas, and a dedicated read-only user
  (`GRANT pg_read_all_data`) instead of the application credential.

## 5. Writes: always with confirmation

`sql_exec` goes through the approval gate. In MCP, the **first call does not run anything**:
it answers `CONFIRMACAO NECESSARIA` and returns the confirmation card (target connection, bound
parameters, separated statements and risk warnings such as `DROP`, `TRUNCATE` and
`DELETE`/`UPDATE` without `WHERE`).

Procedure:

1. Call `sql_exec` normally.
2. Show the returned text to the user and **ask for confirmation**.
3. Only after the user's confirmation, repeat the **same** call with `confirm: true`.
4. Verify the result with a `sql_query` when the change needs verification.

If the answer is a `readOnly` refusal, stop: that is configuration, not confirmation.
If `sql_exec` is refused because the connection does not exist, call `sql_list` and use the right name.

## 6. When the configuration is missing

Without a configuration file the server **still boots**, with a temporary in-memory SQLite
connection named `default` (`:memory:`) - it holds no real data.

- `sql_list` and `sql_health` warn that you are on the in-memory database.
- Do not draw business conclusions from a result that comes from that connection.
- To use a real database, ask the user to create `~/.mcode-suite/sql.json`
  (or `MCODESUITE_SQL_CONFIG`) with the connections and restart the MCP server.
