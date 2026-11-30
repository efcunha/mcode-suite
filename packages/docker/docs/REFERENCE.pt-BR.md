# Docker — referência completa
**Português (Brasil)** · [English](docs/REFERENCE.en.md)


> Referência técnica do plugin `mcode-docker` do MiniMax Code. A página de entrada ([README](../README.md)) trata de resultados, instalação e fluxos; aqui ficam os parâmetros, os limites, as regras de aprovação e o diagnóstico de erros.

[Guia de uso](USAGE.md) · [Full reference (en)](REFERENCE.en.md) · [Registro de mudanças](../CHANGELOG.md)

## O que o plugin faz

- Lista containers e imagens, lê logs e inspeciona o estado de um container.
- Executa comandos dentro do container sob aprovação do usuário.
- Controla o ciclo de vida (`start` / `stop` / `restart` / `rm`), com aprovação nas ações destrutivas.
- Fala com um engine local ou com um engine remoto por SSH.
- Entrega um autoteste (`docker_health`) que separa "engine acessível" de "aprovação disponível".

## Empacotamento

| Item | Valor |
| :--- | :--- |
| Nome do pacote (manifesto) | `mcode-docker` |
| Pasta instalada | `C:\Users\ECUNHA\.minimax\plugins\mcode-docker` |
| Código-fonte | `D:\Projetos\mcode-suite\packages\docker` |
| Servidor MCP | stdio, `node ./server.mjs`, timeout do cliente 120 s |
| Skill | `skills/docker/SKILL.md`, dentro do pacote |
| Configuração | `~/.mcode-suite/docker.json` ou `MCODESUITE_DOCKER_CONFIG` |

## Instalação e reinstalação

Na raiz da suíte (`D:\Projetos\mcode-suite`):

```powershell
npm run build
npm run install:plugins
```

O build empacota cada plugin em `plugins/`; a instalação copia o pacote para `C:\Users\ECUNHA\.minimax\plugins\<nome-do-manifesto>` (`mcode-docker`), apagando antes o conteúdo anterior da pasta. Depois de mexer no código, rode os dois comandos de novo — as ferramentas entram no catálogo da sessão seguinte.

## Configuração

### Local do arquivo

Ordem de resolução:

1. `MCODESUITE_DOCKER_CONFIG` — caminho de um arquivo JSON;
2. `~/.mcode-suite/docker.json` — a pasta vem de `MCODESUITE_HOME`, quando definido.

O arquivo é lido no start do servidor MCP. Se ele não existir, o plugin sobe sem configuração: as ferramentas de leitura funcionam com o Docker local do `PATH` e o modo remoto só liga quando `remoteHost` está definido. Uma configuração inválida é reportada no stderr do servidor e **não** derruba o plugin.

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

### Tabela de campos

| Campo | Tipo | Padrão | Validação | Efeito |
| :--- | :--- | :--- | :--- | :--- |
| `dockerPath` | string | `docker` | texto não vazio | Executável da CLI; ocupa o `argv[0]` no modo local e é ignorado no modo remoto |
| `timeoutMs` | number | `60000` | número maior que 0; ajustado para a faixa 5 000 – 600 000 ms | Tempo limite de cada operação |
| `graceMs` | number | `15000` | número maior que 0; ajustado para a faixa 1 000 – 120 000 ms | Tolerância antes do encerramento forçado em timeout ou cancelamento |
| `execApproval` | boolean | `true` | só `false` desliga | Porta de aprovação do `docker_exec` |
| `manageApproval` | boolean | `true` | só `false` desliga | Porta de aprovação de `stop`, `restart` e `rm` |
| `remote` | boolean | automático | `true` liga; `false` desliga mesmo com `remoteHost` informado | Modo remoto por SSH |
| `remoteHost` | string | — | obrigatório quando o modo remoto liga; aceita `usuario@host` | Destino do SSH |
| `remoteUser` | string | — | usado quando `remoteHost` não traz `@` | Usuário remoto |
| `remoteKeyPath` | string | — | `~` expandido; vazio usa a identidade padrão do `ssh` | Chave privada |
| `remotePort` | number | `22` | inteiro entre 1 e 65 535 | Porta do SSH |
| `remoteBinary` | string | `podman` | texto não vazio | Engine de containers remoto |
| `remoteCommand` | array de strings | `["sudo", "-n", "stackctl", "shell", "--"]` | array de strings não vazias | Prefixo do comando remoto |
| `remoteSshPath` | string | OpenSSH do sistema | texto não vazio | Caminho do cliente `ssh` |
| `remoteSshOptions` | array of strings | `[]` | strings não vazias | Opções extras do `ssh -o` |

### Variáveis de ambiente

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

