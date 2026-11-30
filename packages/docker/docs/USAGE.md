# Guia de uso do plugin Docker
**Português (Brasil)** · [English](docs/USAGE.en.md)


[Visão geral](../README.md) · [Referência completa](REFERENCE.pt-BR.md) · [Registro de mudanças](../CHANGELOG.md)

O plugin `mcode-docker` expõe sete ferramentas de container como um servidor MCP stdio do MiniMax Code. As ferramentas de leitura (`docker_ps`, `docker_images`, `docker_logs`, `docker_inspect`, `docker_health`) rodam sem aprovação; as que mexem no estado (`docker_exec` e as ações `stop`, `restart` e `rm` de `docker_manage`) passam pelo gate de aprovação.

## Como o plugin está instalado

| Item | Valor |
| :--- | :--- |
| Pacote no MiniMax Code | `mcode-docker` |
| Pasta instalada | `C:\Users\ECUNHA\.minimax\plugins\mcode-docker` |
| Código-fonte | `D:\Projetos\mcode-suite\packages\docker` |
| Servidor MCP | `mcode-docker` (stdio, comando `node ./server.mjs`) |
| Configuração | `~/.mcode-suite/docker.json` (ou `MCODESUITE_DOCKER_CONFIG`) |

## Instalação e reinstalação

Na raiz da suíte (`D:\Projetos\mcode-suite`):

```powershell
npm run build
npm run install:plugins
```

- `npm run build` empacota os plugins em `plugins/`.
- `npm run install:plugins` copia cada pacote empacotado para `C:\Users\ECUNHA\.minimax\plugins\<nome-do-manifesto>`. A pasta do plugin leva o nome do manifesto, ou seja, `mcode-docker`. O conteúdo anterior da pasta é apagado antes da cópia.

**Depois de mudar o código**, rode os dois comandos de novo: o build gera o pacote e a instalação substitui o servidor MCP em uso. As ferramentas só entram no catálogo da **sessão seguinte**.

## Desinstalação

Apague a pasta `C:\Users\ECUNHA\.minimax\plugins\mcode-docker`. Na sessão seguinte o MiniMax Code deixa de reconhecer o plugin e as ferramentas de container somem do catálogo.

## Configuração

### Onde fica o arquivo

A configuração é um **arquivo JSON do usuário**, fora do pacote do plugin — nenhuma credencial entra no repositório:

- `~/.mcode-suite/docker.json` (padrão; a pasta vem de `MCODESUITE_HOME`, quando definido);
- ou o caminho apontado por `MCODESUITE_DOCKER_CONFIG`.

Se o arquivo não existir, o plugin sobe sem configuração e usa o Docker local do `PATH`.

### Exemplo — ambiente CloudPilot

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

### Exemplo — engine local

```json
{
  "dockerPath": "docker",
  "timeoutMs": 60000,
  "graceMs": 15000,
  "execApproval": true,
  "manageApproval": true
}
```

### Campos aceitos

| Campo | Tipo | Padrão | Para que serve |
| :--- | :--- | :--- | :--- |
| `dockerPath` | string | `docker` | Caminho do executável da CLI; no modo remoto é ignorado (vale o `remoteBinary`) |
| `timeoutMs` | number | `60000` | Tempo limite por operação; limitado a 5 s – 10 min |
| `graceMs` | number | `15000` | Período de tolerância antes do encerramento forçado em timeout ou cancelamento; limitado a 1 s – 2 min |
| `execApproval` | boolean | `true` | Porta de aprovação do `docker_exec` |
| `manageApproval` | boolean | `true` | Porta de aprovação de `stop`, `restart` e `rm` |
| `remote` | boolean | automático | Liga o modo remoto; `remoteHost` informado já liga sozinho, a menos que `remote` seja `false` |
| `remoteHost` | string | — | Destino do SSH, no formato `admin@86.48.21.112` |
| `remoteUser` | string | — | Usuário remoto, usado quando `remoteHost` não traz `@` |
| `remoteKeyPath` | string | — | Caminho da chave privada SSH; `~` é expandido |
| `remotePort` | number | `22` | Porta do SSH (1 – 65535) |
| `remoteBinary` | string | `podman` | Engine de containers remoto |
| `remoteCommand` | array de strings | `["sudo", "-n", "stackctl", "shell", "--"]` | Prefixo do comando remoto |
| `remoteSshPath` | string | OpenSSH do sistema | Caminho do cliente `ssh` |
| `remoteSshOptions` | array de strings | `[]` | Opções extras do `ssh -o` |

### Variáveis de ambiente

Cada campo aceita um fallback por variável de ambiente, com o prefixo `MCODESUITE_DOCKER_`:

| Variável | Campo equivalente |
| :--- | :--- |
| `MCODESUITE_DOCKER_PATH` | `dockerPath` |
| `MCODESUITE_DOCKER_REMOTE_HOST` | `remoteHost` |
| `MCODESUITE_DOCKER_REMOTE_USER` | `remoteUser` |
| `MCODESUITE_DOCKER_REMOTE_KEY` | `remoteKeyPath` |
| `MCODESUITE_DOCKER_REMOTE_BINARY` | `remoteBinary` |
| `MCODESUITE_DOCKER_REMOTE_COMMAND` | `remoteCommand` (separado por espaços) |
| `MCODESUITE_DOCKER_SSH_PATH` | `remoteSshPath` |

