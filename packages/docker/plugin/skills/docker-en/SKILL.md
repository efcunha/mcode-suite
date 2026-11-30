---
name: docker-en
description: Use when the task involves Docker or Podman containers - listing containers and images, reading logs, inspecting a container, running a command inside one or managing the container lifecycle (start/stop/restart/rm). Also when the user mentions "container", "docker ps", "docker logs" or "podman". English version of the Docker plugin for MiniMax Code.
---

# Docker

Seven container tools, with the operating guarantees: shell-free arguments (argv
as an array), container-name validation, a timeout per operation and an approval
gate on the operations that change state.

## Before you start

1. Check the daemon with `docker_health`: it verifies the connection, the
   approval policy and the timeout configuration, and every failure comes with
   the next step.
2. If the configuration points to a remote host, use `docker_ps` normally: the
   command already goes over SSH.

## Tools

| Tool | Use |
| :-- | :-- |
| `docker_ps` | Lists containers (status, image, ports), with a name filter |
| `docker_images` | Lists local images, with a dangling filter |
| `docker_logs` | Reads the tail of the container log (`tail` from 1 to 2000 lines) |
| `docker_inspect` | Container details (image, state, ports) |
| `docker_exec` | Runs a command inside the container |
| `docker_manage` | `start`, `stop`, `restart`, `rm` |
| `docker_health` | Daemon and policy diagnostics |

## How to request approval

`docker_exec` and the `stop`, `restart` and `rm` actions of `docker_manage`
go through the host gate. When the call comes back with "CONFIRMACAO NECESSARIA":

1. show the user the reason returned (container, command or action) and **ask**;
2. only after an affirmative answer, call the same tool with `confirm: true`;
3. if the user declines, do not repeat the call.

The gate only exists with `execApproval` and `manageApproval` enabled (the
default). If the configuration turns them off, the plugin does not ask - and the
host policies still apply. In the CloudPilot environment, the container runtime
lives on the VPS: the command goes over SSH to `admin@86.48.21.112` and runs
`podman` via `sudo -n stackctl shell --`, using the key
`C:\Users\ECUNHA\.ssh\id_ed25519_contabo`.

## Best practices

- `docker_exec`: use `argv` (array) instead of `command` when the command has
  a space or a pipe. There is no variable expansion, pipe or command
  substitution.
  Example: `{ container: "web", argv: ["df", "-h"] }`.
- Discover the real name before acting: `docker_ps { all: true }` and
  `docker_images { dangling: true }`.
- If the operation runs out of time, raise `timeoutMs` in the plugin
  configuration instead of repeating the same call.

## Configuration

The configuration lives in `~/.mcode-suite/docker.json` (or the path pointed to
by `MCODESUITE_DOCKER_CONFIG`), with `dockerPath`, `timeoutMs`, `graceMs`,
`execApproval`, `manageApproval` and the `remote` block (`remoteHost`,
`remoteKeyPath`, `remoteBinary`, `remoteCommand`). SSH keys and passwords
never enter the plugin package.

If the configuration file is missing, the read tools work with the local Docker
on PATH; remote mode only turns on when `remoteHost` is set.
