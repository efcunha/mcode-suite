> Full reference for the MiniMax Code code security plugin: installation, configuration, tools, limits and troubleshooting. The [usage guide](USAGE.en.md) has the step by step; this document lists every field and parameter.

# mcode-code-security
**English** · [Português (Brasil)](docs/REFERENCE.pt-BR.md)


Inspect code and Git changes from MiniMax Code, review finding evidence and verify fixes.
Built-in rules run locally and can be complemented by Semgrep, Betterleaks and OSV, with
findings, skips and incomplete checks reported separately.

[Usage guide](USAGE.en.md) · [Guia de uso (Português)](REFERENCE.pt-BR.md) · [Changelog](../CHANGELOG.md) · [Validation history](VALIDATION.md)

## What it does

- Scan files, directories or Git diffs with locations and code evidence.
- Separate already accepted problems (the baseline) from new problems, with a severity
  gate driven by a threshold.
- Optionally use Betterleaks for secrets, Semgrep CE for data flow and OSV for dependency
  advisories.
- Export SARIF 2.1.0 or Markdown, keep baselines, and review the Git diff with hardened
  Git invocations.
- Write only with user approval: project policy, baseline and export with a destination
  file.

## Installing on MiniMax Code

The plugin is a local MiniMax Code package: the Desktop reads the user's plugin folder and
starts the `mcode-code-security` MCP server (stdio).

The source code lives in `D:\Projetos\mcode-suite\packages\code-security`. From the
`mcode-suite` root:

```bash
npm run build            # packages the plugins into plugins/<package>/
npm run install:plugins  # copies them to C:\Users\ECUNHA\.minimax\plugins
```

The target is `C:\Users\ECUNHA\.minimax\plugins\mcode-code-security` (the name comes
from the plugin manifest). After installing, the MCP server tools enter the catalog of the
next session.

## Start using it

1. In the target repository session, choose the whole project or the current Git changes.
2. Ask the assistant, for example: "Review these changes for security issues; report
   concrete triggers and code evidence."
3. The assistant calls `secure_scan` (local code), `secure_diff` (changes) or
   `secure_deps` (dependencies), depending on the request.
4. Recheck the same scope after fixing it, with `secure_fix_verify`, keeping false-positive
   reasons and unresolved human decisions open.

## Tools

| Tool | Parameters | Returns |
| :-- | :-- | :-- |
| `secure_scan` | `target`, `engines`, `remote` | Severity counts, findings, `newFindings`, `acceptedFindings`, `passed`, `failOn` |
| `secure_diff` | `base`, `staged`, `target`, `includeUntracked`, `engines` | Same shape as `secure_scan`, limited to added lines |
| `secure_fix_verify` | `target`, `engines` | `closed`, `remaining`, `fresh`, `passed` |
| `secure_report` | — | Last scan state, policy, coverage, `byRule`, `byFile`, history |
| `secure_export` | `format`, `path` | SARIF or Markdown text and the written path |
| `secure_baseline` | `reason` (required) | State file, `acceptedCount` and the baseline |
| `secure_deps` | `target`, `audit` | Dependency inventory, risks and OSV advisories |
| `secure_policy_show` | — | Policy file and the policy in force |
| `secure_policy_set` | `policy` (complete JSON) | Written file and the normalized policy |
| `secure_health` | — | Limits, severity gate, state directory, engines and OSV cache |

## Configuration

User JSON file, outside the installed package:

- `~/.mcode-suite/code-security.json` (default);
- `MCODESUITE_CODE_SECURITY_CONFIG` — alternative path;
- `MCODESUITE_HOME` — changes the base folder from `~/.mcode-suite`.

| Field | Type | Default | Range / note |
| :-- | :-- | :-- | :-- |
| `engines` | `string[]` | `["builtin"]` | `builtin`, `betterleaks`, `semgrep`; at least one |
| `enginePaths` | object | `{}` | Keys `betterleaks`, `semgrep`, `osv` → executable path |
| `engineTimeoutMs` | number | `60000` | 1000 to 180000 |
| `osvDatabaseDir` | string | — | Directory of the offline OSV cache |
| `maxFiles` | number | `5000` | Clamped to 10 to 100000 |
| `maxFileBytes` | number | `2097152` | Clamped to 65536 to 20971520 bytes |
| `failOn` | string | `medium` | `critical`, `high`, `medium`, `low` |
| `stateDir` | string | `~/.mcode-suite/code-security-state/<workspace>` | A relative path resolves from the session workspace |
| `stateDirRelative` | — | — | Derived; marks `stateDir` as relative |
| `remoteHost` | string | — | `user@host`; enables remote mode |
| `remoteUser` | string | — | Used when `remoteHost` has no `@` |
| `remoteKeyPath` | string | — | SSH key; expands `~` |
| `remotePort` | number | `22` | 1 to 65535 |
| `remoteCommand` | `string[]` | `["sudo","-n","stackctl","shell","--"]` | Remote command prefix |
| `remoteSshPath` | string | — | SSH client; defaults to the system OpenSSH |
| `remoteSshOptions` | `string[]` | `[]` | Extra `ssh -o` options |
| `remoteContainer` | string | — | Required when `remoteHost` is set |
| `remotePath` | string | `/app` | Absolute path inside the container |

State (baseline, coverage, history) defaults to
`~/.mcode-suite/code-security-state/<workspace>` — in the user folder, never inside the
installed package.

## Project policy

The `.code-security.json` file at the workspace root, with `version`, `exclude`,
`ignore` and `failOn`. It is read by `secure_policy_show` and written by
`secure_policy_set`, which replaces the whole policy and requires approval. Limits: a
regular file inside the workspace, up to 256 KiB, 256 exclude patterns, 512 ignore rules,
1,024 characters per glob and 32 KiB in total.

## Scan scope

The target must stay inside the session workspace. The workspace comes from the MCP
server's working directory or from the `MCODESUITE_WORKSPACE` variable; a target outside
it is refused, and symbolic links or junctions are not traversed.

## Approval

`secure_policy_set`, `secure_baseline` and `secure_export` with a `path` go through the
gate. The first call returns `CONFIRMACAO NECESSARIA` and the reason; the operation only
runs when the same tool is called again with `confirm: true`, after the user confirms.
`secure_baseline` requires a `reason`.

## Engines

`builtin` is always available (more than 40 rules, local, no network). `betterleaks` and
`semgrep` are optional external binaries, installed by the user and never by the plugin. A
missing engine, one that fails or one that hits the timeout does not produce a pass:
coverage stays marked as not completed. OSV is used by `secure_deps` in `offline` mode
(local cache) or `online` mode (an OSV query with the package name and version).

## Outputs

- **SARIF 2.1.0** — `version`, `$schema`, `runs`, the plugin driver, the rules and the
  results with `file:line` and `partialFingerprints`.
- **Markdown** — a table with severity, rule, CWE, file:line and description.

## License

[MIT](../LICENSE)
