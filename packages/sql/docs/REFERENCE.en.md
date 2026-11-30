> Full usage reference. The landing page focuses on outcomes, installation and workflows; detailed parameters, limits, update rules and historical validation links remain here.

# dsh-sql

[Português (Brasil)](./REFERENCE.pt-BR.md) · [Overview](../README.en.md)

![dsh-sql CloudPilot plugin cover](https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/sql/assets/cover-cloudpilot.png)

Connect SQLite, MySQL or PostgreSQL to manage connections in a visual live Settings panel, query data, and batch-inspect schemas and statistics from DSH. Includes engine-level read-only protection, sensitive column redaction (`redactColumns`), result and timeout limits, configurable approval-gated writes, and separate connection and permission checks.

[![npm](https://img.shields.io/npm/v/dsh-sql)](https://www.npmjs.com/package/dsh-sql) [![downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-sql-downloads.svg)](https://www.npmjs.com/package/dsh-sql) [![total downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-sql-total-downloads.svg)](https://www.npmjs.com/package/dsh-sql)

[Download statistics](https://github.com/STARDUSTLC666/dsh-suite/blob/npm-downloads/README.md)

Feedback and contributions are welcome: report [issues](https://github.com/efcunha/dsh-suite/issues) or submit [pull requests](https://github.com/efcunha/dsh-suite/pulls).

## What it does

- Native visual live Settings panel (**Settings → Banco de dados** / **Settings → Built-in Plugins → Banco de dados** / **Plugins → Banco de dados (`dsh-sql`)**) with multi-connection editing, `url` URIs, 6 cloud TLS/`ssl` modes, one-click connectivity tests, and masked passwords. The panel is pinned to Brazilian Portuguese in this build, regardless of the DSH interface language.
- Batch schema discovery (up to 20 tables concurrently for columns, defaults, PostgreSQL `enumValues`, comments, indexes, and foreign keys) and database size/row summaries.
- Engine-level read-only queries with row and timeout limits (SQLite `PRAGMA query_only`, isolated MySQL / PostgreSQL `READ ONLY` transactions), live `redactColumns` masking (`[REDACTED]`), and GFM Markdown / CSV / JSON output.
- Global or per-connection `readOnly` locks, approval-gated writes with risk warnings, and connection health checks.

## Installing on DSH

This plugin ships as an npm package and can be installed in the DSH **desktop** profile (local app) or the
**web** profile (DSH web).

**Desktop profile:**

```bash
dsh plugin --profile desktop add dsh-sql
```

**Web profile:**

```bash
dsh plugin --profile web add dsh-sql
```

From the UI, the equivalent is **Plugins → Add plugin** with the package name. **Restart the DSH** after
installing: the profile composition is rebuilt on boot.

Host requirement: DSH `>=0.2.2-rc.3`.

### npm version vs this repository

The command above installs the **latest version published on npm**, which may be **older** than the code in
this repository — check `npm view dsh-sql version` and compare it with the `version` in this package's
`package.json`. To run exactly the code here, install the local folder with `link:`, which creates a
symbolic link to the folder and loads the code from there, with no rebuild and nothing published:

```bash
dsh plugin --profile desktop add link:/absolute/path/dsh-suite/packages/sql
dsh plugin --profile web    add link:/absolute/path/dsh-suite/packages/sql
```

The suite's complete guide (package matrix, local install, removal, update and verification) is in
[`docs/INSTALL.md`](https://github.com/efcunha/dsh-suite/blob/main/docs/INSTALL.md).

## Start using it

1. Open **DSH → Settings → Banco de dados** (or **Settings → Built-in Plugins → Banco de dados** / **Plugins → Banco de dados (`dsh-sql`)**) to add SQLite, MySQL, or PostgreSQL connections via fields or `url` / `ssl`, click **Test / Test draft**, and save (applies live); toggle global or per-connection `readOnly` and `redactColumns` as needed.
2. Inspect the schema first, then query a small set of rows in read-only mode.
3. Specify filters and result limits; check columns, redaction status, row counts and truncation.
4. Enable write access only when needed, review the SQL, bound parameters, and connection before confirming, and query again to verify.

## Requirements and configuration

SQLite requires an accessible database file. MySQL and PostgreSQL require a reachable service and credentials (passwords can be stored masked in the visual Settings panel or supplied via `DSH_SQL_PASSWORD_<CONNECTION_UPPER>`).

Detailed configuration (including `url`, `ssl`, per-connection `readOnly`, and `redactColumns`), tool arguments and troubleshooting are in the [usage guide](USAGE.en.md). For standalone development, follow the Node requirement in [package.json](../package.json).

## Documentation

- [Usage and troubleshooting](USAGE.en.md)
- [Changelog](../CHANGELOG.md)
- [Validation scope and history](VALIDATION.en.md)
- [Report a problem or suggest a feature](https://github.com/efcunha/dsh-suite/issues)

## Plugin updates

Requires DSH 0.2.2-rc.3 or newer. Update controls sit at the bottom of the visual Settings panel as well as native plugin details. Checks, release notes and preferences expand in place, with no separate update page or settings menu. Automatic checks are on by default; **automatic installation is off by default**. Only explicit opt-in permits compatible stable updates (compatible minor and patch releases by default, or patch-only) while idle with no unsaved changes. Preferences are independent, with per-plugin disable, deferral and ignore controls. No forced DSH restart or upgrade, and local-source installations stay unchanged. Suite components explain and operate on the whole Suite in the same footer.

Older releases need one manual update in native plugin management to acquire these controls. Publishing to npm does not replace an existing user installation.

## License

[MIT](../LICENSE)