| Situação | Recusa |
| :--- | :--- |
| Modo remoto ligado sem `remoteHost` | `Ao ativar o modo remoto é obrigatório configurar remoteHost (no formato admin@86.48.21.112, ou junto com remoteUser).` |
| `remoteCommand` que não é array de strings não vazias | `remoteCommand deve ser um array de strings não vazias.` |
| `remotePort` fora da faixa | `remotePort deve ser um inteiro entre 1 e 65535.` |
| `timeoutMs` não positivo ou não numérico | `timeoutMs deve ser um número maior que 0 (milissegundos).` |
| `graceMs` não positivo ou não numérico | `graceMs deve ser um número maior que 0 (milissegundos).` |
| Nome de container fora do padrão | `Nome/ID de contêiner inválido (precisa começar com letra ou dígito; depois pode conter _ . : -): <valor>` |

## Ferramentas

### `docker_ps`

Lista os containers com estado, imagem e portas.

| Parâmetro | Tipo | Obrigatório | Padrão | Descrição |
| :-- | :-- | :-- | :-- | :-- |
| `all` | boolean | não | `false` | Inclui os containers parados |
| `name` | string | não | — | Filtra por substring do nome do container |

Devolve `count`, `all` e `containers[]` (id, nome, imagem, status, estado).

```text
docker_ps {}
docker_ps { all: true, name: web }
```

### `docker_images`

Lista as imagens locais com repositório, tag, tamanho e data de criação.

| Parâmetro | Tipo | Obrigatório | Padrão | Descrição |
| :-- | :-- | :-- | :-- | :-- |
| `dangling` | boolean | não | `false` | Lista só as imagens sem tag referenciada |

Devolve `count`, `dangling` e `images[]` (repositório, tag, tamanho, data de criação).

```text
docker_images {}
docker_images { dangling: true }
```

### `docker_logs`

Mostra o final dos logs do container. No modo remoto, os logs do Podman chegam no stderr e são combinados com o stdout.

| Parâmetro | Tipo | Obrigatório | Padrão | Descrição |
| :-- | :-- | :-- | :-- | :-- |
| `container` | string | **sim** | — | Nome ou ID do container |
| `tail` | integer | não | `100` | Linhas de log, de 1 a 2000 |
| `follow` | boolean | não | `false` | Acompanha continuamente, com teto extra de 30 s |

Devolve `container`, `tail` e `text`.

```text
docker_logs { container: web, tail: 200 }
```

### `docker_inspect`

Mostra imagem, estado, horário de início e mapeamento de portas do container.

| Parâmetro | Tipo | Obrigatório | Padrão | Descrição |
| :-- | :-- | :-- | :-- | :-- |
| `container` | string | **sim** | — | Nome ou ID do container |

Devolve `container` e `info` (nome, imagem, estado, `running`, `startedAt`, portas).

```text
docker_inspect { container: web }
```

### `docker_exec`

Executa um comando dentro do container. É a única ferramenta de escrita de conteúdo e ela passa pelo gate de aprovação.

| Parâmetro | Tipo | Obrigatório | Padrão | Descrição |
| :-- | :-- | :-- | :-- | :-- |
| `container` | string | **sim** | — | Nome ou ID do container |
| `command` | string | condicional | — | Comando como texto, com aspas e escapes suportados |
| `argv` | array de strings | condicional | — | Argumentos exatos, de 1 a 128 itens e 32 768 caracteres no total |
| `confirm` | boolean | não | `false` | Só depois da confirmação do usuário |

Informe **exatamente um** entre `command` e `argv` — os dois juntos, ou nenhum, são recusados. Não há expansão de variável, pipe nem substituição de comando: para isso, chame o shell do container explicitamente (`argv: ["sh", "-c", "cat /etc/hosts"]`), e essa chamada continua exigindo aprovação.

Devolve `container`, `exitCode` e `stdout`.

```text
docker_exec { container: web, argv: ["df", "-h"] }
docker_exec { container: web, command: "df -h" }
```

### `docker_manage`

Controla o ciclo de vida do container.

| Parâmetro | Tipo | Obrigatório | Padrão | Descrição |
| :-- | :-- | :-- | :-- | :-- |
| `container` | string | **sim** | — | Nome ou ID do container |
| `action` | string | **sim** | — | `start`, `stop`, `restart` ou `rm` |
| `confirm` | boolean | não | `false` | Só depois da confirmação do usuário |

`start` é liberada direto; `stop`, `restart` e `rm` passam pelo gate. O `rm` força a remoção.

Devolve `container`, `action` e `output`.

```text
docker_manage { container: web, action: restart }
```

### `docker_health`

Autoteste: confere a conexão com o engine, a política de aprovação e os tempos limite. No modo remoto, valida também a chave SSH e o destino. Cada item que falha traz o próximo passo.

Sem parâmetros. Devolve `ok`, o identificador interno do plugin, `approvalPolicy` (`ask`, `never` ou `unknown`) e `checks[]`.

```text
docker_health {}
```

## Aprovação

O gate cobre `docker_exec` e as ações `stop`, `restart` e `rm` de `docker_manage`.

1. A **primeira chamada** devolve `CONFIRMACAO NECESSARIA — a operacao exige aprovacao do usuario.` com o motivo (container, comando ou ação) e **não executa nada**.
2. O agente mostra o motivo ao usuário e pergunta.
3. Com a confirmação, o agente repete a **mesma** chamada com `confirm: true`; aí o comando roda.

Detalhes:

