# Docker plugin usage guide
**English** · [Português (Brasil)](docs/USAGE.md)


[Overview](../README.en.md) · [Full reference](REFERENCE.en.md) · [Changelog](../CHANGELOG.md)

The `mcode-docker` plugin exposes seven container tools as a stdio MCP server for MiniMax Code. The read tools (`docker_ps`, `docker_images`, `docker_logs`, `docker_inspect`, `docker_health`) run without approval; the state-changing ones (`docker_exec` and the `stop`, `restart` and `rm` actions of `docker_manage`) go through the approval gate.

## How the plugin is installed

| Item | Value |
| :--- | :--- |
| MiniMax Code package | `mcode-docker` |
| Installed folder | `C:\Users\ECUNHA\.minimax\plugins\mcode-docker` |
| Source code | `D:\Projetos\mcode-suite\packages\docker` |
| MCP server | `mcode-docker` (stdio, command `node ./server.mjs`) |
| Configuration | `~/.mcode-suite/docker.json` (or `MCODESUITE_DOCKER_CONFIG`) |

## Installing and reinstalling

At the suite root (`D:\Projetos\mcode-suite`):

```powershell
npm run build
npm run install:plugins
```

- `npm run build` packages the plugins into `plugins/`.
- `npm run install:plugins` copies each packaged plugin to `C:\Users\ECUNHA\.minimax\plugins\<manifest-name>`. The plugin folder carries the manifest name, that is, `mcode-docker`. The previous contents of the folder are wiped before the copy.

**After changing the code**, run both commands again: the build produces the package and the install replaces the MCP server in use. The tools only join the catalog of the **next** session.

## Uninstalling

Delete the folder `C:\Users\ECUNHA\.minimax\plugins\mcode-docker`. On the next session MiniMax Code stops recognizing the plugin and the container tools leave the catalog.

## Configuration

### Where the file lives

Configuration is a **user JSON file**, outside the plugin package — no credential ever enters the repository:

- `~/.mcode-suite/docker.json` (default; the folder comes from `MCODESUITE_HOME` when set);
- or the path pointed to by `MCODESUITE_DOCKER_CONFIG`.

If the file does not exist, the plugin starts without configuration and uses the local Docker from `PATH`.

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

### Environment variables

Every field accepts an environment fallback, with the `MCODESUITE_DOCKER_` prefix:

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

The plugin **does not start broken**: an invalid configuration is reported on the server stderr and the plugin starts without configuration. The cases rejected while reading are:

- `remote: true` (or a supplied `remoteHost`) with no `remoteHost`;
- `remoteCommand` that is not an array of non-empty strings;
- `remotePort` outside the 1 – 65535 range;
- `timeoutMs` or `graceMs` that are not numbers greater than zero (values inside the range are adjusted to the closest limit).

## Approval

`docker_exec` and the `stop`, `restart` and `rm` actions of `docker_manage` go through the gate. The first call returns:

```text
CONFIRMACAO NECESSARIA — a operacao exige aprovacao do usuario.

docker_exec precisa de confirmação: executar dentro do contêiner web: ["df","-h"]

Peca ao usuario para confirmar. Se ele confirmar, chame a mesma ferramenta de novo com confirm=true.
```

On that call **nothing runs**. After the user confirms, the agent repeats the same call with `confirm: true` — and then the command runs.

- `start` does not go through the gate.
- The gate only exists with `execApproval` and `manageApproval` enabled (enabled by default). With both disabled, the plugin does not ask.
- If the session approval policy is `never`, the call is denied (call error, nothing executed) instead of waiting for a confirmation.
- `docker_health` reports the effective approval policy and still probes the engine.

## Tools

| Tool | Purpose | Parameters | Safety |
| :-- | :-- | :-- | :-- |
| `docker_ps` | List containers (state, image, ports) | `all`, `name` | — |
| `docker_images` | List local images (repository, tag, size, created) | `dangling` | — |
| `docker_logs` | Tail container logs | `container`, `tail`, `follow` | Container-name validation |
| `docker_inspect` | Container details (image, state, ports, start) | `container` | Container-name validation |
| `docker_exec` | Run a command inside the container | `container`, `command` or `argv`, `confirm` | Approval gate + name validation |
| `docker_manage` | `start` / `stop` / `restart` / `rm` | `container`, `action`, `confirm` | Approval gate on `stop`, `restart`, `rm` |
| `docker_health` | Check the engine, the approval gates and the time limits | — | — |

### Details per tool

**`docker_ps`** — `all: true` includes stopped containers; `name` filters by name substring. Returns the count and the list (id, name, image, status, state).

**`docker_images`** — `dangling: true` lists only untagged images. Returns the count and the list (repository, tag, size, creation date).

**`docker_logs`** — `container` is mandatory; `tail` goes from 1 to 2000 lines (default 100); `follow: true` streams continuously, with an extra 30 s cap.

**`docker_inspect`** — returns image, state, start time and port mappings.

**`docker_exec`** — supply **exactly one** of `command` (string) and `argv` (array of strings). There is no variable expansion, pipe or command substitution: for that, call the container shell explicitly, for example `argv: ["sh", "-c", "cat /etc/hosts"]` — and that call still requires approval.

**`docker_manage`** — `action` accepts `start`, `stop`, `restart` and `rm`; `rm` forces the removal.

**`docker_health`** — runs `docker version` (or the remote equivalent), shows the approval policy and the time limits, and — in remote mode — checks the SSH key and the destination. Every failing item carries the next step.