O valor do arquivo tem prioridade sobre a variável de ambiente.

### Erros de configuração

O plugin **não sobe quebrado**: uma configuração inválida é reportada no stderr do servidor e o plugin sobe sem configuração. Os casos recusados na leitura são:

- `remote: true` (ou `remoteHost` informado) sem `remoteHost`;
- `remoteCommand` que não é um array de strings não vazias;
- `remotePort` fora do intervalo 1 – 65535;
- `timeoutMs` ou `graceMs` que não são números maiores que zero (os valores dentro da faixa são ajustados para o limite mais próximo).

## Aprovação

`docker_exec` e as ações `stop`, `restart` e `rm` de `docker_manage` passam pelo gate. A primeira chamada devolve:

```text
CONFIRMACAO NECESSARIA — a operacao exige aprovacao do usuario.

docker_exec precisa de confirmação: executar dentro do contêiner web: ["df","-h"]

Peca ao usuario para confirmar. Se ele confirmar, chame a mesma ferramenta de novo com confirm=true.
```

Nessa chamada **nada é executado**. Depois da confirmação do usuário, o agente repete a mesma chamada com `confirm: true` — e aí o comando roda.

- `start` não passa pelo gate.
- O gate só existe com `execApproval` e `manageApproval` ligados (ligados por padrão). Com os dois desligados, o plugin não pergunta.
- Se a política de aprovação da sessão for `never`, a chamada é negada (erro na chamada, nada executa) em vez de esperar confirmação.
- `docker_health` informa a política de aprovação efetiva e continua sondando o engine mesmo assim.

## Ferramentas

| Ferramenta | Para que serve | Parâmetros | Segurança |
| :-- | :-- | :-- | :-- |
| `docker_ps` | Listar containers (estado, imagem, portas) | `all`, `name` | — |
| `docker_images` | Listar imagens locais (repositório, tag, tamanho, criação) | `dangling` | — |
| `docker_logs` | Ver o final dos logs do container | `container`, `tail`, `follow` | Validação do nome do container |
| `docker_inspect` | Detalhes do container (imagem, estado, portas, início) | `container` | Validação do nome do container |
| `docker_exec` | Executar um comando dentro do container | `container`, `command` ou `argv`, `confirm` | Porta de aprovação + validação do nome |
| `docker_manage` | `start` / `stop` / `restart` / `rm` | `container`, `action`, `confirm` | Porta de aprovação em `stop`, `restart` e `rm` |
| `docker_health` | Verificar o engine, as portas de aprovação e os tempos limite | — | — |

### Detalhes por ferramenta

**`docker_ps`** — `all: true` inclui os containers parados; `name` filtra por substring do nome. Devolve a contagem e a lista (id, nome, imagem, status, estado).

**`docker_images`** — `dangling: true` lista só as imagens sem tag referenciada. Devolve a contagem e a lista (repositório, tag, tamanho, data de criação).

**`docker_logs`** — `container` é obrigatório; `tail` vai de 1 a 2000 linhas (padrão 100); `follow: true` acompanha continuamente, com limite extra de 30 s.

**`docker_inspect`** — devolve imagem, estado, horário de início e mapeamento de portas.

**`docker_exec`** — informe **exatamente um** entre `command` (string) e `argv` (array de strings). Não há expansão de variável, pipe nem substituição de comando: para isso, chame o shell do container explicitamente, por exemplo `argv: ["sh", "-c", "cat /etc/hosts"]` — e essa chamada continua exigindo aprovação.

**`docker_manage`** — `action` aceita `start`, `stop`, `restart` e `rm`; `rm` força a remoção.

**`docker_health`** — roda `docker version` (ou o equivalente remoto), mostra a política de aprovação e os tempos limite, e — no modo remoto — confere a chave SSH e o destino. Cada item que falha traz o próximo passo.

### Exemplos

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

## Segurança e limites

| Garantia | Regra |
| :-- | :-- |
| **Sem concatenação de shell** | Os argumentos vão em array (`argv`) para a CLI; só a string montada para o shell remoto recebe escape POSIX |
| **Portas de aprovação** | `docker_exec` e `stop`/`restart`/`rm` perguntam antes; sessões sem canal de aprovação são negadas |
| **Validação do nome do container** | Só é aceito `[A-Za-z0-9][A-Za-z0-9_.:-]*` — sem injeção de argumentos |
| **Limite de tempo** | 5 s a 10 min por operação; o modo `follow` tem um teto extra de 30 s; `docker_health` tem orçamento próprio de 20 s |
| **Período de tolerância** | `graceMs` de 1 s a 2 min antes do encerramento forçado em timeout ou cancelamento |
| **Limite de logs** | `tail` de 1 a 2000 linhas |
| **Limite do `exec`** | `argv` com 1 a 128 itens, total de até 32768 caracteres e sem NUL |
| **Limite de saída** | 4 MiB por fluxo (stdout e stderr); acima disso, o resultado é truncado e a chamada falha com aviso |

