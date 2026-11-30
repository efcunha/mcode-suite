**English** · [Português (BR)](README.md)

<p align="center">
  <img src="assets/cover.png" alt="Capa do plugin Docker" width="720">
</p>


# Docker

> **Inspect containers and logs read-only, and only apply changes after the user's explicit approval.**

**MiniMax Code** plugin for container management: lists containers and images, reads logs, inspects state, runs commands inside a container under approval, and controls the lifecycle (`start` / `stop` / `restart` / `rm`). In the CloudPilot environment, it talks to the VPS container runtime over SSH.

**[Features](#features) · [Installing](#installing) · [Configuration](#configuration) · [CloudPilot environment](#cloudpilot-environment) · [Approval](#approval-in-mcp) · [Start using it](#start-using-it) · [Full reference](docs/REFERENCE.en.md)**
<p align="center">
  <picture>
    <source media="(max-width: 700px) and (prefers-color-scheme: dark)" srcset="docs/assets/intro/workflow-en-mobile-dark.svg">
    <source media="(max-width: 700px)" srcset="docs/assets/intro/workflow-en-mobile-light.svg">
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/intro/workflow-en-dark.svg">
    <img alt="Docker plugin workflow" src="docs/assets/intro/workflow-en-light.svg" width="1200">
  </picture>
</p>



## Features

| Capability | Details |
| :--- | :--- |
| **Read-only inspection** | Check the running state of containers, the image list, port mappings, start times, and the engine health self-test, with no risk of destruction |
| **Log diagnosis** | Pull recent logs from failing or stopped containers and locate the root cause against your workspace code |
| **Controlled execution and approval gate** | Diagnostic commands inside a container (`docker_exec`) and destructive lifecycle operations (`stop` / `restart` / `rm`) require explicit user approval; `start` runs straight away |
| **Remote engine over SSH** | The same commands run against a container engine on another machine, without touching the local Docker |

## Installing

The plugin is a **local MiniMax Plugin**: a package with a manifest, an stdio MCP server (`mcode-docker`) and a usage skill.

| | Path |
| :--- | :--- |
| Source code | `D:\Projetos\mcode-suite\packages\docker` |
| Installed at | `C:\Users\ECUNHA\.minimax\plugins\mcode-docker` |

Install it from the suite build, at the root of `D:\Projetos\mcode-suite`:

```powershell
npm run build
npm run install:plugins
```

- `npm run build` packages the plugins into `plugins/`.
- `npm run install:plugins` copies each package to `C:\Users\ECUNHA\.minimax\plugins\<manifest-name>`; the plugin folder carries the manifest name (`mcode-docker`).

**Reinstalling after a code change:** run both commands again, in the same order — `install:plugins` replaces the contents of the installed folder.

After installing, the `mcode-docker` MCP server joins the tool catalog of the **next** MiniMax Code session.

## Configuration

Configuration lives in a **user JSON file**, outside the plugin package, so that no credential ever enters the repository:

- `~/.mcode-suite/docker.json` (default; the folder comes from `MCODESUITE_HOME` when set);
- or the path pointed to by `MCODESUITE_DOCKER_CONFIG`.

### Example — CloudPilot environment

```json
{
  "dockerPath": "docker",
  "timeoutMs": 60000,
  "graceMs": 15000,
  "remote": true,
  "remoteHost": "admin@86.48.21.112",
  "remoteKeyPath": "C:\\Users\\ECUNHA\\.ssh\\id_ed25519_contabo",
  "remoteBinary": "podman",
  "remoteCommand": ["sudo", "-n", "stackctl", "shell", "--"]
}
```

### Example — local engine

```json
{
  "dockerPath": "docker",
  "timeoutMs": 60000,
  "graceMs": 15000,
  "execApproval": true,
  "manageApproval": true
}
```

### Accepted fields

| Field | Type | Default | What it does |
| :--- | :--- | :--- | :--- |
| `dockerPath` | string | `docker` | Path to the CLI executable; ignored in remote mode (`remoteBinary` applies there) |
| `timeoutMs` | number | `60000` | Per-operation time limit; clamped to 5 s – 10 min |
| `graceMs` | number | `15000` | Grace period before a force-kill on timeout or cancellation; clamped to 1 s – 2 min |
| `execApproval` | boolean | `true` | Approval gate for `docker_exec` |
| `manageApproval` | boolean | `true` | Approval gate for `stop`, `restart` and `rm` |
| `remote` | boolean | automatic | Enables remote mode; a supplied `remoteHost` turns it on by itself, unless `remote` is `false` |
| `remoteHost` | string | — | SSH destination, in the `admin@86.48.21.112` format |
| `remoteUser` | string | — | Remote user, used when `remoteHost` carries no `@` |
| `remoteKeyPath` | string | — | Path to the SSH private key; `~` is expanded |
| `remotePort` | number | `22` | SSH port (1 – 65535) |
| `remoteBinary` | string | `podman` | Remote container engine |
| `remoteCommand` | array of strings | `["sudo", "-n", "stackctl", "shell", "--"]` | Prefix of the remote command |
| `remoteSshPath` | string | system OpenSSH | Path to the `ssh` client |
| `remoteSshOptions` | array of strings | `[]` | Extra `ssh -o` options |

Every field can also come from the environment, with the `MCODESUITE_DOCKER_` prefix (`MCODESUITE_DOCKER_PATH`, `MCODESUITE_DOCKER_REMOTE_HOST`, `MCODESUITE_DOCKER_REMOTE_USER`, `MCODESUITE_DOCKER_REMOTE_KEY`, `MCODESUITE_DOCKER_REMOTE_BINARY`, `MCODESUITE_DOCKER_REMOTE_COMMAND`, `MCODESUITE_DOCKER_SSH_PATH`). The file value wins over the environment variable.

> **On this machine**, the installed `~/.mcode-suite/docker.json` currently sets `execApproval` and `manageApproval` to `false`, which means the plugin **does not ask** before `docker_exec` and the destructive actions. To turn the gate back on, set both fields to `true` (the plugin default) and restart the session.

## CloudPilot environment

The CloudPilot container runtime **does not run on the agent machine**: it lives on the VPS `admin@86.48.21.112`, where the engine is **rootless Podman** executed by the `deploy` user. That runtime only shows up **inside `stackctl`**: the `docker` available on the VPS is merely a shim, and the `admin` user sees no container at all.

That is why the plugin reaches the VPS over SSH, with the `sudo -n stackctl shell --` prefix and the `podman` binary, using the key `C:\Users\ECUNHA\.ssh\id_ed25519_contabo`:

```json
{
  "remote": true,
  "remoteHost": "admin@86.48.21.112",
  "remoteKeyPath": "C:\\Users\\ECUNHA\\.ssh\\id_ed25519_contabo",
  "remoteBinary": "podman",
  "remoteCommand": ["sudo", "-n", "stackctl", "shell", "--"]
}
```

Remote mode exists because the container engine is remote and invisible to the session user: without it, the plugin would only find the VPS shim (or nothing at all). In remote mode:

- `docker_ps`, `docker_images`, `docker_inspect`, `docker_logs`, `docker_exec` and `docker_manage` run on the remote host over `ssh`; the approval gate still applies.
- Podman output is parsed: Podman's `--format json` returns an **array**, with `Id` (not `ID`) and `Names` as a list; image size arrives in bytes and creation date as a Unix epoch.
- Podman logs come out on the remote **stderr**, not stdout.

Use `docker_health` to check the connection: it validates the SSH key, the destination and the remote server version.

## Approval in MCP

`docker_exec` and the `stop`, `restart` and `rm` actions of `docker_manage` go through the approval gate. The **first call** returns `CONFIRMACAO NECESSARIA` with the reason (container, command or action) and **executes nothing**; the command only runs when the agent repeats the same call with `confirm: true`, after the user has confirmed.

- `start` runs straight away.
- The gate only exists with `execApproval` and `manageApproval` enabled (enabled by default). If the configuration disables them, the plugin does not ask.
- If the session approval policy is `never`, the call is **denied** (call error, nothing executed) instead of waiting for a confirmation.

## Start using it

1. **Confirm the engine**: `docker_health` — it checks the connection (local or SSH), the approval policy and the time limit, and every failure carries the next step.
2. **Locate the faulty container**: `docker_ps { all: true }` and `docker_logs { container: "web", tail: 200 }`.
3. **Apply the change after approval**: when a command inside the container or a restart/stop/removal is needed, confirm the approval card before releasing it, then check the logs again.

### Ready-to-copy prompts

- **Read-only diagnosis**: `Which containers are running or exited right now? Pull the last 100 log lines of the failing container and analyze the root cause. Do not restart anything yet.`
- **Environment check**: `Verify whether the image version, the port mappings and the health of the database and cache containers match the project configuration.`
- **Restart with confirmation**: `Restart the api-server container (ask me before executing it), then look at the most recent logs to confirm there are no errors.`

## Before you start

- Without configuration, the plugin uses the local Docker from `PATH`; remote mode only engages when `remoteHost` is set.
- In remote mode, the SSH key must exist at the configured path and the remote user must run the `remoteCommand` prefix without an interactive password.
- `argv` is an array, with no shell: there is no variable expansion, pipe or command substitution.

## More documentation

- [Usage guide](docs/USAGE.en.md) · [Full reference (en)](docs/REFERENCE.en.md) · [Referência completa (pt-BR)](docs/REFERENCE.pt-BR.md) · [Changelog](CHANGELOG.md)

## License

[MIT](LICENSE)
