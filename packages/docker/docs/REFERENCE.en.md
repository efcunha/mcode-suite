# Docker — full reference
**English** · [Português (Brasil)](docs/REFERENCE.pt-BR.md)


> Technical reference for the `mcode-docker` MiniMax Code plugin. The landing page ([README](../README.en.md)) covers outcomes, installation and workflows; parameters, limits, approval rules and error diagnosis live here.

[Usage guide](USAGE.en.md) · [Referência completa (pt-BR)](REFERENCE.pt-BR.md) · [Changelog](../CHANGELOG.md)

## What it does

- Lists containers and images, reads logs and inspects container state.
- Runs commands inside a container under user approval.
- Controls the lifecycle (`start` / `stop` / `restart` / `rm`), with approval on the destructive actions.
- Talks to a local engine or to a remote engine over SSH.
- Ships a self-test (`docker_health`) that separates "engine reachable" from "approval available".

## Packaging

| Item | Value |
| :--- | :--- |
| Package name (manifest) | `mcode-docker` |
| Installed folder | `C:\Users\ECUNHA\.minimax\plugins\mcode-docker` |
| Source code | `D:\Projetos\mcode-suite\packages\docker` |
| MCP server | stdio, `node ./server.mjs`, client timeout 120 s |
| Skill | `skills/docker/SKILL.md`, inside the package |
| Configuration | `~/.mcode-suite/docker.json` or `MCODESUITE_DOCKER_CONFIG` |

## Installing and reinstalling

At the suite root (`D:\Projetos\mcode-suite`):

```powershell
npm run build
npm run install:plugins
```

The build packages each plugin into `plugins/`; the install copies the package to `C:\Users\ECUNHA\.minimax\plugins\<manifest-name>` (`mcode-docker`), wiping the previous contents of the folder first. After changing the code, run both commands again — the tools join the catalog of the next session.

## Configuration

### Where the file lives

Resolution order:

1. `MCODESUITE_DOCKER_CONFIG` — path to a JSON file;
2. `~/.mcode-suite/docker.json` — the folder comes from `MCODESUITE_HOME`, when set.

The file is read when the MCP server starts. If it does not exist, the plugin starts without configuration: the read tools work against the local Docker from `PATH` and remote mode only engages when `remoteHost` is set. An invalid configuration is reported on the server stderr and does **not** take the plugin down.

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

### Field table

| Field | Type | Default | Validation | Effect |
| :--- | :--- | :--- | :--- | :--- |
| `dockerPath` | string | `docker` | non-empty text | CLI executable; takes the `argv[0]` slot in local mode and is ignored in remote mode |
| `timeoutMs` | number | `60000` | number greater than 0; adjusted into the 5 000 – 600 000 ms range | Time limit of each operation |
| `graceMs` | number | `15000` | number greater than 0; adjusted into the 1 000 – 120 000 ms range | Grace before the force-kill on timeout or cancellation |
| `execApproval` | boolean | `true` | only `false` disables it | Approval gate for `docker_exec` |
| `manageApproval` | boolean | `true` | only `false` disables it | Approval gate for `stop`, `restart` and `rm` |
| `remote` | boolean | automatic | `true` enables it; `false` disables it even with `remoteHost` supplied | Remote mode over SSH |
| `remoteHost` | string | — | mandatory when remote mode engages; accepts `user@host` | SSH destination |
| `remoteUser` | string | — | used when `remoteHost` carries no `@` | Remote user |
| `remoteKeyPath` | string | — | `~` expanded; empty uses the default `ssh` identity | Private key |
| `remotePort` | number | `22` | integer between 1 and 65 535 | SSH port |
| `remoteBinary` | string | `podman` | non-empty text | Remote container engine |
| `remoteCommand` | array of strings | `["sudo", "-n", "stackctl", "shell", "--"]` | array of non-empty strings | Prefix of the remote command |
| `remoteSshPath` | string | system OpenSSH | non-empty text | Path to the `ssh` client |
| `remoteSshOptions` | array of strings | `[]` | non-empty strings | Extra `ssh -o` options |

### Environment variables

| Variable | Equivalent field |
| :--- | :--- |
| `MCODESUITE_DOCKER_PATH` | `dockerPath` |
| `MCODESUITE_DOCKER_REMOTE_HOST` | `remoteHost` |
| `MCODESUITE_DOCKER_REMOTE_USER` | `remoteUser` |
| `MCODESUITE_DOCKER_REMOTE_KEY` | `remoteKeyPath` |
| `MCODESUITE_DOCKER_REMOTE_BINARY` | `remoteBinary` |
| `MCODESUITE_DOCKER_REMOTE_COMMAND` | `remoteCommand` (space separated) |
| `MCODESUITE_DOCKER_SSH_PATH` | `remoteSshPath` |

