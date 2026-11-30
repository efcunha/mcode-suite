> Full usage reference. The landing page focuses on outcomes, installation and workflows; detailed parameters, limits, update rules and historical validation links remain here.

# dsh-code-security

![dsh-code-security CloudPilot plugin cover](https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/code-security/assets/cover-cloudpilot.png)

Inspect code and Git changes from DSH, review finding evidence and verify fixes. Built-in local rules can be complemented by Semgrep, Betterleaks and OSV, with findings, skips and incomplete checks reported separately.

[![npm](https://img.shields.io/npm/v/dsh-code-security)](https://www.npmjs.com/package/dsh-code-security) [![downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-code-security-downloads.svg)](https://www.npmjs.com/package/dsh-code-security) [![total downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-code-security-total-downloads.svg)](https://www.npmjs.com/package/dsh-code-security)

[Download statistics](https://github.com/STARDUSTLC666/dsh-suite/blob/npm-downloads/README.md)

Feedback and contributions are welcome: report [issues](https://github.com/efcunha/dsh-suite/issues) or submit [pull requests](https://github.com/efcunha/dsh-suite/pulls).

Open the workbench from the native DSH sidebar. See the [workbench guide](WORKBENCH.md) for configuration and operating boundaries.

## What it does

- Scan files, directories or Git diffs with locations and code evidence.
- Inspect new findings, coverage and redacted evidence in DSH Settings, then recheck fixes.
- Optionally use Betterleaks for secrets, Semgrep CE for data flow and OSV for dependency advisories.
- Export Markdown/SARIF, maintain baselines, and opt into quiet per-project change checks.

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

1. In the target repository session, choose the whole project or current Git changes.
2. For example: “Review these changes for security issues; report concrete triggers and code evidence.”
3. Open Code security in the sidebar and inspect file locations, rules and evidence; prepare optional scanners separately.
4. Recheck the same scope after fixing it, keeping false-positive reasons and unresolved human decisions.

## Requirements and configuration

Built-in rules run locally by default. Optional programs are installed by the user; basic checks work without them. Online dependency audits require an explicit mode choice, and automatic checks are off by default. Complete detected credentials are redacted before return, persistence and export.

Detailed configuration, tool arguments and troubleshooting are in the [usage guide](USAGE.en.md). For standalone development, follow the Node requirement in [package.json](../package.json).

## Documentation

- [Usage and troubleshooting](USAGE.en.md)
- [Changelog](../CHANGELOG.md)
- [Validation scope and history](VALIDATION.md)
- [Report a problem or suggest a feature](https://github.com/efcunha/dsh-suite/issues)

## Plugin updates

Requires DSH 0.2.2-rc.3 or newer. Update controls sit at the bottom of the existing workbench, or native plugin details for plugins without a workbench. Checks, release notes and preferences expand in place, with no separate update page or settings menu. Automatic checks are on by default; **automatic installation is off by default**. Only explicit opt-in permits compatible updates (compatible minor and patch updates by default, or patch-only if configured) while idle with no unsaved changes. Preferences are independent, with per-plugin disable, deferral and ignore controls. No forced DSH restart or upgrade, and local-source installations stay unchanged. Suite components explain and operate on the whole Suite in the same footer.

Older releases need one manual update in native plugin management to acquire these controls. Publishing to npm does not replace an existing user installation.

## License

[MIT](../LICENSE)
