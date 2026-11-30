# dsh-sql Validation Record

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

### Bundle install and validation verification

The validation rounds recorded below ran with the plugin installed from this suite. To reproduce them,
install the local folder with `link:` in the profile where the validation runs (desktop or web) and run the
test suite:

```bash
pnpm install
pnpm test
```

The optional PostgreSQL regression still requires `DSH_SQL_TEST_POSTGRES` (see the 0.5.4 round below).

## 2026-10-28: 0.5.5

[Fixes and acceptance boundaries for this round](validation-0.5.5.en.md).

This page collects the validation history of the original README, preserving the versions, dates and scopes of that time. Automated tests, startup checks, browser operations and real-service acceptance are recorded separately and do not substitute for one another. The more detailed per-version acceptance files remain in the repository.

## 0.5.4 (2026-10-28)

- Windows / Node 24.16.0: 71 checks passed, including an optional integration regression against a real PostgreSQL 17.10. Test database, tables, functions and account are isolated fixtures.
- Reproduced in 0.5.3: after a query changed `default_transaction_read_only`, a following SELECT could write through a function. 0.5.4 rejects that write on the same real database, and the query always stays in a read-only transaction.
- Real PostgreSQL coverage: both states of the readOnly switch, bounded and unbounded queries, changing current-transaction settings, multi-command rejection, write-function rejection, recovery after an error, row truncation, cancellation and legitimate write via exec. On MySQL only the stream events and the connection lifecycle were validated with real mysql2 fixtures, without connecting to a real MySQL service.
- Official DSH 0.2.1-rc.3, native web version: the tool entry rejected the multi-statement and PRAGMA writes of the original Issue #3; the browser approval card showed the DROP that came after the 200-character limit and, on refusal, the real SQLite data remained intact. The browser used was Chrome in the background; the native Electron window was not validated.
- To run the optional PostgreSQL regression: write the connection object JSON into the `DSH_SQL_TEST_POSTGRES` environment variable on a dedicated test environment and run `pnpm test`; when it is not set, the integration item is explicitly skipped, without starting or downloading any database.

## Original English record

Validation host: Harness `0.2.0-rc.1` built from official sources (commit `407e65c8`) with Node `24.16.0` on 2026-09-28. All 53 plugin tests pass in an isolated environment; all 18 plugins mount together in one host registering 6 tools, with tool schemas and health-check contracts passing. No live ports or external services were exercised in this round.
