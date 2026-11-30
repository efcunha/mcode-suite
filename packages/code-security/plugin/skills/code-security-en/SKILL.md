---
name: code-security-en
description: Use when the task involves code security - scan the workspace for secrets, injection and weak cryptography, review the Git diff, audit dependencies, accept a baseline or export a SARIF/Markdown report. Load this English version of the Code Security plugin skill when the request mentions "code security", "vulnerability", "SAST", "secret in the code", "review the diff" or "audit dependencies" in MiniMax Code.
---

# Code security

Ten security review tools over the session workspace, with the same rules, the same
baseline and the same severity gate.

## Before you start

1. Run `secure_health`: it confirms the state directory, the severity gate, the scan
   limits and whether the optional engines are installed. It makes no network call.
2. Pick the route from what the user asked for (local code, Git diff or dependencies)
   and call only the matching tool.

## Tools

| Tool | When to use | Writes |
| :-- | :-- | :-- |
| `secure_scan` | Scan the whole workspace or a file/directory (`target`) | State |
| `secure_diff` | Review the Git changes (`base`, `staged`, `includeUntracked`) | State |
| `secure_fix_verify` | Re-verify in the same scope what was fixed | State, only on a complete re-verification |
| `secure_report` | Summarize state, policy and coverage of the last scan | None |
| `secure_export` | Export the last scan as SARIF 2.1.0 or Markdown (`format`, `path`) | File, when `path` is given |
| `secure_baseline` | Accept the current issues as the baseline (`reason` is required) | Baseline |
| `secure_deps` | Inventory dependencies and audit OSV advisories (`audit`) | None |
| `secure_policy_show` | Read the project `.code-security.json` policy | None |
| `secure_policy_set` | Write the project policy (`policy` = complete JSON) | File |
| `secure_health` | Configuration and engine diagnostics | None |

## The three scan routes

- **Local code**: `secure_scan { target: "src" }` (or `{}` for the whole workspace).
  It returns severity counts, findings with file and line, and the list of new issues
  outside the baseline.
- **Git diff**: `secure_diff { base: "HEAD" }`, `{ staged: true }` for the staging area
  or `{ includeUntracked: true }` to include new files. It reports only issues that
  involve added lines. If Git cannot safely isolate attributes, the scan returns an
  incomplete result instead of an unhardened diff.
- **Dependencies**: `secure_deps { audit: "none" }` does the offline inventory of the
  manifests and lockfiles; `"offline"` requires a local OSV database and `"online"`
  explicitly queries OSV (it sends the package name and version, never the code).
  An inventory is not an audit of known vulnerabilities.

After fixing the code, run `secure_fix_verify` on the same scope and with the same
engines: only a complete re-verification closes findings.

## Engines

- `builtin`: more than 40 rules for injection, deserialization, cryptography, secrets
  and dangerous configuration. Enabled by default, runs locally and without network
  access.
- `betterleaks` and `semgrep`: **optional** external binaries. Install them yourself,
  point `enginePaths` at the executable (or put it on PATH) and select
  `engines: ["builtin","semgrep"]`. The plugin never installs a scanner. A missing
  engine, a failing engine or one that hits the timeout **does not** produce a pass:
  coverage stays marked as not completed.

## Project policy

The `.code-security.json` file at the project root defines `exclude`, `ignore` and
`failOn`:

```json
{"version":1,"exclude":["vendor/**"],"ignore":[{"ruleId":"SEC-206","file":"test/**","reason":"not security-sensitive"}],"failOn":"high"}
```

Use `secure_policy_show` to read the policy in force. `secure_policy_set` replaces the
whole policy - the write **requires approval**.

## Baseline

The baseline is the set of accepted issues. Once it exists, the gate (`passed`) only
considers the **new** findings; the accepted ones show up as `acceptedFindings`.
`secure_baseline` requires a `reason` and **requires approval**: accepting everything
without reviewing it first hides real regressions.

## How to request approval

`secure_policy_set`, `secure_baseline` and `secure_export` with `path` go through
the gate. When the call comes back with "CONFIRMACAO NECESSARIA":

1. show the user the reason it returned and **ask**;
2. only after an affirmative answer, call the same tool with `confirm: true`;
3. if the user declines, do not repeat the call.

## When there are no findings

That is not an empty result: it is a result that has to be stated. Answer with what the
tool returned - severity counts, files scanned and coverage - and say the scan finished
with no new findings. If the coverage is partial or an optional engine did not run, say
so: an incomplete result is not a security approval. Do not claim the code is secure.

## Configuration

The configuration lives in `~/.mcode-suite/code-security.json` (or at the path given by
`MCODESUITE_CODE_SECURITY_CONFIG`): `engines`, `enginePaths`, `engineTimeoutMs`,
`osvDatabaseDir`, `maxFiles`, `maxFileBytes`, `failOn` and `stateDir`.

## Where a scan can happen

The target must stay inside the authorized root: the root exposed by the MCP client
(the user folder) or, when `workspaceRoot` is set in
`~/.mcode-suite/code-security.json`, the directory authorized there - it is the user's
choice about what may be scanned. Example:

```json
{ "workspaceRoot": "D:\\Projetos" }
```

A target outside that root is refused with a message saying the target must remain
inside the workspace. If the user asks to scan a project outside the root, ask them to
adjust `workspaceRoot` - do not work around the limit. The state (baseline, coverage,
history) defaults to `~/.mcode-suite/code-security-state/<workspace>` - in the user
folder, never inside the installed package. A relative `stateDir` in the configuration
file (for example `.code-security`) writes the state next to the project again.
