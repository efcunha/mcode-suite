**English** · [Português (Brasil)](README.md)

<p align="center">
  <img src="assets/cover.png" alt="Capa do plugin SQL" width="720">
</p>


# SQL

> **Inspect the schema before answering, with limited read-only queries and writes approved one at a time.**

Database plugin for **MiniMax Code**, with support for SQLite, MySQL and PostgreSQL. It exposes six MCP tools — `sql_list`, `sql_health`, `sql_schema`, `sql_stats`, `sql_query` and `sql_exec` — to list connections, inspect the schema, query data with a row limit, and run writes with explicit user approval.

**[Features](#features) · [Tools](#sql-tools) · [Installation](#installation-on-minimax-code) · [Configuration](#configuration) · [Start in 3 steps](#start-in-3-steps) · [Usage guide](docs/USAGE.en.md) · [Reference](docs/REFERENCE.en.md)**
<p align="center">
  <picture>
    <source media="(max-width: 700px) and (prefers-color-scheme: dark)" srcset="docs/assets/intro/workflow-en-mobile-dark.svg">
    <source media="(max-width: 700px)" srcset="docs/assets/intro/workflow-en-mobile-light.svg">
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/intro/workflow-en-dark.svg">
    <img alt="SQL plugin workflow" src="docs/assets/intro/workflow-en-light.svg" width="1200">
  </picture>
</p>



## Features

| Module | Main capabilities |
| :--- | :--- |
| **Multi-engine and cloud TLS** | SQLite, MySQL and PostgreSQL through individual fields or a `url` URI (with `?sslmode=` and every `ssl` mode); the password comes from the environment, via `MCODESUITE_SQL_PASSWORD_<NAME>` |
| **Batch schema discovery** | List tables by `schema`/`pattern`; inspect up to 20 tables in parallel to see columns, default values, indexes and foreign keys |
| **Engine-level read-only** | `sql_query` applies `PRAGMA query_only` on SQLite and `READ ONLY` transactions on MySQL/PostgreSQL, with a row limit and a server-side timeout |
| **Redaction and write lock** | Lock writes globally or per connection with `readOnly`, and mask sensitive columns with `redactColumns` (`[REDACTED]`) |
| **Writes under approval** | `sql_exec` shows the target, the bound parameters and the risk warnings (`⚠️`) before running, and only writes after the user confirms |

## SQL tools

| Tool | What it does | Confirmation |
| :--- | :--- | :--- |
| `sql_list` | Lists the configured connections, tests each one with `SELECT 1`, and shows the read-only and SSL tags | no |
| `sql_health` | Tests every connection in parallel and summarizes the security configuration in effect | no |
| `sql_schema` | Lists tables by `schema`/`pattern` and inspects columns, default values, indexes and foreign keys | no |
| `sql_stats` | Shows the number of tables and rows and the space used per table | no |
| `sql_query` | Read-only query with `limit`, `params` and `format` (`table` / `markdown` / `csv` / `json`) | no |
| `sql_exec` | Writes and DDL, with optional `params` or multi-statement scripts | **yes** |

## Installation on MiniMax Code

The plugin is a **local MiniMax Code plugin**: a stdio MCP server (`mcode-sql`) and the `sql` Skill. There is no registry publication — the package is produced by the suite build and copied into the Desktop plugin folder.

| | Path |
| :--- | :--- |
| Source code | `D:\Projetos\mcode-suite\packages\sql` |
| Installed package | `C:\Users\ECUNHA\.minimax\plugins\mcode-sql` |

### Install from the code

At the suite root (`D:\Projetos\mcode-suite`):

```bash
npm install               # root dependencies (first time only)
npm run build             # packages plugins/<package>/ (manifest + server.mjs)
npm run install:plugins   # copies to C:\Users\ECUNHA\.minimax\plugins
```

`npm run install:plugins` runs `scripts/install-plugins.ps1`: it rebuilds `C:\Users\ECUNHA\.minimax\plugins\mcode-sql` from `plugins/mcode-sql`, which is the output of `npm run build`. The build uses esbuild and produces a self-contained `server.mjs`, with no external `node_modules`.

**To reinstall after changing the code:** at the suite root, run `npm run build` and then `npm run install:plugins`, in that order.

After installing, **start a new MiniMax Code session**: the MCP servers enter the tool catalog of the next session.

### Verifying the installation

```bash
node scripts/smoke-mcp.mjs sql         # packages, boots the server and runs initialize + tools/list
node scripts/verify-install.mjs sql     # boots the installed package the way the Desktop does
node scripts/validate-plugin.mjs sql    # checks the MiniMax Plugin V1 format
```

## Configuration

The configuration is a **user JSON file, outside the repository**, read by the MCP server:

| Source | Path |
| :--- | :--- |
| Default | `~/.mcode-suite/sql.json` |
| Explicit path | `MCODESUITE_SQL_CONFIG=<path to the JSON file>` |
| Explicit folder | `MCODESUITE_HOME=<folder>` (the file is still `<folder>/sql.json`) |

The file is read when the MCP server boots: **changing the configuration requires restarting MiniMax Code**.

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
      "host": "db.internal",
      "port": 5432,
      "user": "readonly",
      "database": "app",
      "readOnly": true,
      "ssl": "require"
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

| Field | Type | Default | What it does |
| :--- | :--- | :--- | :--- |
| `connections` | array | one in-memory SQLite connection (`default`) | The plugin connections; each one has `name` and `engine` |
| `maxRows` | integer > 0 | `1000` (cap of `10000`) | Row limit for every read-only query |
| `queryTimeoutMs` | number > 0 | `60000` | Timeout for each query (5 s to 600 s) |
| `execTimeoutMs` | number > 0 | `120000` | Timeout for each write (5 s to 600 s) |
| `readOnly` | boolean | `false` | `true` disables `sql_exec` across the plugin |
| `writeApproval` | boolean | `true` | `true` requires user approval before every write |
| `redactColumns` | boolean or array | `false` | `true` masks sensitive columns with `[REDACTED]`; an array defines the patterns |

Each connection accepts: `name` (required), `engine` (`sqlite` | `mysql` | `postgres`), `url`, `host`, `port`, `user`, `password`, `database`, `file`, `readOnly` and `ssl`. The full list, with the default of every field, is in the [usage guide](docs/USAGE.en.md) and in the [reference](docs/REFERENCE.en.md).

### Password

The password **does not go into the repository**. Every connection has its own environment variable:

```powershell
$env:MCODESUITE_SQL_PASSWORD_PROD = '<password>'
```

The name is the connection name in uppercase, with everything that is not a letter or a digit turned into `_`: the `prod` connection uses `MCODESUITE_SQL_PASSWORD_PROD`; the `cloudpilot` connection uses `MCODESUITE_SQL_PASSWORD_CLOUDPILOT`.

Precedence: `password` field > password inside the `url` > environment variable.

### CloudPilot environment example

In the CloudPilot environment PostgreSQL runs on the VPS, inside a container, and is reached through an SSH tunnel on `127.0.0.1:15432` opened by `D:\Projetos\Login-Cloud-Services.ps1`. The connection looks like this:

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

If the tunnel is not up, the connection fails with `ECONNREFUSED`: run `D:\Projetos\Login-Cloud-Services.ps1` before using the tools. The password comes from `MCODESUITE_SQL_PASSWORD_CLOUDPILOT`.

## Start in 3 steps

1. **Configure the connection**: create `~/.mcode-suite/sql.json` with the connections and put the password in the environment. Without a configuration file, the server boots with a temporary in-memory SQLite connection (`default`, `:memory:`) — with no real data.
2. **Explore the schema first**: run `sql_health`, then `sql_list`, then `sql_schema` to see tables, columns, indexes and foreign keys.
3. **Query safely and approve the writes**: reads have a row limit and a timeout; every write goes through an approval card before it runs.

### Ready-to-copy prompts

- **Schema overview**: `Check the health of my database connections, list the tables of the cloudpilot connection with an approximate row count, and summarize how they relate.`
- **Query in CSV**: `Inspect the columns of the orders table, then run a read-only query for the paid orders of the last 7 days, at most 200 rows, and give it back to me in csv.`
- **Fix with verification**: `Query order id 42 first so I can check the row; then propose the update that marks it as paid, wait for my confirmation, and query it again at the end.`

## Common problems checklist

| Symptom | Likely cause | Solution |
| :--- | :--- | :--- |
| Only `default (:memory:)` shows up | No external database was configured | Create `~/.mcode-suite/sql.json` with `connections` and restart MiniMax Code |
| `ECONNREFUSED` / `ETIMEDOUT` | Database down, wrong host/port, firewall or a closed SSH tunnel | Check host and port; in CloudPilot, run `D:\Projetos\Login-Cloud-Services.ps1` to bring the tunnel up |
| `Access denied` / authentication failure | Wrong credentials | Check `user` and the `MCODESUITE_SQL_PASSWORD_<NAME>` variable |
| TLS/SSL certificate error | The database requires TLS or the self-signed certificate was rejected | Configure `ssl` / `?sslmode=`; for a self-signed certificate use `{ "rejectUnauthorized": false }` or provide `ca` |
| `Unknown database` | Wrong `database` name or the database was not created yet | Check the connection's `database` field |
| `no such table` / `relation "…" does not exist` | Case mismatch or incompatible schema | Run `sql_schema` without `table` to see the real names |
| `sql_exec` refused because of `readOnly` | `readOnly: true` globally or on the connection | That is configuration, not approval: fix the file and restart the server |
| `sql_exec` returns "CONFIRMACAO NECESSARIA" | The write requires user approval | Show the card to the user and, if they confirm, repeat the same call with `confirm: true` |
| "0 rows affected" | The `WHERE` matched nothing, or it is DDL | Check with `sql_query` |

## How approval works over MCP

- `sql_query` is read-only and **does not** ask for confirmation.
- `sql_exec` (writes and DDL) goes through the gate: the **first call runs nothing** and returns the approval card with the target connection, the bound parameters and the risk warnings (`DROP`, `TRUNCATE`, `DELETE`/`UPDATE` without `WHERE`).
- Only after the user confirms does the agent repeat the **same** call with `confirm: true`; then the write runs.
- `readOnly: true` (global or per connection) refuses `sql_exec` right away — approval changes nothing.

## Documentation

- [Usage guide](docs/USAGE.en.md) · [Full reference](docs/REFERENCE.en.md)
- [Plugin skill](plugin/skills/sql/SKILL.md) · [Release notes](CHANGELOG.md)
- Suite: overview at `D:\Projetos\mcode-suite\README.md`

## License

[MIT](LICENSE)
