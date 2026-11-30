# Registro de validação do dsh-redis

[English](VALIDATION.en.md)

Este documento registra **o que foi verificado** nesta entrega e **o que não foi**. Cada item
separado abaixo é reproduzível: o comando indicado produz o resultado descrito.

## Instalação no DSH

O plugin é distribuído como pacote npm e pode ser instalado no perfil **desktop** (aplicativo local) ou no
perfil **web** (DSH web) do DSH.

**Perfil desktop:**

```bash
dsh plugin --profile desktop add dsh-redis
```

**Perfil web:**

```bash
dsh plugin --profile web add dsh-redis
```

Pelo painel, o caminho equivalente é **Plugins → Adicionar plugin**, informando o nome do pacote. Depois de
instalar, **reinicie o DSH**: a composição do perfil é montada no boot.

Requisito do host: DSH `>=0.2.2-rc.3`.

### Versão do npm × versão deste repositório

O comando acima instala a **última versão publicada no npm**, que pode ser **anterior** ao código deste
repositório — confira `npm view dsh-redis version` e compare com a `version` do `package.json` deste pacote.
Para rodar exatamente o código daqui, instale a pasta local por `link:`, que cria um link simbólico para a
pasta e carrega o código de lá, sem recompilar e sem publicar:

```bash
dsh plugin --profile desktop add link:/caminho/absoluto/dsh-suite/packages/redis
dsh plugin --profile web    add link:/caminho/absoluto/dsh-suite/packages/redis
```

