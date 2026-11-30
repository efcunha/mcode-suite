---
name: docker
description: Use quando a tarefa envolver containers Docker ou Podman - listar containers e imagens, ler logs, inspecionar um container, executar um comando dentro dele ou gerenciar o ciclo de vida (start/stop/restart/rm). Tambem quando o usuario falar em "container", "docker ps", "docker logs" ou "podman".
---

# Docker

Sete ferramentas de container, com as garantias de operacao:
argumentos sem shell (argv em array), validacao de nome de container, timeout por
operacao e porta de aprovacao nas operacoes que mexem no estado.

## Antes de comecar

1. Verifique o daemon com `docker_health`: ele confere a conexao, a politica de
   aprovacao e a configuracao de timeout, e cada falha vem com o proximo passo.
2. Se a configuracao apontar para um host remoto, use `docker_ps` normalmente: o
   comando ja vai por SSH.

## Ferramentas

| Ferramenta | Uso |
| :-- | :-- |
| `docker_ps` | Lista containers (status, imagem, portas), com filtro por nome |
| `docker_images` | Lista imagens locais, com filtro por imagem solta |
| `docker_logs` | Le o fim do log do container (`tail` de 1 a 2000 linhas) |
| `docker_inspect` | Detalhes do container (imagem, estado, portas) |
| `docker_exec` | Executa um comando dentro do container |
| `docker_manage` | `start`, `stop`, `restart`, `rm` |
| `docker_health` | Diagnostico do daemon e das politicas |

## Como pedir aprovacao

`docker_exec` e as acoes `stop`, `restart` e `rm` de `docker_manage` passam pelo
gate do host. Quando a chamada voltar com "CONFIRMACAO NECESSARIA":

1. mostre ao usuario o motivo devolvido (container, comando ou acao) e **pergunte**;
2. so depois da resposta afirmativa, chame a mesma ferramenta com `confirm: true`;
3. se o usuario recusar, nao repita a chamada.

O gate so existe com `execApproval` e `manageApproval` ligados (padrao). Se a configuracao
os desligar, o plugin nao pergunta - e as politicas do host continuam valendo. No ambiente
CloudPilot, o runtime de containers fica no VPS: o comando vai por SSH para
`admin@86.48.21.112` e roda `podman` via `sudo -n stackctl shell --`.

## Boas praticas

- `docker_exec`: use `argv` (array) em vez de `command` quando o comando tiver
  espaco ou pipe. Nao ha expansao de variavel, pipe nem substituicao de comando.
  Exemplo: `{ container: "web", argv: ["df", "-h"] }`.
- Descubra o nome real antes de agir: `docker_ps { all: true }` e
  `docker_images { dangling: true }`.
- Se a operacao estourar o tempo, aumente `timeoutMs` na configuracao do plugin em
  vez de repetir a mesma chamada.

## Configuracao

A configuracao fica em `~/.mcode-suite/docker.json` (ou no caminho apontado por
`MCODESUITE_DOCKER_CONFIG`), com `dockerPath`, `timeoutMs`, `graceMs`,
`execApproval`, `manageApproval` e o bloco `remote` (`remoteHost`,
`remoteKeyPath`, `remoteBinary`, `remoteCommand`). As chaves SSH e as senhas
nao entram no pacote do plugin.

Se a configuracao faltar, as ferramentas de leitura funcionam com o Docker local do
PATH; o modo remoto so liga quando `remoteHost` esta definido.