### Examples

```text
docker_ps {}
docker_ps { all: true, name: web }
docker_images { dangling: true }
docker_logs { container: web, tail: 200 }
docker_inspect { container: web }
docker_exec { container: web, argv: ["df", "-h"] }
docker_manage { container: web, action: restart }
docker_health {}
```

## Safety and limits

| Guarantee | Rule |
| :-- | :-- |
| **No shell concatenation** | Arguments go to the CLI as an array (`argv`); only the string built for the remote shell gets POSIX escaping |
| **Approval gates** | `docker_exec` and `stop`/`restart`/`rm` ask first; sessions without an approval channel are denied |
| **Container-name validation** | Only `[A-Za-z0-9][A-Za-z0-9_.:-]*` is accepted — no argument injection |
| **Time limit** | 5 s to 10 min per operation; `follow` mode has an extra 30 s cap; `docker_health` has its own 20 s budget |
| **Grace period** | `graceMs` from 1 s to 2 min before the force-kill on timeout or cancellation |
| **Log clamp** | `tail` from 1 to 2000 lines |
| **`exec` clamp** | `argv` with 1 to 128 items, up to 32768 characters in total and without NUL |
| **Output clamp** | 4 MiB per stream (stdout and stderr); above that the result is truncated and the call fails with a warning |

## Remote mode over SSH

Remote mode engages when `remote` is `true` or when `remoteHost` is supplied (unless `remote: false` is explicit). In that mode, every local command is rewritten as an SSH call:

```text
ssh -i C:\Users\ECUNHA\.ssh\id_ed25519_contabo -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=8 admin@86.48.21.112 "sudo -n stackctl shell -- podman ps --format json"
```

- `BatchMode=yes` prevents any password prompt; `StrictHostKeyChecking=accept-new` accepts the host key on the first connection; `ConnectTimeout=8` caps the connection wait.
- `-p` only shows up when `remotePort` differs from 22; `remoteSshOptions` adds extra `ssh -o` options.
- `dockerPath` is replaced by `remoteBinary`; the remaining arguments are preserved.

### Podman particulars

- Podman's `--format json` returns an **array**, with `Id` (not `ID`) and `Names` as a list; image size arrives in bytes and creation date as a Unix epoch. The plugin parses those formats.
- Podman logs come out on the remote **stderr**; the `docker_logs` tool merges stdout and stderr.

### CloudPilot environment

The CloudPilot container runtime lives on the VPS `admin@86.48.21.112`, with **rootless Podman** executed by the `deploy` user. That runtime only shows up **inside `stackctl`**: the `docker` on the VPS is merely a shim and the `admin` user sees no container at all. Hence the `sudo -n stackctl shell --` prefix with the `podman` binary and the key `C:\Users\ECUNHA\.ssh\id_ed25519_contabo`.

## Troubleshooting

Run `docker_health` first: it checks the connection, the approval gates and the time limits, and every failing check carries the next step.

| Symptom | Usual cause | What to do |
| :-- | :-- | :-- |
| `Permission denied (publickey` | Wrong SSH key or mismatched user | Check `remoteKeyPath` and whether the user in `remoteHost` matches that key |
| `Could not resolve hostname` | Invalid `remoteHost` | Fix the host in the configuration |
| `Connection refused` / `Operation timed out` | VPS down, firewall or wrong port | Check the VPS, open the SSH port and verify `remotePort` |
| `sudo: a password is required` | The remote prefix asks for a password | Use `sudo -n` in `remoteCommand` or adjust the prefix |
| `stackctl: not found` | The remote host has no `stackctl` | Adjust `remoteCommand` to the real daemon prefix |
| `Cannot connect to the Docker daemon` | Engine stopped or unreachable | Locally, start Docker Desktop / `dockerd`; remotely, fix SSH, prefix and binary |
| `permission denied` (engine socket) | User without access to the engine | Locally, add the user to the engine group; remotely, the prefix must switch to the runtime owner |
| `docker: command not found` | The CLI is not on PATH | Install the CLI, or point `dockerPath` at the full executable path |
| `No such container` | Wrong name/ID or removed object | Use `docker_ps { all: true }` to discover the real name |
| `No such image` | Image removed | Use `docker_images` and pull the image beforehand |
| `port is already allocated` | Another container holds the port | Find it with `docker_ps` and stop it, or map a different port |
| `Conflict. The container name` | A container with that name already exists | Use `docker_ps` to find the existing one and stop/remove it first |
| `Timeout` / `context deadline exceeded` | Busy target or slow network | Check the container and host state; raise `timeoutMs` before retrying |
| `docker logs` returns nothing | Nothing written yet, or an unexpected log driver | Check state and start time with `docker_inspect` and raise `tail` |
| Output truncated above 4 MiB | Command too large | Narrow the scope (fewer lines, name filter) and try again |

## Development

At the suite root (`D:\Projetos\mcode-suite`):

```powershell
npm run typecheck          # tsc for the runtime and the four packages
npm test                   # compiles runtime + packages and runs the test suite
npm run build              # packages the plugins
npm run install:plugins    # installs into C:\Users\ECUNHA\.minimax\plugins
node scripts/run-tests.mjs docker   # the docker package only
node scripts/smoke-mcp.mjs docker   # initialize + tools/list of the package
```

Package suite state on 2026-11-30: 73 tests, 71 pass and 2 fail. Both failures come from the port: the tests still expect the old plugin-name string in the `docker_health` text, while the code already emits `Auto-verificação do Docker`.

## License

MIT
