# dsh-docker usage guide

[Overview](../README.en.md) · [Changelog](../CHANGELOG.md) · [Validation](VALIDATION.md)

## Confirmation and never policy

execApproval and manageApproval stay enabled by default. The host never policy rejects requests that require asking; it does not grant all actions. Select an asking policy, or explicitly disable the relevant plugin gate if the user chooses to do so. docker_health reports the effective policy and still probes the daemon.

## Current improvements

Prefer docker_exec with container="web" and argv=["printf","%s","a b"]. Supply exactly one of command or argv. The host performs no variable, pipe or command-substitution expansion. Explicit container shell calls such as ["sh","-c","..."] remain approval-gated.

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

Requires Docker installed locally (`docker version` should work); use `dockerPath` when it is not on PATH.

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

## Uninstall

```bash
dsh plugin --profile web remove @stardustlc/dsh-docker
```

Then restart the web service. To clean up fully, also remove the plugin entry from your profile `cordis.patch.yml` if you overrode it.

## Configuration

```yaml
- id: docker
  name: '@stardustlc/dsh-docker'
  config:
    # dockerPath: C:\Program Files\Docker\Docker\resources\bin\docker.exe
    dockerPath: docker     # optional; or use the DSH_DOCKER_PATH env var
    timeoutMs: 60000       # per-operation timeout (default 60s, 5s - 10min)
    # graceMs: 15000       # grace period before force-killing on timeout/cancel (default 15s, 1s - 2min)
    # execApproval: false  # disable the docker_exec approval gate (default true)
    # manageApproval: false # disable approval for stop/restart/rm (default true; not recommended)
```

## Tools

| Tool | Purpose | Safety |
| :-- | :-- | :-- |
| `docker_ps` | List containers (status/image/state, filterable) | — |
| `docker_images` | List local images (repository/tag/size/created, dangling-only filter) | — |
| `docker_logs` | Tail container logs (line clamp, short follow) | — |
| `docker_inspect` | Container details (image/state/ports) | — |
| `docker_exec` | Run a command inside a container | Approval gate + container-name validation |
| `docker_manage` | start / stop / restart / rm | Approval gate for stop/restart/rm |
| `docker_health` | Check Docker daemon and safety settings | — |

### Examples

```text
docker_ps {}
docker_ps { all: true, name: web }
docker_images { dangling: true }
docker_logs { container: web, tail: 200 }
docker_inspect { container: web }
docker_exec { container: web, command: 'df -h' }
docker_manage { container: web, action: restart }
```

## Safety

- **No shell concatenation**: arguments are passed separately to Docker CLI rather than combined into a shell command.
- **Approval gates**: docker_exec and docker_manage stop/restart/rm ask first; headless environments without an approval channel are denied
- **Container-name validation**: only `[A-Za-z0-9][A-Za-z0-9_.:-]*` accepted — no argument injection
- **Timeout clamps**: 5s - 10min per operation; follow mode capped at an extra 30s
- **Log clamping**: tail 1-2000 lines

## Development

```bash
pnpm install
pnpm test       # build + 53 tests
```

## Troubleshooting

Run `docker_health` first: it checks `docker version`, the exec/manage approval gates, and timeout settings, and each failing check carries the next step.

| Symptom | Usual cause | What to do |
| :-- | :-- | :-- |
| `Cannot connect to the Docker daemon` | Daemon not running | Start Docker Desktop / dockerd; on Windows use the WSL2 or Hyper-V backend |
| `permission denied … docker.sock` | Current user is not in the docker group | Add the user to the docker group and re-login (Linux/macOS); on Windows run Docker Desktop as administrator |
| `docker: command not found` | docker is not on PATH | Install the Docker CLI, or point `dockerPath` at the full executable path |
| `No such container` / `No such image` | Wrong name/ID, or the object was removed | Use `docker_ps all=true` / `docker_images` to find the real name |
| `port is already allocated` | Another container holds the port | Find it with `docker_ps` and stop it, or map a different port |
| `docker logs` returns nothing | No output yet, or a non-json-file logging driver | Check state and start time with `docker_inspect`, then raise `tail` |
| Command times out | Busy target or slow network | Verify the container/host, then raise `timeoutMs` and retry |

## License

MIT
