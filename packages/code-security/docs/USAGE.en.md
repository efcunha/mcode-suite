# Code security guide
**English** · [Português (Brasil)](docs/USAGE.md)


[Overview](../README.en.md) · [Full reference](REFERENCE.en.md) · [Changelog](../CHANGELOG.md)

## Installing on MiniMax Code

The plugin is a local MiniMax Code package: the Desktop reads the user's plugin folder and
starts the `mcode-code-security` MCP server (stdio). The tools enter the tool catalog of the
next session.

The source code lives in `D:\Projetos\mcode-suite\packages\code-security`. From the
`mcode-suite` root:

```bash
npm run build            # packages the plugins into plugins/<package>/
npm run install:plugins  # copies them to C:\Users\ECUNHA\.minimax\plugins
```

The install target is `C:\Users\ECUNHA\.minimax\plugins\mcode-code-security` — the name
comes from the plugin manifest's `name`. `npm run install:plugins` replaces the folder
contents with the freshly packaged build, so run `npm run build` before reinstalling.

## Plugin configuration

The configuration is a user JSON file, outside the installed package and outside the
repository. The resolution order is:

1. `MCODESUITE_CODE_SECURITY_CONFIG` — path to a JSON file;
2. `MCODESUITE_HOME/code-security.json`;
3. `~/.mcode-suite/code-security.json` (default).

An invalid configuration file does not bring the server down: the error goes to `stderr` and
the plugin starts without configuration — in that state the scanning tools refuse to run and
`secure_health` reports `configurationError`.

### Accepted fields

| Field | Type | Default | What it does |
| :-- | :-- | :-- | :-- |
| `engines` | `string[]` | `["builtin"]` | Engines in use: `builtin`, `betterleaks`, `semgrep`. At least one is required. |
| `enginePaths` | object | `{}` | Executable path per engine: keys `betterleaks`, `semgrep` and `osv`. |
| `engineTimeoutMs` | number | `60000` | Timeout for external engines, in ms (1000 to 180000). |
| `osvDatabaseDir` | string | — | Directory of the local OSV cache (offline mode). Without the field, `OSV_SCALIBR_LOCAL_DB_CACHE_DIRECTORY`, `OSV_SCANNER_LOCAL_DB_CACHE_DIRECTORY` or the system cache folder are used. |
| `maxFiles` | number | `5000` | File cap of the full scan (clamped to 10–100000). |
| `maxFileBytes` | number | `2097152` | Per-file size cap in bytes (clamped to 65536–20971520, i.e. 64 KiB to 20 MiB). |
| `failOn` | string | `medium` | Severity gate threshold: `critical`, `high`, `medium` or `low`. |
| `stateDir` | string | `~/.mcode-suite/code-security-state/<workspace>` | State directory (baseline, coverage, history). A relative path resolves from the session workspace. |
| `stateDirRelative` | — | — | Not editable: the derived value that marks `stateDir` as relative, stored next to the project. |

Full example:

```json
{
  "engines": ["builtin", "semgrep"],
  "enginePaths": {
    "betterleaks": "C:\\tools\\betterleaks.exe",
    "semgrep": "C:\\tools\\semgrep.exe",
    "osv": "C:\\tools\\osv-scanner.exe"
  },
  "engineTimeoutMs": 60000,
  "osvDatabaseDir": "C:\\cache\\osv",
  "maxFiles": 5000,
  "maxFileBytes": 2097152,
  "failOn": "medium",
  "stateDir": ".code-security"
}
```

### Remote scanning (optional)

When the production code only exists inside containers on a remote server, the scan can run
over SSH without pulling the code to the local machine. The remote block accepts:

| Field | What it does |
| :-- | :-- |
| `remoteHost` | Remote host, in the `user@host` form. Required to enable remote mode. |
| `remoteUser` | Remote user, used when `remoteHost` has no `@`. |
| `remoteKeyPath` | Path of the SSH private key (expands `~`). |
| `remotePort` | SSH port (default 22). |
| `remoteCommand` | Remote command prefix (default `["sudo", "-n", "stackctl", "shell", "--"]`). |
| `remoteSshPath` | Path of the SSH client (default: the system OpenSSH). |
| `remoteSshOptions` | Extra `ssh -o` options. |
| `remoteContainer` | Name of the container to scan. Required when `remoteHost` is set. |
| `remotePath` | Path inside the container (default `/app`). |

```json
{
  "remoteHost": "admin@86.48.21.112",
  "remoteKeyPath": "C:\\Users\\ECUNHA\\.ssh\\id_ed25519_contabo",
  "remoteContainer": "cip-api",
  "remotePath": "/app/src"
}
```

Then ask for the scan with the remote scope:

```json
{ "remote": { "container": "cip-api", "path": "/app/src" } }
```

The `remoteCommand` prefix has to point at the daemon's real command: in rootless Podman
stacks the runtime lives inside `stackctl` and the default user cannot see any container,
which is why the default is `sudo -n stackctl shell --`. `secure_health` checks the
connection and shows whether the path inside the container is readable.

## Scope and state