The file value wins over the environment variable.

### Configuration errors

| Situation | Rejection |
| :--- | :--- |
| Remote mode enabled without `remoteHost` | `Ao ativar o modo remoto é obrigatório configurar remoteHost (no formato admin@86.48.21.112, ou junto com remoteUser).` |
| `remoteCommand` that is not an array of non-empty strings | `remoteCommand deve ser um array de strings não vazias.` |
| `remotePort` outside the range | `remotePort deve ser um inteiro entre 1 e 65535.` |
| `timeoutMs` not positive or not numeric | `timeoutMs deve ser um número maior que 0 (milissegundos).` |
| `graceMs` not positive or not numeric | `graceMs deve ser um número maior que 0 (milissegundos).` |
| Container name outside the pattern | `Nome/ID de contêiner inválido (precisa começar com letra ou dígito; depois pode conter _ . : -): <value>` |

## Tools

### `docker_ps`

Lists containers with state, image and ports.

| Parameter | Type | Required | Default | Description |
| :-- | :-- | :-- | :-- | :-- |
| `all` | boolean | no | `false` | Includes stopped containers |
| `name` | string | no | — | Filters by container name substring |

Returns `count`, `all` and `containers[]` (id, name, image, status, state).

```text
docker_ps {}
docker_ps { all: true, name: web }
```

### `docker_images`

Lists local images with repository, tag, size and creation date.

| Parameter | Type | Required | Default | Description |
| :-- | :-- | :-- | :-- | :-- |
| `dangling` | boolean | no | `false` | Lists only untagged images |

Returns `count`, `dangling` and `images[]` (repository, tag, size, created).

```text
docker_images {}
docker_images { dangling: true }
```

### `docker_logs`

Shows the tail of the container logs. In remote mode the Podman logs arrive on stderr and are merged with stdout.

| Parameter | Type | Required | Default | Description |
| :-- | :-- | :-- | :-- | :-- |
| `container` | string | **yes** | — | Container name or ID |
| `tail` | integer | no | `100` | Log lines, from 1 to 2000 |
| `follow` | boolean | no | `false` | Streams continuously, with an extra 30 s cap |

Returns `container`, `tail` and `text`.

```text
docker_logs { container: web, tail: 200 }
```

### `docker_inspect`

Shows image, state, start time and port mappings of the container.

| Parameter | Type | Required | Default | Description |
| :-- | :-- | :-- | :-- | :-- |
| `container` | string | **yes** | — | Container name or ID |

Returns `container` and `info` (name, image, state, `running`, `startedAt`, ports).

```text
docker_inspect { container: web }
```

### `docker_exec`

Runs a command inside the container. It is the only content-writing tool and it goes through the approval gate.

| Parameter | Type | Required | Default | Description |
| :-- | :-- | :-- | :-- | :-- |
| `container` | string | **yes** | — | Container name or ID |
| `command` | string | conditional | — | Command as text, with quotes and escapes supported |
| `argv` | array of strings | conditional | — | Exact arguments, 1 to 128 items and 32 768 characters in total |
| `confirm` | boolean | no | `false` | Only after the user confirms |

Supply **exactly one** of `command` and `argv` — both together, or neither, are rejected. There is no variable expansion, pipe or command substitution: for that, call the container shell explicitly (`argv: ["sh", "-c", "cat /etc/hosts"]`), and that call still requires approval.

Returns `container`, `exitCode` and `stdout`.

```text
docker_exec { container: web, argv: ["df", "-h"] }
docker_exec { container: web, command: "df -h" }
```

### `docker_manage`

Controls the container lifecycle.

| Parameter | Type | Required | Default | Description |
| :-- | :-- | :-- | :-- | :-- |
| `container` | string | **yes** | — | Container name or ID |
| `action` | string | **yes** | — | `start`, `stop`, `restart` or `rm` |
| `confirm` | boolean | no | `false` | Only after the user confirms |

`start` runs straight away; `stop`, `restart` and `rm` go through the gate. `rm` forces the removal.

Returns `container`, `action` and `output`.

```text
docker_manage { container: web, action: restart }
```

### `docker_health`

Self-test: checks the engine connection, the approval policy and the time limits. In remote mode it also validates the SSH key and the destination. Every failing item carries the next step.

No parameters. Returns `ok`, the internal plugin identifier, `approvalPolicy` (`ask`, `never` or `unknown`) and `checks[]`.

```text
docker_health {}
```

## Approval

The gate covers `docker_exec` and the `stop`, `restart` and `rm` actions of `docker_manage`.

