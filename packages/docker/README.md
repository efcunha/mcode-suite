**Português (BR)** · [English](README.en.md)

<p align="center">
  <img src="assets/cover.png" alt="Capa do plugin Docker" width="720">
</p>


# Docker

> **Inspecione containers e logs em modo somente leitura e só aplique mudanças depois da aprovação explícita do usuário.**

Plugin do **MiniMax Code** para gerenciamento de containers: lista containers e imagens, lê logs, inspeciona o estado, executa comandos dentro do container sob aprovação e controla o ciclo de vida (`start` / `stop` / `restart` / `rm`). No ambiente CloudPilot, fala com o runtime de containers do VPS por SSH.

**[Recursos](#recursos) · [Instalação](#instalação) · [Configuração](#configuração) · [Ambiente CloudPilot](#ambiente-cloudpilot) · [Aprovação](#aprovação-no-mcp) · [Como usar](#como-usar) · [Referência completa](docs/REFERENCE.pt-BR.md)**
<p align="center">
  <picture>
    <source media="(max-width: 700px) and (prefers-color-scheme: dark)" srcset="docs/assets/intro/workflow-ptbr-mobile-dark.svg">
    <source media="(max-width: 700px)" srcset="docs/assets/intro/workflow-ptbr-mobile-light.svg">
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/intro/workflow-ptbr-dark.svg">
    <img alt="Fluxo de uso do plugin Docker" src="docs/assets/intro/workflow-ptbr-light.svg" width="1200">
  </picture>
</p>



## Recursos

| Recurso | Descrição |
| :--- | :--- |
| **Inspeção somente leitura** | Consulte o estado de execução dos containers, a lista de imagens, o mapeamento de portas, o horário de inicialização e o autoteste de saúde do engine, sem risco de destruição |
| **Diagnóstico por logs** | Puxe os logs recentes de containers com falha ou encerrados e localize a causa do erro combinando com o código do workspace |
| **Execução controlada e gate de aprovação** | Comandos de diagnóstico dentro do container (`docker_exec`) e operações destrutivas de ciclo de vida (`stop` / `restart` / `rm`) passam por aprovação explícita do usuário; `start` é liberada direto |
| **Engine remoto por SSH** | Os mesmos comandos rodam em um engine de containers de outra máquina, sem tocar no Docker local |

## Instalação

O plugin é um **MiniMax Plugin local**: um pacote com manifesto, servidor MCP stdio (`mcode-docker`) e Skill de uso.

| | Caminho |
| :--- | :--- |
| Código-fonte | `D:\Projetos\mcode-suite\packages\docker` |
| Instalado em | `C:\Users\ECUNHA\.minimax\plugins\mcode-docker` |

Instalação a partir do build da suíte, na raiz de `D:\Projetos\mcode-suite`:

```powershell
npm run build
npm run install:plugins
```

- `npm run build` empacota os plugins em `plugins/`.
- `npm run install:plugins` copia cada pacote para `C:\Users\ECUNHA\.minimax\plugins\<nome-do-manifesto>`; a pasta do plugin leva o nome do manifesto (`mcode-docker`).

**Reinstalação depois de mexer no código:** rode os dois comandos de novo, na mesma ordem — o `install:plugins` substitui o conteúdo da pasta instalada.

Depois de instalar, o servidor MCP `mcode-docker` entra no catálogo de ferramentas da **sessão seguinte** do MiniMax Code.

## Configuração

A configuração fica em um **arquivo JSON do usuário**, fora do pacote do plugin, para que nenhuma credencial entre no repositório:

- `~/.mcode-suite/docker.json` (padrão; a pasta vem de `MCODESUITE_HOME`, quando definido);
- ou o caminho apontado por `MCODESUITE_DOCKER_CONFIG`.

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

Cada campo também pode vir do ambiente, com o prefixo `MCODESUITE_DOCKER_` (`MCODESUITE_DOCKER_PATH`, `MCODESUITE_DOCKER_REMOTE_HOST`, `MCODESUITE_DOCKER_REMOTE_USER`, `MCODESUITE_DOCKER_REMOTE_KEY`, `MCODESUITE_DOCKER_REMOTE_BINARY`, `MCODESUITE_DOCKER_REMOTE_COMMAND`, `MCODESUITE_DOCKER_SSH_PATH`). O valor do arquivo tem prioridade sobre a variável de ambiente.

> **Nesta máquina**, o `~/.mcode-suite/docker.json` instalado hoje traz `execApproval` e `manageApproval` como `false`, ou seja, o plugin **não pergunta** antes do `docker_exec` e das ações destrutivas. Para religar o gate, ponha os dois campos como `true` (o padrão do plugin) e reinicie a sessão.

## Ambiente CloudPilot

O runtime de containers do CloudPilot **não roda na máquina do agente**: ele fica no VPS `admin@86.48.21.112`, onde o engine é **Podman rootless** executado pelo usuário `deploy`. Esse runtime só aparece **dentro do `stackctl`**: o `docker` disponível no VPS é apenas um shim e o usuário `admin` não enxerga container nenhum.

Por isso o plugin fala com o VPS por SSH, com o prefixo `sudo -n stackctl shell --` e o binário `podman`, usando a chave `C:\Users\ECUNHA\.ssh\id_ed25519_contabo`:

```json
{
  "remote": true,
  "remoteHost": "admin@86.48.21.112",
  "remoteKeyPath": "C:\\Users\\ECUNHA\\.ssh\\id_ed25519_contabo",
  "remoteBinary": "podman",
  "remoteCommand": ["sudo", "-n", "stackctl", "shell", "--"]
}
```

O modo remoto existe porque o motor de containers é remoto e invisível para o usuário da sessão: sem ele, o plugin só encontraria o shim do VPS (ou nada). No modo remoto:

- `docker_ps`, `docker_images`, `docker_inspect`, `docker_logs`, `docker_exec` e `docker_manage` rodam no host remoto, via `ssh`; o gate de aprovação continua valendo.
- A saída do Podman é interpretada: o `--format json` do Podman devolve um **array**, com `Id` (não `ID`) e `Names` como lista; o tamanho das imagens vem em bytes e a data de criação em epoch Unix.
- Os logs do Podman saem no **stderr** do remoto, e não no stdout.

Use `docker_health` para conferir a conexão: ele valida a chave SSH, o destino e a versão do servidor remoto.

## Aprovação no MCP

`docker_exec` e as ações `stop`, `restart` e `rm` de `docker_manage` passam pelo gate de aprovação. A **primeira chamada** devolve `CONFIRMACAO NECESSARIA` com o motivo (container, comando ou ação) e **não executa nada**; o comando só roda quando o agente repete a mesma chamada com `confirm: true`, depois da confirmação do usuário.

- `start` é liberada direto.
- O gate só existe com `execApproval` e `manageApproval` ligados (ligados por padrão). Se a configuração os desligar, o plugin não pergunta.
- Se a política de aprovação da sessão for `never`, a chamada é **negada** (erro na chamada, nada executa) em vez de ficar esperando confirmação.

## Como usar

1. **Confirme o engine**: `docker_health` — ele verifica a conexão (local ou SSH), a política de aprovação e o tempo limite, e cada falha vem com o próximo passo.
2. **Localize o container com problema**: `docker_ps { all: true }` e `docker_logs { container: "web", tail: 200 }`.
3. **Aplique a mudança depois da aprovação**: quando for preciso rodar um comando dentro do container ou reiniciar/parar/remover um container, confirme o cartão de aprovação antes de liberar e confira os logs de novo.

### Exemplos de conversa

- **Diagnóstico somente leitura**: `Quais containers estão rodando ou caíram agora? Traga as últimas 100 linhas de log do container com erro e analise a causa. Não reinicie ainda.`
- **Conferência do ambiente**: `Verifique se a versão da imagem, o mapeamento de portas e a saúde dos containers de banco e cache batem com a configuração do projeto.`
- **Reinício com confirmação**: `Reinicie o container api-server (pergunte antes de executar) e depois veja os logs mais recentes para confirmar que não há erros.`

## O que saber antes de começar

- Sem configuração, o plugin usa o Docker local do `PATH`; o modo remoto só liga quando `remoteHost` está definido.
- No modo remoto, a chave SSH precisa existir no caminho configurado e o usuário remoto precisa executar o prefixo de `remoteCommand` sem senha interativa.
- O `argv` vai em array, sem shell: não há expansão de variável, pipe nem substituição de comando.

## Mais documentação

- [Guia de uso](docs/USAGE.md) · [Referência completa (pt-BR)](docs/REFERENCE.pt-BR.md) · [Full reference (en)](docs/REFERENCE.en.md) · [Registro de mudanças](CHANGELOG.md)

## Licença

[MIT](LICENSE)