The **session workspace** comes from the MCP server's working directory or from the
`MCODESUITE_WORKSPACE` variable; a scan target outside that workspace is refused with
`O alvo da varredura deve permanecer dentro do workspace da sessão`. Symbolic links and
directory junctions are not traversed.

State defaults to `~/.mcode-suite/code-security-state/<workspace>` — in the user folder,
never inside the installed package. Each workspace gets its own folder, derived from the
working directory. Inside it sits `state.json` (last scan, history — at most 50 records —
and the baseline). A relative `stateDir` stores the state next to the project.

Defaults: 5,000 files, 2 MiB per file, at most 64 MiB per full snapshot. Build directories,
`node_modules`, `.git` and `.code-security` are excluded. Unreadable files, oversized
files and parsing or output limits are marked as incomplete. Scans cover a workspace or the
Git diff, not every historical commit.

Locks and atomic replacement protect concurrent history and baseline writes. Corrupt records
are preserved and reported. Complete detected credentials are redacted before return,
persistence and export.

## Project policy

Policy file: `.code-security.json` at the workspace root.

```json
{"version":1,"exclude":["vendor/**","generated/**"],"ignore":[{"ruleId":"SEC-206","file":"test/**","reason":"Not security-sensitive"}],"failOn":"high"}
```

- `exclude` — path patterns the scan does not visit (up to 256 patterns);
- `ignore` — rules accepted on a path, with `ruleId`, `file` and `reason` (up to 512 rules);
- `failOn` — gate threshold, which overrides the `failOn` from the plugin configuration.

Limits: a regular file inside the workspace, at most 256 KiB; each glob up to 1,024
characters and 32 KiB in total. `secure_policy_show` reads the policy in force;
`secure_policy_set` replaces the whole policy and **requires approval**.

## Engines

| Engine | Coverage | Default |
| :-- | :-- | :-- |
| `builtin` | More than 40 injection, deserialization, crypto, secrets, configuration and path/network patterns | Enabled; local; no network |
| `betterleaks` | Platform-specific and generic secret patterns | Optional; external binary |
| `semgrep` | Command, HTML and SQL taint rules in JS/TS; command taint in Python | Optional; external binary |
| OSV (`osv-scanner`) | Resolved dependency versions and known advisories | Chosen in `secure_deps` |

`builtin` is always available and makes no network call. `betterleaks` and `semgrep` are
**optional** external binaries: install them yourself, point `enginePaths` at the path (or
put them on PATH) and select `engines: ["builtin","semgrep"]`. The plugin never installs a
scanner. Semgrep is called with metrics and version checks disabled.

A selected engine that is missing, fails, times out or returns incomplete output **cannot
produce a pass**: coverage stays marked as not completed. No eligible files is explicitly
shown as not run. Findings at the same location with the same CWE are merged while keeping
the source engines.

Built-in HTML findings are low-confidence sink patterns: only a lexically verified
`dompurify` import and a default sanitize call suppress them. Semgrep provides single-file
data-flow evidence, not cross-file analysis or proof of exploitability.

## The three scan routes

- **Local code** — `secure_scan { "target": "src" }`, or `{}` for the whole workspace. It
  returns severity counts, findings with file/line, and the list of new problems outside the
  baseline.
- **Git diff** — `secure_diff { "base": "HEAD" }`; `{ "staged": true }` reviews the
  staging area; `{ "includeUntracked": true }` includes new untracked files. It reports
  only problems that involve added lines.
- **Dependencies** — `secure_deps { "audit": "none" }` inventories manifests and lockfiles
  offline; `"offline"` requires a local OSV database and `"online"` explicitly queries
  OSV (it sends the package name and version, never the source code). An inventory is not
  an audit of known vulnerabilities.

After fixing the code, run `secure_fix_verify` on the same scope with the same engines:
only a complete re-verification closes findings.

### Dependency modes

- **Inventory (offline)** parses npm, PEP 621, Poetry, Python dependency groups, Cargo, Go
  and other declarations. Parse errors and dynamic declarations are explicit. Version-risk
  flags are not a CVE audit.
- **Local database** uses OSV's fully offline mode. Missing databases and malformed
  lockfiles are incomplete checks. The cache lives in
  `<osvDatabaseDir>/osv-scalibr/<ecosystem>/all.zip`.
- **Online** explicitly permits querying OSV with package names, resolved versions and
  dependency metadata. Source code is not uploaded. No package manager, install script or
  project build is run.

Use `package-lock.json`, `pnpm-lock.yaml`, `uv.lock` or another supported resolved
lockfile: a declared version range cannot stand in for an installed version. Local-source
packages are not counted as checked against public advisories. Advisory IDs and upstream
fixed versions are returned; compatibility still needs testing.

## Tools