1. The **first call** returns `CONFIRMACAO NECESSARIA — a operacao exige aprovacao do usuario.` with the reason (container, command or action) and **executes nothing**.
2. The agent shows the reason to the user and asks.
3. Once confirmed, the agent repeats the **same** call with `confirm: true`; the command runs then.

Details:

- The gate only exists with `execApproval` and `manageApproval` enabled — the plugin default. With both disabled, the plugin does not ask.
- If the session approval policy is `never`, the call is **denied** (call error, nothing executed) instead of waiting for a confirmation.
- A host denial that arrives before the question still stands: the plugin gate never reverts it.
- `docker_health` shows the effective policy and keeps probing the engine even when the policy is `never`.

## Limits

| Limit | Value |
| :-- | :-- |
| Time per operation | 5 s to 10 min (`timeoutMs`, default 60 s) |
| `follow` mode | extra 30 s cap, or `timeoutMs`, whichever is smaller |
| `docker_health` budget | 20 s, with the engine probe limited to 15 s |
| Grace (`graceMs`) | 1 s to 2 min, default 15 s |
| Log lines | `tail` from 1 to 2000, default 100 |
| `exec` arguments | 1 to 128 items, 32 768 characters in total, without NUL |
| Container name | `[A-Za-z0-9][A-Za-z0-9_.:-]*` |
| Collected output | 4 MiB per stream (stdout and stderr) |

## Remote mode over SSH

Remote mode engages when `remote` is `true` or when `remoteHost` is supplied (unless `remote: false` is explicit). Every command is rewritten as:

```text
ssh [-i <remoteKeyPath>] -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=8 [-p <remotePort>] [-o <remoteSshOptions>…] <host> "<remoteCommand>… <remoteBinary> <args…>"
```

In the CloudPilot environment that becomes:

```text
ssh -i C:\Users\ECUNHA\.ssh\id_ed25519_contabo -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=8 admin@86.48.21.112 "sudo -n stackctl shell -- podman ps --format json"
```

Rules:

- `dockerPath` is replaced by `remoteBinary`; the remaining arguments are preserved.
- The remote command string is built with POSIX single-quote escaping; nothing is re-expanded on the remote host.
- `-p` only shows up when `remotePort` differs from 22.
- `BatchMode=yes` prevents a password prompt; `ConnectTimeout=8` caps the connection wait.

### Podman particulars

- Podman's `--format json` returns an **array**, with `Id` (not `ID`) and `Names` as a list; image size arrives in bytes and creation date as a Unix epoch.
- Podman logs come out on the remote **stderr**; the `docker_logs` tool merges stdout and stderr.

### Why remote mode exists

In CloudPilot, the container runtime lives on the VPS `admin@86.48.21.112`, with **rootless Podman** executed by the `deploy` user. That runtime only shows up **inside `stackctl`**: the `docker` on the VPS is merely a shim and the `admin` user sees no container at all. Without remote mode the plugin would have nowhere to run the commands; with it, `remoteCommand` (`sudo -n stackctl shell --`) switches to the `deploy` context and `remoteBinary` (`podman`) talks to the real engine.

## Error diagnosis

Every failure carries the original command output plus one line of likely cause and next step.

| Symptom | Likely cause | Next step |
| :-- | :-- | :-- |
| `Permission denied (publickey` | Incompatible SSH key | Check `remoteKeyPath` and the user in `remoteHost` |
| `Could not resolve hostname` / `node … is not known` | Invalid SSH host | Fix `remoteHost` |
| `Connection refused` / `No route to host` / `Operation timed out` | VPS down, firewall or wrong port | Check the VPS, the firewall and `remotePort` |
| `sudo: … password is required` / `user is not in the sudoers` | The remote prefix asks for a password | Use `sudo -n` or adjust `remoteCommand` |
| `stackctl: not found` | The remote host has no `stackctl` | Adjust `remoteCommand` to the real prefix |
| `Cannot connect to the Docker daemon` | Engine unreachable | Locally: start Docker Desktop / `dockerd`; remotely: check SSH, prefix and binary |
| `permission denied` (engine socket) | User without access to the engine | Locally: join the engine group; remotely: the prefix must switch to the runtime owner |
| `command not found` / `ENOENT` | The CLI is not on PATH | Install the CLI or point `dockerPath` at it |
| `No such container` | Wrong name/ID | `docker_ps { all: true }` to find the real name |
| `No such image` | Image removed | `docker_images` and pull the image |
| `port is already allocated` | Another container holds the port | Find it with `docker_ps` and stop it, or map a different port |
| `Conflict. The container name` | Name already in use | Stop/remove the existing container |
| `context deadline exceeded` / `timed out` | Busy target or slow network | Check the target state and raise `timeoutMs` |
| Output above 4 MiB | Command too large | Narrow the scope and retry |

## License

[MIT](../LICENSE)