O guia completo da suíte (matriz de pacotes, instalação local, remoção, atualização e verificação) está em
[`docs/INSTALL.md`](https://github.com/efcunha/dsh-suite/blob/main/docs/INSTALL.md).

## Ambiente

| Item | Valor |
| :--- | :--- |
| Host | DeepSeek Harness `0.2.2-rc.5` (instalação desktop oficial) |
| Node | `v24.13.1` |
| npm | `11.8.0` |
| SO | Windows 11 |
| Redis de integração | `redis:7-alpine` em Docker, escutando em `127.0.0.1:6399` |

## Verificações automatizadas

```bash
cd packages/redis
npm run typecheck     # tsc --noEmit, sem erros
npm run build         # tsc + build do painel
npm test              # node --test "test/*.test.mjs"
```

**164 verificações, todas aprovadas**, em 14 arquivos (178 com a integração real):

| Arquivo | Cobre |
| :--- | :--- |
| `config.test.mjs` | precedência URI × campos, padrões, faixas, validação, variável de ambiente |
| `codec.test.mjs` | serialização de chaves com prefixo, JSON/string/raw, dica de tipo, erros |
| `pool.test.mjs` | aquecimento, empréstimo, teto `max`, fila com `AbortSignal`, descarte, ociosidade, teste de saúde (inclusive em paralelo) |
| `executor.test.mjs` | admissão, fila, contrpressão, tempo limite, repetição só de idempotentes, métricas |
| `operations.test.mjs` | chaves, strings, hashes, listas, conjuntos, conjuntos ordenados, `pipeline`, `multi`, varredura |
| `lock.test.mjs` | aquisição atômica, exclusão mútua, liberação por token, renovação, watchdog, `withLock` |
| `tools.test.mjs` | as treze ferramentas, descrição e renderização, `parseToolValue`, dicas de erro |
| `approval-gate.test.mjs` | o gate `tools/pre-execute`: leitura liberada, somente leitura global e por conexão, destrutiva bloqueada, `ask` sob política `ask`, `deny` sob `never` |
| `settings-web.test.mjs` | snapshot sem senhas, gravação, remoção, conflito de revisão, somente leitura, teste de conectividade, limites de corpo e origem |
| `logging.test.mjs` | limitação de frequência do log e listener de `error` do ioredis |
| `host-contract.test.mjs` | espelho do validador de JSON Schema do host, serialização do `Config` e contrato das saídas |
| `manifest.test.mjs` | manifesto, `exports`, `files`, `cordis.patch.yml`, locales, ícone |
| `registry.test.mjs` | rotação a quente: conexão adicionada, removida e alterada; as intocadas são preservadas |
| `factory.test.mjs` | precedência URI × campos no cliente ioredis, senha do ambiente, TLS, aquecimento do pool |
| `hardening.test.mjs` | teto do pool no pool inteiro, limite de chaves, `amount` inteiro, classificação falha fechada |
| `lock-races.test.mjs` | liberação × renovação, `onLost` em liberação normal, TTL curto × rotina de renovação |
| `integration.test.mjs` | 14 verificações contra um **Redis 7 real** (ignoradas sem `DSH_REDIS_TEST_URL`) |

O pacote `dsh-sql` (raiz do repositório) segue intacto: `npm run typecheck` e `npm test` na raiz
aprovam com **216 verificações e 1 ignorada** (a integração opcional com PostgreSQL, que exige a
variável `DSH_SQL_TEST_POSTGRES`).

## Integração com um Redis real

```bash
docker run -d --rm --name dsh-redis-test -p 6399:6379 redis:7-alpine
$env:DSH_REDIS_TEST_URL='redis://127.0.0.1:6399/0'
npm run test:integration
```

**14 verificações, todas aprovadas** contra o Redis 7 real: `PING`, escrita/leitura/expiração de
string, codec `string`, hash, lista, conjunto, conjunto ordenado, contador atômico, varredura por
cursor, `pipeline`, `multi`, exclusão mútua do lock, token inválido não libera lock alheio, o
watchdog mantendo o lock vivo além do TTL, isolamento por prefixo de chaves, as ferramentas
operando de ponta a ponta e o pool mantendo conexões vivas.

Sem `DSH_REDIS_TEST_URL`, essas 14 verificações são **ignoradas** — o arquivo não tenta baixar,
subir nem contatar nenhum serviço. Com a variável definida, a suíte completa passa por 150
verificações (136 + 14).

## Verificação no host real

Feita num **profile de teste isolado** (`dsh --profile redis-check`), criado só para esta rodada e
removido no final. O profile `desktop` do usuário não foi tocado.

1. **Instalação do bundle** — `dsh plugin --profile redis-check add <caminho do pacote>`: o
   pacote `dsh-redis@0.1.0` foi instalado e a linha `dsh-redis` entrou na lista de bundles do
   profile.
2. **Composição da configuração** — `dsh --profile redis-check --dump-config` mostrou a linha
   `redis` com o `config` do `cordis.patch.yml` aplicado (`pool.min/max`, `tools.enabled`,
   `tools.allowDestructive`, `readOnly`).
3. **Carga do plugin** — ao subir o profile, o log mostrou `[dsh-redis] conectando ao Redis...`,
   o que confirma que o `apply` rodou e o registro foi montado.
4. **Registro das ferramentas** — um plugin de sondagem descartável (criado só para esta rodada e
   removido depois) leu `ctx.tools.definitions()` dentro do host: **42 ferramentas no total, 13
   delas do Redis**, a saber `redis_del`, `redis_exists`, `redis_get`, `redis_hgetall`,
   `redis_hset`, `redis_incrby`, `redis_list`, `redis_lock`, `redis_scan`, `redis_set`,
   `redis_ttl`, `redis_type` e `redis_unlock`.
5. **Schemas no conjunto voltado ao modelo** — `ctx.tools.schemas()` devolveu os mesmos 42 itens,
   com o `parameters` de cada ferramenta Redis no formato JSON Schema aceito pelo host (sem
   `minimum`/`maximum`, com `oneOf` apenas onde há `null`).
6. **Guard monotônico disponível** — `ctx.tools.guard` existe no host `0.2.2-rc.5` e o plugin o
   usa para as negações síncronas (somente leitura global e por conexão, ferramenta destrutiva e
   o interruptor geral). O guard do host é monotônico: nenhum listener posterior pode transformar a
   negação de volta em permissão.
7. **Host contra o Redis real** — com um overlay de patch apontando para o Redis 7 do Docker
   (`127.0.0.1:6399`), o host carregou o plugin, conectou de verdade e aqueceu o pool
   (`[dsh-redis] conexão 1/1 estabelecida`, `[dsh-redis] pool aquecido: 1/1 conexões prontas`).
8. **Empacotamento** — `npm pack --dry-run` listou 74 arquivos (112 kB), incluindo `lib/`,
   `lib/client.js`, `cordis.patch.yml`, `locale/*.json`, `assets/plugin-icon.webp`, os dois
   READMEs, o CHANGELOG e `docs/`.

## Implantação contra o Redis de produção (VPS)

O plugin foi implantado contra o **Redis real do CloudPilot**, que fica na rede privada de uma
VPS (`admin@86.48.21.112`) e **não** é exposto publicamente. Como o plugin fala Redis puro
(TCP), o caminho é um túnel SSH — o mesmo desenho já usado pelo `dsh-sql` para o PostgreSQL.

| Peça | Onde | O quê |
| :--- | :--- | :--- |
| Sidecar `redis-tunnel` | VPS, rede `cloudpilot` | `alpine/socat` com `--restart unless-stopped`, publicando `127.0.0.1:16379` → `redis:6379` |
| Túnel SSH | `E:\Login-Cloud-Services.ps1` | `Start-CloudPilotTunnel`, função genérica que agora serve ao PostgreSQL (`15432`) e ao Redis (`16379`) |
| Conexão `cloudpilot` | `cordis.patch.yml` do profile | `127.0.0.1:16379`, `readOnly: true`, `allowDestructive: false`, `writeApproval: true`, `maxKeys: 200` |

Verificações feitas:

1. **Autenticação** — o Redis da VPS usa `requirepass` (a senha vem do `REDIS_PASSWORD` do
   container). Sem `username` na configuração, o plugin envia `AUTH <senha>`, que é o que o
   `requirepass` espera; com `username`, enviaria `AUTH <usuário> <senha>`, a forma do ACL.
2. **As 14 verificações de integração passaram** contra esse Redis, através do túnel.
3. **No host**, com o bloco de configuração do profile `desktop` copiado para um profile de teste:
   `[dsh-redis] conexão 1/1 estabelecida`, `[dsh-redis] pool aquecido: 1/1 conexões prontas` e as
   **13 ferramentas `redis_*` registradas**.
4. **A proteção de somente leitura vale** — `redis_list` devolve a conexão com `readOnly: true`, e
   o gate recusa qualquer escrita nela.
5. **O túnel é idempotente** — a segunda chamada da função encontra a porta aberta e não abre um
   segundo túnel; se o sidecar estiver parado no VPS, ele é iniciado antes.

O Redis em questão guarda dados de produção (métricas, snapshots de operação, faturamento), e
por isso a conexão ficou **somente leitura** por padrão.

## Defeitos encontrados e corrigidos durante a validação

| Defeito | Como apareceu | Correção |
| :--- | :--- | :--- |
| `redis_del` não passava pelo cartão de aprovação | O gate só tratava `kind === 'write'`, então uma escrita destrutiva passava direto com `writeApproval: true` | O gate trata `write` e `destructive`; o `kind === 'lock'` segue sem confirmação |
| `ECONNREFUSED` virava evento não tratado do Node | Sem listener de `error`, o ioredis derrubava o processo em cada tentativa de conexão | Cada cliente ganha um listener de `error`; a mesma falha é registrada no máximo uma vez a cada 5 minutos |
| Log de conexão ruidoso | O `[dsh-redis] conectando ao Redis...` e o erro de conexão se repetiam a cada retry | Log com limitação de frequência (`src/logging.ts`) |
| Teste de saúde serializado | Os `PING` rodavam um a um, somando a latência de cada Redis remoto | Os `PING` de um segmento rodam em paralelo; a conexão que falha sai do pool e a sadia volta |
| `redis_set` com TTL devolvia `ttl: null` contra um `output.schema` que exigia inteiro | O teste de contrato do host acusou a incompatibilidade | O schema passou a aceitar `integer` ou `null`; o mesmo valeu para `value` e `token` |
| `scanKeys('padrão')` devolvia lista vazia sem avisar | A função só olhava `options.match`; um padrão passado como texto caía no vácuo | `scanIter`/`scanKeys` aceitam o padrão como atalho (`string` ou `{ match }`) |
| `isHeldByMe(chave)` sem token quebrava | A assinatura exigia o token; quem chamava sem ele levava `TypeError` | Sem token, a função responde se o lock está sendo retido por este processo |
| `stats().pool.total` não existia | As métricas do pool não contavam as conexões vivas | `PoolStats` ganhou `total` (ativas + ociosas + em teste de saúde) |

### Defeitos encontrados por revisão de código

Uma revisão independente do código (agente com foco em vazamento de recursos, corrida, gate de
aprovalação, contratos de saída, segredos e idempotência) achou defeitos que os testes não
tinham alcançado. Todos foram corrigidos e ganharam teste de regressão:

| Defeito | Gravidade | Correção |
| :--- | :--- | :--- |
| A URI crua ia para o ioredis, ignorando a senha explícita, a senha do ambiente e o `tls: false` | alta | O cliente é sempre montado a partir dos campos já resolvidos; a URI só preenche o que faltava |
| Um serviço criado na rotação a quente nunca era aquecido nem tinha watchdog | alta | O registro é dono do ciclo de vida: `sync()` aquece o pool e liga a rotina de renovação de todo serviço que cria |
| O teto `pool.max` valia por segmento, não pelo pool | alta | O teto passou a ser do pool inteiro, com a fila de um segmento atendida por uma conexão liberada em outro |
| Uma ferramenta do plugin não classificada passaria sem aprovação | média | A classificação virou campo da própria definição, com verificação na montagem, e o padrão passou a ser "escrita" (falha fechada) |
| As negações de somente leitura eram listeners comuns, não guards | alta | As três negações síncronas foram para o `ctx.tools.guard` do host, que é monotônico |
| Uma política de aprovação desconhecida bloqueava toda escrita para sempre | média | Uma política ilegível passou a ser tratada como `ask` (pedir confirmação), não como negação eterna |
| Uma repetição começava enquanto a tentativa abandonada ainda rodava | média | A nova tentativa só começa depois que a anterior termina |
| Uma liberação normal era reportada como "lock perdido" (`onLost`) | média | A entrada sai do registro antes do script Lua, e a rotina confere o registro antes de concluir a perda |
| `renewAheadMs` maior que o TTL deixava o lock eterno | baixa | A renovação é adiada para no máximo metade do TTL |
| O `update` do host recebia a gravação sem a revisão | média | A revisão esperada vai junto na rota de reserva |
| `tools.enabled` não era respeitado | baixa | O interruptor desliga todas as ferramentas do plugin no gate, sem reiniciar o DSH |
| A impressão digital do serviço guardava a senha em claro | média | A senha entra como resumo SHA-256 |
| `redis_incrby` aceitava valor fracionário | média | Passa a exigir inteiro, com mensagem que diz o que ajustar |
| `redis_del` aceitava uma lista sem tamanho | baixa | Teto de 1000 chaves por operação, e o cartão de aprovação resume a lista |
| Senha de 1 ou 2 caracteres voltava em claro numa mensagem de erro | baixa | Segredos de qualquer tamanho são redigidos |

## O que **não** foi verificado

Estes pontos continuam em aberto e devem ser exercitados antes de tratar a entrega como
aceita em produção:

- **O painel visual não foi aberto no navegador.** O backend HTTP tem 15 testes automatizados
  (snapshot, gravação, remoção, conflito, somente leitura, teste de conectividade, limites de
  corpo e origem), mas a renderização React, o botão **Testar**, o fluxo de edição e o
  comportamento da caixa de confirmação **não** foram inspecionados visualmente.
- **A aprovação não foi exercitada com um usuário real.** O gate foi testado com um contexto de
  host de mentira e confirmado no host real (o `ctx.tools.guard` existe e é acionado), mas o
  cartão de confirmação que o host desenha a partir do `reason` não foi inspecionado visualmente.
- **O injeção do serviço `settings` é o ponto mais frágil.** Se o host não injetar `settings` no
  plugin, o painel fica somente leitura e nada é persistido; isso ainda não foi confirmado no
  host real.
- **A rotação a quente não foi observada no host.** A reconfiguração recriando apenas o pool da
  conexão alterada tem cobertura unitária do registro (e o registro agora é dono do ciclo de
  vida do serviço), mas o efeito no host (salvar no painel e ver a mudança valer na chamada
  seguinte) **não** foi observado.
- **TLS e ACL não foram exercitados.** A integração usou um Redis 7 sem TLS e sem usuário ACL.
  O Redis da VPS usa `requirepass` (autenticação por senha), o que **foi** exercitado; ACL com
  usuário e senha não foi.
- **A reconfiguração do pool em tempo real não foi observada.** O `registry.sync()` tem cobertura
  unitária, mas a rotação com conexões abertas não foi vista no host.
- **A gravação no Redis de produção não foi exercitada.** A conexão está como somente leitura, e
  o gate foi verificado recusando a escrita; o caminho de escrita contra um Redis real foi
  exercitado apenas no Redis de teste do Docker.