| Tool | Main arguments and purpose | Writes |
| :-- | :-- | :-- |
| `secure_scan` | Optional `target`, `engines`, `remote`; writes state | State |
| `secure_diff` | `base` (default `HEAD`), `staged`, `target`, `includeUntracked` (default `false`), `engines` | State |
| `secure_fix_verify` | Reuses the previous scope and engines; narrowing the scope is rejected | State, only after a complete re-verification |
| `secure_report` | Latest findings, baseline split, coverage and history | None |
| `secure_export` | `format`: `sarif` or `markdown`; optional `path` | Approval when writing a `path` |
| `secure_baseline` | Required `reason`; accepts all current findings | Approval |
| `secure_deps` | `target`; `audit`: `none`, `offline` or `online` | None |
| `secure_policy_show` | Shows the project policy | None |
| `secure_policy_set` | `policy`: complete policy JSON | Approval |
| `secure_health` | Limits, severity gate, state directory, engines and OSV cache | None |

Example `secure_scan` arguments:

```json
{"target":"src","engines":["builtin","betterleaks","semgrep"]}
```

Re-verifications keep the previous `target`, Git base, staging mode and engine selection. An
incomplete check closes no previous finding. A rule ceasing to match is separate from the
application tests passing. Legacy diff records lack the full scope metadata: rerun
`secure_diff` once after upgrading, before rechecking such a record.

## Baseline and severity gate

The baseline is the set of accepted problems. Once it exists, the gate (`passed`) only
considers **new** findings; the accepted ones show up as `acceptedFindings`.
`secure_baseline` requires a `reason` and **requires approval**: accepting everything
without reviewing first hides real regressions. The reason is stored in the state (for
example: historical legacy, with a fix planned for v1.2).

The gate fails when there is a new finding whose severity is equal to or above `failOn`.
The project policy (`.code-security.json`) takes precedence over the plugin configuration's
`failOn`. An incomplete scan never results in a pass.

## Approval

`secure_policy_set`, `secure_baseline` and `secure_export` with a `path` go through the
gate. The first call returns `CONFIRMACAO NECESSARIA` plus the reason for the operation;
nothing runs. After the user's explicit confirmation, call the same tool again with
`confirm: true`. If the user declines, do not repeat the call. Read-only tools do not take
the `confirm` parameter.

## Export

`secure_export` uses the result stored in the state:

- `format: "sarif"` (default) — SARIF 2.1.0, with `version`, `$schema`, `runs`, the
  plugin driver, the rules and the results carrying `file:line`;
- `format: "markdown"` — a table of severity, rule, CWE, file:line and description.

Without a `path`, the text is only returned in the reply. With a `path`, the file is
written (and the write requires approval).

## Unsupported Git

If Git cannot safely isolate attributes, diff scanning reports incomplete instead of
falling back to commands that could execute repository filters. Upgrade Git or use the
full-file scan; incomplete is not a security pass.

Worktree, global and system attributes are excluded from diff conversion. Effective rules
in `info/attributes`, including the common Git directory of linked worktrees, stop diff
review because they take precedence over this isolation. No filters are executed and
previous scan state is preserved. The plugin never edits Git configuration. Blank and
comment-only files remain supported.

Git runs with external diff/textconv disabled, and the reviewed repository's own executable
config is neutralised too: every git call passes `-c core.fsmonitor=false`, and diff runs
with `--attr-source=<empty tree>` so the worktree `.gitattributes` no longer applies (a
`filter.<driver>.clean` is neither executed nor able to rewrite the diff).
`--attr-source` needs Git 2.40+; on older or incompatible Git versions, diff scanning
fails closed and reports incomplete. Invalid arguments, Git refs and incomplete hunks
preserve previous state.

## What does not exist in MiniMax Code

This plugin runs as an MCP server: there is no visual security panel, no workspace index, no
automatic check after each turn and no settings screen. Everything happens through the ten
tools, mediated by the assistant. State is per workspace and the configuration is a user
JSON file.

## Troubleshooting

Run `secure_health`: it makes no network request and reports each engine's status and
version, the built-in size limits and severity gate, the state directory, the current
working directory and which engines are actually selected.

- **An engine shows not installed**: built-in rules still work. If you installed the optional
  tool, set its executable path or add it to PATH and run `secure_health` again.
- **A check is incomplete or partial**: that is not a pass and closes no previous finding.
  Narrow the scope and rerun the same check.
- **The re-verification marked nothing as fixed**: only a complete re-verification closes
  findings; a rule no longer matching is different from the reviewed project's tests
  passing.
- **The target was refused**: the target must stay inside the session workspace. Adjust
  `target` or point the MCP server at the project folder.
- **The dependency audit says the offline database is unavailable**: the OSV cache is read
  from `<osvDatabaseDir>/osv-scalibr/<ecosystem>/all.zip` and must be downloaded first;
  alternatively choose the online audit, which only sends package names, versions and
  dependency metadata.
- **An export only contains the latest result**: `secure_export` exports the check stored in
  state; rerun before exporting, after changing the target.
- **The configuration was refused**: `secure_health` shows the `configurationError` with the
  invalid field and the accepted value.

## Development and licenses

The package is compiled and packaged from the `mcode-suite` root (`npm run build`,
`npm run install:plugins`). The package tests run with
`node scripts/run-tests.mjs code-security` from the root.

The plugin and its original rules are [MIT](../LICENSE). Optional programs are not
redistributed. See [third-party notices](../THIRD_PARTY_NOTICES.md). Static checks provide
reviewable evidence and do not replace application tests or a full security audit.
