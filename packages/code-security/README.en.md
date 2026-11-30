**English** · [Português (BR)](README.md)

# Code Security

> **Inspect security findings in your codebase, examine fault slices, and verify fixes end to end.**

Code security workbench for DeepSeek Harness (`>=0.2.2-rc.3`): opens in the **OP-SEC Hardware Instrument Cockpit** (ceramic deck, OLED posture display, 24-dot LED Scan Matrix & Code Microscope, plus classic List view), across 13 styles × 8 fonts.

[![npm](https://img.shields.io/npm/v/dsh-code-security)](https://www.npmjs.com/package/dsh-code-security) [![downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-code-security-downloads.svg)](https://www.npmjs.com/package/dsh-code-security) [![total downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-code-security-total-downloads.svg)](https://www.npmjs.com/package/dsh-code-security)

**[Features](#features) · [Installing on DSH](#installing-on-dsh) · [Workflow](#start-using-it) · [Full guide](https://github.com/efcunha/dsh-suite/blob/main/packages/code-security/docs/REFERENCE.en.md)**

<picture>
  <source media="(prefers-color-scheme: dark) and (max-width: 640px)" srcset="https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/code-security/docs/assets/intro/workflow-en-mobile-dark.svg">
  <source media="(max-width: 640px)" srcset="https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/code-security/docs/assets/intro/workflow-en-mobile-light.svg">
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/code-security/docs/assets/intro/workflow-en-dark.svg">
  <img src="https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/code-security/docs/assets/intro/workflow-en-light.svg" alt="Inspect security findings and verify the fixes. · workflow illustration" width="100%">
</picture>

## Features

| Pillar | Capabilities |
| :--- | :--- |
| **OP-SEC Instrument Cockpit** | Recessed OLED posture gauge, interactive 24-dot severity LED Matrix, 3D mechanical filter keycaps & Code Microscope with CWE remediation guidance; 1-click classic **List** toggle |
| **Local SAST & Git Diff Review** | Built-in static rules work out of the box across files, directories, and Git diffs; optional Betterleaks and Semgrep CE integration |
| **Dependency Audit & Reports** | Audit dependency manifests offline or against OSV, and export clean Markdown or SARIF reports |
| **Fix Recheck & Synced UI** | 1-click fix prompt copy to chat, **Recheck fixes** verification loop, `? Tour` walkthroughs & 13 synced styles × 8 fonts |

<details>
<summary>See the CloudPilot brand of dsh-code-security</summary>

![CloudPilot brand of dsh-code-security](https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/code-security/docs/assets/intro/brand-cloudpilot.webp)

Brand illustration of dsh-code-security, featuring the CloudPilot visual element.

</details>

## Installing on DSH

This plugin ships as an npm package and can be installed in the DSH **desktop** profile (local app) or the
**web** profile (DSH web).

**Desktop profile:**

```bash
dsh plugin --profile desktop add dsh-code-security
```

**Web profile:**

```bash
dsh plugin --profile web add dsh-code-security
```

From the UI, the equivalent is **Plugins → Add plugin** with the package name. **Restart the DSH** after
installing: the profile composition is rebuilt on boot.

Host requirement: DSH `>=0.2.2-rc.3`.

### npm version vs this repository

The command above installs the **latest version published on npm**, which may be **older** than the code in
this repository — check `npm view dsh-code-security version` and compare it with the `version` in this package's
`package.json`. To run exactly the code here, install the local folder with `link:`, which creates a
symbolic link to the folder and loads the code from there, with no rebuild and nothing published:

```bash
dsh plugin --profile desktop add link:/absolute/path/dsh-suite/packages/code-security
dsh plugin --profile web    add link:/absolute/path/dsh-suite/packages/code-security
```

The suite's complete guide (package matrix, local install, removal, update and verification) is in
[`docs/INSTALL.md`](https://github.com/efcunha/dsh-suite/blob/main/docs/INSTALL.md).

## Start using it

1. **Scan code or Git diff**: Open **Code security** from the sidebar, pick a workspace, and press **▶ Scan code** or **Check changes**.
2. **Pinpoint on the LED Matrix**: Read overall posture on the OLED display, click severity dots or filter keycaps, and inspect `file:line` slices and CWE guidance in the **Code Microscope** (toggle **Cockpit / List** anytime).
3. **Patch in chat**: Click **Copy fix prompt** and paste into your project chat so the assistant resolves the root cause in context.
4. **Recheck & export**: Press **Recheck fixes** on the same scope to confirm closure with zero regressions, then export SARIF or Markdown reports.

### Ready-to-copy prompts

- **Git diff audit**: `Review current Git changes for security issues with triggers, file locations, and redacted evidence`
- **Project scan**: `Check this project for security issues and prioritize high-risk findings`
- **Fix & verify**: `Fix high-risk findings from the latest security check, then recheck the same scope to confirm closure`

## Before you start

- Betterleaks, Semgrep CE, and OSV are optional additions; a clean scan does not guarantee the absence of vulnerabilities.
- Full configuration, tools, and troubleshooting: [full reference](https://github.com/efcunha/dsh-suite/blob/main/packages/code-security/docs/REFERENCE.en.md).

## Plugin updates

Check updates at the bottom of the workbench or native plugin details. Automatic checks are on by default; **automatic installation is off**. Suite-managed components update with their bundle.

## Documentation & feedback

- [Full usage, configuration and limits](https://github.com/efcunha/dsh-suite/blob/main/packages/code-security/docs/REFERENCE.en.md) · [Release notes](https://github.com/efcunha/dsh-suite/blob/main/packages/code-security/CHANGELOG.md) · [Validation history](https://github.com/efcunha/dsh-suite/blob/main/packages/code-security/docs/VALIDATION.md)
- Stars, [Issues](https://github.com/efcunha/dsh-suite/issues), and [PRs](https://github.com/efcunha/dsh-suite/pulls) are welcome (strip credentials first).

## License

[MIT](https://github.com/efcunha/dsh-suite/blob/main/packages/code-security/LICENSE)

<a id="what-it-does"></a>
<a id="requirements-and-configuration"></a>
