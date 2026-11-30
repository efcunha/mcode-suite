# Guia de uso do dsh-docker

[Visão geral](../README.en.md) · [Registro de alterações](../CHANGELOG.md) · [Validação](VALIDATION.md)

## Confirmação e política never

execApproval e manageApproval permanecem habilitados por padrão. A política never do host rejeita as requisições que exigiriam uma pergunta; ela não concede todas as ações. Selecione uma política que permita perguntas ou desative explicitamente a porta de aprovação do plugin correspondente, caso o usuário opte por isso. docker_health informa a política efetiva e continua sondando o daemon.

## Melhorias atuais

Prefira docker_exec com container="web" e argv=["printf","%s","a b"]. Forneça exatamente um entre command ou argv. O host não faz expansão de variáveis, pipes nem substituição de comandos. Chamadas explícitas de shell no contêiner, como ["sh","-c","..."], continuam exigindo aprovação.

## Instalação no DSH

O plugin é distribuído como pacote npm e pode ser instalado no perfil **desktop** (aplicativo local) ou no
perfil **web** (DSH web) do DSH.

**Perfil desktop:**

```bash
dsh plugin --profile desktop add @stardustlc/dsh-docker
```

**Perfil web:**

```bash
dsh plugin --profile web add @stardustlc/dsh-docker
```

Pelo painel, o caminho equivalente é **Plugins → Adicionar plugin**, informando o nome do pacote. Depois de
instalar, **reinicie o DSH**: a composição do perfil é montada no boot.

Requisito do host: DSH `>=0.2.2-rc.3`.

Requer Docker instalado localmente (`docker version` deve funcionar); use `dockerPath` quando ele não estiver no PATH.

### Versão do npm × versão deste repositório

O comando acima instala a **última versão publicada no npm**, que pode ser **anterior** ao código deste
repositório — confira `npm view @stardustlc/dsh-docker version` e compare com a `version` do `package.json` deste pacote.
Para rodar exatamente o código daqui, instale a pasta local por `link:`, que cria um link simbólico para a
pasta e carrega o código de lá, sem recompilar e sem publicar:

```bash
dsh plugin --profile desktop add link:/caminho/absoluto/dsh-suite/packages/docker
dsh plugin --profile web    add link:/caminho/absoluto/dsh-suite/packages/docker
```

O guia completo da suíte (matriz de pacotes, instalação local, remoção, atualização e verificação) está em
[`docs/INSTALL.md`](https://github.com/efcunha/dsh-suite/blob/main/docs/INSTALL.md).

## Desinstalação

```bash
dsh plugin --profile web remove @stardustlc/dsh-docker
```

Depois, reinicie o serviço web. Para uma limpeza completa, remova também a entrada do plugin no `cordis.patch.yml` do seu profile, caso você a tenha sobrescrito.

## Configuração

```yaml
- id: docker
  name: '@stardustlc/dsh-docker'
  config:
    # dockerPath: C:\Program Files\Docker\Docker\resources\bin\docker.exe
    dockerPath: docker     # opcional; ou use a variável de ambiente DSH_DOCKER_PATH
    timeoutMs: 60000       # timeout por operação (padrão 60s, 5s - 10min)
    # graceMs: 15000       # período de tolerância antes de encerrar à força em timeout/cancelamento (padrão 15s, 1s - 2min)
    # execApproval: false  # desativa a porta de aprovação do docker_exec (padrão true)
    # manageApproval: false # desativa a aprovação de stop/restart/rm (padrão true; não recomendado)
```

## Ferramentas

| Ferramenta | Para que serve | Segurança |
| :-- | :-- | :-- |
| `docker_ps` | Listar contêineres (status/imagem/estado, com filtro) | — |
| `docker_images` | Listar imagens locais (repositório/tag/tamanho/criação, filtro só de imagens soltas) | — |
| `docker_logs` | Ver o final dos logs do contêiner (limite de linhas, acompanhamento curto) | — |
| `docker_inspect` | Detalhes do contêiner (imagem/estado/portas) | — |
| `docker_exec` | Executar um comando dentro de um contêiner | Porta de aprovação + validação do nome do contêiner |
| `docker_manage` | start / stop / restart / rm | Porta de aprovação para stop/restart/rm |
| `docker_health` | Verificar o daemon do Docker e as configurações de segurança | — |

### Exemplos

```text
docker_ps {}
docker_ps { all: true, name: web }
docker_images { dangling: true }
docker_logs { container: web, tail: 200 }
docker_inspect { container: web }
docker_exec { container: web, command: 'df -h' }
docker_manage { container: web, action: restart }
```

## Segurança

- **Sem concatenação de shell**: os argumentos são passados separadamente para a CLI do Docker, em vez de serem combinados em um comando de shell.
- **Portas de aprovação**: docker_exec e as ações stop/restart/rm de docker_manage perguntam antes; ambientes headless sem um canal de aprovação são negados
- **Validação do nome do contêiner**: apenas `[A-Za-z0-9][A-Za-z0-9_.:-]*` é aceito — sem injeção de argumentos
- **Limites de timeout**: 5s a 10min por operação; o modo de acompanhamento tem um limite extra de 30s
- **Limite de logs**: tail de 1 a 2000 linhas

## Desenvolvimento

```bash
pnpm install
pnpm test       # build + 53 testes
```

## Solução de problemas

Execute `docker_health` primeiro: ele verifica `docker version`, as portas de aprovação de exec/manage e as configurações de timeout, e cada verificação que falha traz o próximo passo.

| Sintoma | Causa comum | O que fazer |
| :-- | :-- | :-- |
| `Cannot connect to the Docker daemon` | O daemon não está rodando | Inicie o Docker Desktop / dockerd; no Windows use o backend WSL2 ou Hyper-V |
| `permission denied … docker.sock` | O usuário atual não está no grupo docker | Adicione o usuário ao grupo docker e entre novamente (Linux/macOS); no Windows execute o Docker Desktop como administrador |
| `docker: command not found` | O docker não está no PATH | Instale a CLI do Docker ou aponte `dockerPath` para o caminho completo do executável |
| `No such container` / `No such image` | Nome/ID errado, ou o objeto foi removido | Use `docker_ps all=true` / `docker_images` para encontrar o nome real |
| `port is already allocated` | Outro contêiner ocupa a porta | Encontre-o com `docker_ps` e pare-o, ou mapeie outra porta |
| `docker logs` não retorna nada | Ainda não há saída, ou o driver de log não é json-file | Verifique o estado e o horário de início com `docker_inspect` e depois aumente o `tail` |
| O comando estoura o tempo limite | Alvo ocupado ou rede lenta | Confirme o contêiner/o host e depois aumente o `timeoutMs` e tente de novo |

## Licença

MIT