- O gate só existe com `execApproval` e `manageApproval` ligados — o padrão do plugin. Com os dois desligados, o plugin não pergunta.
- Se a política de aprovação da sessão for `never`, a chamada é **negada** (erro na chamada, nada executa) em vez de esperar confirmação.
- Uma recusa do host que venha antes da pergunta continua valendo: a recusa não é revertida pelo gate do plugin.
- `docker_health` mostra a política efetiva e continua sondando o engine mesmo quando a política é `never`.

## Limites

| Limite | Valor |
| :-- | :-- |
| Tempo por operação | 5 s a 10 min (`timeoutMs`, padrão 60 s) |
| Modo `follow` | teto extra de 30 s, ou o `timeoutMs`, o que for menor |
| Orçamento do `docker_health` | 20 s, com sondagem do engine limitada a 15 s |
| Tolerância (`graceMs`) | 1 s a 2 min, padrão 15 s |
| Linhas de log | `tail` de 1 a 2000, padrão 100 |
| Argumentos do `exec` | 1 a 128 itens, 32 768 caracteres no total, sem NUL |
| Nome do container | `[A-Za-z0-9][A-Za-z0-9_.:-]*` |
| Saída coletada | 4 MiB por fluxo (stdout e stderr) |

## Modo remoto por SSH

O modo remoto liga quando `remote` é `true` ou quando `remoteHost` está informado (salvo `remote: false` explícito). Cada comando é reescrito como:

```text
ssh [-i <remoteKeyPath>] -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=8 [-p <remotePort>] [-o <remoteSshOptions>…] <host> "<remoteCommand>… <remoteBinary> <args…>"
```

No ambiente CloudPilot, isso vira:

```text
ssh -i C:\Users\ECUNHA\.ssh\id_ed25519_contabo -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=8 admin@86.48.21.112 "sudo -n stackctl shell -- podman ps --format json"
```

Regras:

- `dockerPath` é substituído por `remoteBinary`; os demais argumentos são preservados.
- A string do comando remoto é montada com escape POSIX de aspas simples; nada é reexpandido no host remoto.
- `-p` só entra quando `remotePort` é diferente de 22.
- `BatchMode=yes` impede prompt de senha; `ConnectTimeout=8` limita a espera da conexão.

### Particularidades do Podman

- O `--format json` do Podman devolve um **array**, com `Id` (não `ID`) e `Names` como lista; o tamanho das imagens vem em bytes e a data de criação em epoch Unix.
- Os logs do Podman saem no **stderr** do remoto; a ferramenta `docker_logs` combina stdout e stderr.

### Por que o modo remoto existe

No CloudPilot, o runtime de containers fica no VPS `admin@86.48.21.112`, com **Podman rootless** executado pelo usuário `deploy`. Esse runtime só aparece **dentro do `stackctl`**: o `docker` do VPS é apenas um shim e o usuário `admin` não enxerga container nenhum. Sem o modo remoto, o plugin não teria onde rodar os comandos; com ele, o `remoteCommand` (`sudo -n stackctl shell --`) troca para o contexto do `deploy` e o `remoteBinary` (`podman`) fala com o engine de verdade.

## Diagnóstico de erros

Cada falha traz a saída original do comando mais uma linha de causa provável e próximo passo.

| Sintoma | Causa provável | Próximo passo |
| :-- | :-- | :-- |
| `Permission denied (publickey` | Chave SSH incompatível | Verificar `remoteKeyPath` e o usuário de `remoteHost` |
| `Could not resolve hostname` / `node … is not known` | Host SSH inválido | Corrigir `remoteHost` |
| `Connection refused` / `No route to host` / `Operation timed out` | VPS fora do ar, firewall ou porta errada | Conferir o VPS, o firewall e `remotePort` |
| `sudo: … password is required` / `user is not in the sudoers` | O prefixo remoto pede senha | Usar `sudo -n` ou ajustar `remoteCommand` |
| `stackctl: not found` | O host remoto não tem `stackctl` | Ajustar `remoteCommand` para o prefixo real |
| `Cannot connect to the Docker daemon` | Engine inacessível | Local: iniciar o Docker Desktop / `dockerd`; remoto: conferir SSH, prefixo e binário |
| `permission denied` (socket do engine) | Usuário sem acesso ao engine | Local: entrar no grupo do engine; remoto: o prefixo precisa trocar para o dono do runtime |
| `command not found` / `ENOENT` | A CLI não está no PATH | Instalar a CLI ou apontar `dockerPath` |
| `No such container` | Nome/ID errado | `docker_ps { all: true }` para achar o nome real |
| `No such image` | Imagem removida | `docker_images` e baixar a imagem |
| `port is already allocated` | Outro container ocupa a porta | Achar com `docker_ps` e parar, ou mapear outra porta |
| `Conflict. The container name` | Nome já em uso | Parar/remover o container existente |
| `context deadline exceeded` / `timed out` | Alvo ocupado ou rede lenta | Conferir o estado do alvo e aumentar `timeoutMs` |
| Saída acima de 4 MiB | Comando grande demais | Reduzir o escopo e repetir |

## Licença

[MIT](../LICENSE)
