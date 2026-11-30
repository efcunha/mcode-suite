**English** · [Português (BR)](README.md)

# Docker

> **Inspect containers and logs read-only from DeepSeek Harness, then approve state changes explicitly.**

Docker management plugin for DeepSeek Harness (`>=0.2.2-rc.3`) with container/image health checks, log diagnosis, approval-gated `exec` & lifecycle actions, and clean Cordis hot-reload teardown.

[![npm](https://img.shields.io/npm/v/@stardustlc/dsh-docker)](https://www.npmjs.com/package/@stardustlc/dsh-docker) [![downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-docker-downloads.svg)](https://www.npmjs.com/package/@stardustlc/dsh-docker) [![total downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-docker-total-downloads.svg)](https://www.npmjs.com/package/@stardustlc/dsh-docker)

**[Features](#features) · [Installing on DSH](#installing-on-dsh) · [Workflow](#start-using-it) · [Full guide](https://github.com/efcunha/dsh-suite/blob/main/packages/docker/docs/REFERENCE.en.md)**

<picture>
  <source media="(prefers-color-scheme: dark) and (max-width: 640px)" srcset="https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/docker/docs/assets/intro/workflow-en-mobile-dark.svg">
  <source media="(max-width: 640px)" srcset="https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/docker/docs/assets/intro/workflow-en-mobile-light.svg">
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/docker/docs/assets/intro/workflow-en-dark.svg">
  <img src="https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/docker/docs/assets/intro/workflow-en-light.svg" alt="Inspect containers and diagnose problems from DSH. · workflow illustration" width="100%">
</picture>

## Features

| Capability | Details |
| :--- | :--- |
| **Read-Only Inspection** | Check running/exited containers, images, port mappings, start times, and daemon health without touching services |
| **Log Diagnosis** | Pull recent logs from failing containers and correlate errors directly with your workspace codebase |
| **Approval-Gated Actions** | Bounded in-container `exec` and destructive lifecycle operations (`stop` / `restart` / `rm`) pause for explicit host confirmation (`start` runs without extra approval) |

## Installing on DSH

This plugin ships as an npm package and can be installed in the DSH **desktop** profile (local app) or the
**web** profile (DSH web).

**Desktop profile:**

```bash
dsh plugin --profile desktop add @stardustlc/dsh-docker
```

**Web profile:**

```bash
dsh plugin --profile web add @stardustlc/dsh-docker
```

From the UI, the equivalent is **Plugins → Add plugin** with the package name. **Restart the DSH** after
installing: the profile composition is rebuilt on boot.

Host requirement: DSH `>=0.2.2-rc.3`.

### npm version vs this repository

The command above installs the **latest version published on npm**, which may be **older** than the code in
this repository — check `npm view @stardustlc/dsh-docker version` and compare it with the `version` in this package's
`package.json`. To run exactly the code here, install the local folder with `link:`, which creates a
symbolic link to the folder and loads the code from there, with no rebuild and nothing published:

```bash
dsh plugin --profile desktop add link:/absolute/path/dsh-suite/packages/docker
dsh plugin --profile web    add link:/absolute/path/dsh-suite/packages/docker
```

The suite's complete guide (package matrix, local install, removal, update and verification) is in
[`docs/INSTALL.md`](https://github.com/efcunha/dsh-suite/blob/main/docs/INSTALL.md).

## Start using it

1. **Ensure Docker is running**: Start Docker Desktop or Docker Engine; status and log reads run strictly read-only.
2. **Diagnose failures**: Ask the assistant to list unhealthy or exited containers and analyze recent log lines against your repo.
3. **Approve changes explicitly**: Review container names in host approval cards before running `exec`, restart, stop, or remove actions.

### Ready-to-copy prompts

- **Read-only diagnosis**: `Check which containers are running or exited, pull the last 100 log lines of any failing service, and explain the root cause without restarting anything.`
- **Local stack check**: `Inspect the port mappings and health status of our local Postgres and Redis containers against .env.example.`
- **Restart & verify**: `Restart the api-server container after my confirmation, then check its startup logs to confirm it came up cleanly.`

## Before you start

- Requires a running Docker Engine accessible to the current user; write actions follow host approval policy.
- Full configuration, tools, and troubleshooting: [full reference](https://github.com/efcunha/dsh-suite/blob/main/packages/docker/docs/REFERENCE.en.md).

## Plugin updates

Check updates at the bottom of native plugin details. Automatic checks are on by default; **automatic installation is off**. Suite-managed components update with their bundle.

## Documentation & feedback

- [Full usage, configuration and limits](https://github.com/efcunha/dsh-suite/blob/main/packages/docker/docs/REFERENCE.en.md) · [Release notes](https://github.com/efcunha/dsh-suite/blob/main/packages/docker/CHANGELOG.md) · [Validation history](https://github.com/efcunha/dsh-suite/blob/main/packages/docker/docs/VALIDATION.md)
- Stars, [Issues](https://github.com/efcunha/dsh-suite/issues), and [PRs](https://github.com/efcunha/dsh-suite/pulls) are welcome (strip credentials first).

## License

[MIT](https://github.com/efcunha/dsh-suite/blob/main/packages/docker/LICENSE)

<a id="what-it-does"></a>
<a id="requirements-and-configuration"></a>