## Modo remoto por SSH

O modo remoto liga quando `remote` é `true` ou quando `remoteHost` está informado (salvo `remote: false` explícito). Nesse modo, cada comando local é reescrito como uma chamada SSH:

```text
ssh -i C:\Users\ECUNHA\.ssh\id_ed25519_contabo -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=8 admin@86.48.21.112 "sudo -n stackctl shell -- podman ps --format json"
```

- `BatchMode=yes` impede qualquer prompt de senha; `StrictHostKeyChecking=accept-new` aceita a chave do host na primeira conexão; `ConnectTimeout=8` limita a espera da conexão.
- `-p` só entra quando `remotePort` é diferente de 22; `remoteSshOptions` acrescenta opções extras de `ssh -o`.
- `dockerPath` é substituído por `remoteBinary`; o resto dos argumentos é preservado.

### Particularidades do Podman

- O `--format json` do Podman devolve um **array**, com `Id` (não `ID`) e `Names` como lista; o tamanho das imagens vem em bytes e a data de criação em epoch Unix. O plugin interpreta esses formatos.
- Os logs do Podman saem no **stderr** do remoto; a ferramenta `docker_logs` combina stdout e stderr.

### Ambiente CloudPilot

O runtime de containers do CloudPilot fica no VPS `admin@86.48.21.112`, com **Podman rootless** executado pelo usuário `deploy`. Esse runtime só aparece **dentro do `stackctl`**: o `docker` do VPS é apenas um shim e o usuário `admin` não enxerga container nenhum. Daí o prefixo `sudo -n stackctl shell --` com o binário `podman` e a chave `C:\Users\ECUNHA\.ssh\id_ed25519_contabo`.

## Diagnóstico de erros

Rode `docker_health` primeiro: ele verifica a conexão, as portas de aprovação e os tempos limite, e cada verificação que falha traz o próximo passo.

| Sintoma | Causa comum | O que fazer |
| :-- | :-- | :-- |
| `Permission denied (publickey` | Chave SSH errada ou usuário sem par | Confira `remoteKeyPath` e se o usuário de `remoteHost` corresponde a essa chave |
| `Could not resolve hostname` | `remoteHost` com nome inválido | Corrija o host na configuração |
| `Connection refused` / `Operation timed out` | VPS fora do ar, firewall ou porta errada | Confirme o VPS, libere a porta SSH e confira `remotePort` |
| `sudo: a password is required` | O prefixo remoto pede senha | Use `sudo -n` no `remoteCommand` ou ajuste o prefixo |
| `stackctl: not found` | O host remoto não tem `stackctl` | Ajuste o `remoteCommand` para o prefixo real do daemon |
| `Cannot connect to the Docker daemon` | Engine parado ou inacessível | No modo local, inicie o Docker Desktop / `dockerd`; no remoto, ajuste SSH, prefixo e binário |
| `permission denied` (socket do engine) | Usuário sem acesso ao engine | Local: adicione o usuário ao grupo do engine; remoto: o prefixo precisa trocar para o usuário dono do runtime |
| `docker: command not found` | A CLI não está no PATH | Instale a CLI ou aponte `dockerPath` para o caminho completo do executável |
| `No such container` | Nome/ID errado ou objeto removido | Use `docker_ps { all: true }` para descobrir o nome real |
| `No such image` | Imagem removida | Use `docker_images` e baixe a imagem antes |
| `port is already allocated` | Outro container ocupa a porta | Ache-o com `docker_ps` e pare-o, ou mapeie outra porta |
| `Conflict. The container name` | Já existe um container com esse nome | Use `docker_ps` para achar o existente e parar/remover antes |
| `Timeout` / `context deadline exceeded` | Alvo ocupado ou rede lenta | Confirme o estado do container e do host; aumente `timeoutMs` antes de repetir |
| `docker logs` sem saída | Nada foi gravado ainda, ou o driver de log não é o esperado | Veja o estado e o horário de início com `docker_inspect` e aumente o `tail` |
| Saída truncada acima de 4 MiB | Comando grande demais | Reduza o escopo (menos linhas, filtro de nome) e tente de novo |

## Desenvolvimento

Na raiz da suíte (`D:\Projetos\mcode-suite`):

```powershell
npm run typecheck          # tsc do runtime e dos quatro pacotes
npm test                   # compila runtime + pacotes e roda a suite de testes
npm run build              # empacota os plugins
npm run install:plugins    # instala em C:\Users\ECUNHA\.minimax\plugins
node scripts/run-tests.mjs docker   # so o pacote docker
node scripts/smoke-mcp.mjs docker   # initialize + tools/list do pacote
```

Estado da suíte do pacote em 2026-11-30: 73 testes, 71 passam e 2 falham. As duas falhas são herdadas da porta: os testes ainda esperam a string antiga do nome do plugin no texto do `docker_health`, enquanto o código já emite `Auto-verificação do Docker`.

## Licença

MIT
