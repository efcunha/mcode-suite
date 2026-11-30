**English** · [Português (Brasil)](README.md)

<p align="center">
  <img src="assets/cover.png" alt="Capa do plugin Code Security" width="720">
</p>


# Code Security

> **Spot security problems in your changes, show the evidence, and close the loop by re-verifying the fix.**

Code security plugin for **MiniMax Code**: it exposes ten MCP tools that scan the session
workspace for injection, hardcoded secrets and weak cryptography, review the Git diff, audit
dependencies, keep a baseline, and export the result as SARIF or Markdown.

**[Features](#features) · [Installing on MiniMax Code](#installing-on-minimax-code) · [How to use](#how-to-use) · [Configuration](#configuration) · [Full reference](docs/REFERENCE.en.md)**
<p align="center">
  <picture>
    <source media="(max-width: 700px) and (prefers-color-scheme: dark)" srcset="docs/assets/intro/workflow-en-mobile-dark.svg">
    <source media="(max-width: 700px)" srcset="docs/assets/intro/workflow-en-mobile-light.svg">
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/intro/workflow-en-dark.svg">
    <img alt="Code Security plugin workflow" src="docs/assets/intro/workflow-en-light.svg" width="1200">
  </picture>
</p>



## Features

| Pillar | Capabilities |
| :--- | :--- |
| **Local static analysis** | More than 40 ready-to-use rules (injection, deserialization, cryptography, secrets, dangerous configuration), over the whole workspace, a single file or a directory |
| **Git diff review** | Only added lines reach the report; Git runs without external filters and without the worktree `.gitattributes` — when that cannot be safely isolated, the review is marked incomplete instead of returning an unhardened diff |
| **Dependency audit** | Offline inventory of manifests and lockfiles, or an OSV query (`audit: offline` or `online`), without running a package manager or an install script |
| **Baseline and severity gate** | Accepted problems stay recorded; the `passed` gate only considers new findings, and the `failOn` threshold decides the outcome |
| **SARIF / Markdown export** | SARIF 2.1.0 for the pipeline and Markdown for quick reading |
| **Writes under approval** | `secure_policy_set`, `secure_baseline` and `secure_export` with a `path` only run after the user confirms |

## Installing on MiniMax Code

The plugin is a **local MiniMax Code package**. The Desktop reads the user's plugin folder
and starts the `mcode-code-security` MCP server (stdio); its tools enter the tool catalog
of the **next session**.

The source code lives in `D:\Projetos\mcode-suite\packages\code-security`. To install —
or to reinstall after changing the code —, from the `mcode-suite` root:

```bash
npm run build            # packages the plugins into plugins/<package>/
npm run install:plugins  # copies them to C:\Users\ECUNHA\.minimax\plugins
```

`npm run install:plugins` replaces the contents of
`C:\Users\ECUNHA\.minimax\plugins\mcode-code-security` with the freshly packaged
build: the destination folder is named after the plugin manifest.

## How to use

The plugin's own `code-security` Skill describes the procedure; in practice the chat with
the assistant is the entry point:

1. **Diagnose**: ask to run `secure_health` — it confirms the state directory, the severity
   gate, the scan limits and whether the optional engines are installed. It makes no network
   request.
2. **Pick the route** that matches the request:
   - local code — `secure_scan { "target": "src" }` (or `{}` for the whole workspace);
   - Git changes — `secure_diff { "base": "HEAD" }`, `{ "staged": true }` for the staging
     area, or `{ "includeUntracked": true }` to include new files;
   - dependencies — `secure_deps { "audit": "none" }` inventories manifests and lockfiles
     offline.
3. **Read the evidence**: the reply carries the severity counts, findings with
   `file:line`, and the list of new problems outside the baseline.
4. **Fix and re-verify**: after the fix, run `secure_fix_verify` **on the same scope and
   with the same engines** — only a complete re-verification closes findings.
5. **Archive**: `secure_export` writes the last scan as SARIF or Markdown.

### Ready-to-copy prompts

- **Review current changes**: `Review the current Git changes for security issues, listing the trigger condition, the file location and the redacted evidence`
- **Scan the whole repository**: `Check this project for code security issues, ordering by high risk and suggesting fixes`
- **Fix and re-verify**: `Fix the high-risk findings from the latest security check and then re-verify the same scope to confirm it is clean`

## Configuration

The plugin configuration lives in a user JSON file, outside the installed package:

- `~/.mcode-suite/code-security.json` (default);
- or the path pointed at by `MCODESUITE_CODE_SECURITY_CONFIG`;
- the base folder can be changed with `MCODESUITE_HOME`.

Accepted fields: `engines`, `enginePaths`, `engineTimeoutMs`, `osvDatabaseDir`,
`maxFiles`, `maxFileBytes`, `failOn`, `stateDir` and the remote-scan block
(`remoteHost`, `remoteUser`, `remoteKeyPath`, `remotePort`, `remoteCommand`,
`remoteSshPath`, `remoteSshOptions`, `remoteContainer`, `remotePath`).

State (baseline, coverage, history) defaults to
`~/.mcode-suite/code-security-state/<workspace>`, in the user folder — never inside the
installed package. A relative `stateDir` (for example `.code-security`) stores the state
next to the project.

The **project policy** is the `.code-security.json` file at the workspace root
(`exclude`, `ignore` and `failOn`), read by `secure_policy_show` and written by
`secure_policy_set`.

The scan target must stay inside the session workspace — the workspace comes from the MCP
server's working directory or from the `MCODESUITE_WORKSPACE` variable, and a target
outside it is refused.

Field details, limits and troubleshooting: [full reference](docs/REFERENCE.en.md).

## Before you start

- `builtin` is always available; `betterleaks` and `semgrep` are optional external
  binaries that **you install yourself** — the plugin never installs a scanner.
- A missing engine, one that fails, or one that hits the timeout **does not** produce a
  pass: coverage stays marked as not completed.
- Scanning never writes to the code: it only reads, records state and produces reports.
- An incomplete result is not a security approval. Report what the tool returned —
  severity counts, scanned files and coverage — instead of claiming the code is safe.

## Documentation

- [Usage guide](docs/USAGE.md) · [Full reference](docs/REFERENCE.pt-BR.md)
- [Usage guide (English)](docs/USAGE.en.md) · [Full reference (English)](docs/REFERENCE.en.md)
- [Changelog](CHANGELOG.md) · [Validation history](docs/VALIDATION.md)

## License

[MIT](LICENSE)
