# Referência completa — mcode-redis
**Português (Brasil)** · [English](docs/REFERENCE.en.md)


- [Instalação no MiniMax Code](#instalação-no-minimax-code)
- [1. Superfície da ferramenta](#1-superfície-da-ferramenta)
- [2. Configuração](#2-configuração)
- [3. Variáveis de ambiente](#3-variáveis-de-ambiente)
- [4. Comportamento no MCP](#4-comportamento-no-mcp)
- [5. API do núcleo](#5-api-do-núcleo)
- [6. Arquitetura](#6-arquitetura)

## Instalação no MiniMax Code

O plugin é empacotado a partir da suíte `mcode-suite` e copiado para a pasta de plugins do
MiniMax Code. Na raiz da suíte (`D:\Projetos\mcode-suite`):

```bash
npm run build             # empacota plugins/<pacote>/ (manifesto + server.mjs)
npm run install:plugins   # copia para C:\Users\ECUNHA\.minimax\plugins
```

O pacote instalado é `C:\Users\ECUNHA\.minimax\plugins\mcode-redis`; o nome vem de
`packages/redis/plugin/.minimax-plugin/plugin.json`. O código-fonte fica em
`D:\Projetos\mcode-suite\packages\redis`.

O manifesto declara uma Skill (`skills/redis/SKILL.md`) e um servidor MCP stdio
(`node ./server.mjs`, timeout de 120 s). Depois da instalação, o Desktop reconhece o plugin e
os servidores MCP entram no catálogo de ferramentas da sessão seguinte.

## 1. Superfície da ferramenta

As treze ferramentas se dividem em quatro categorias, que determinam o gate de aprovação:

| Categoria | Ferramentas | Efeito |
| :--- | :--- | :--- |
| Leitura | `redis_list`, `redis_get`, `redis_scan`, `redis_exists`, `redis_ttl`, `redis_type`, `redis_hgetall` | Não alteram o Redis e nunca pedem confirmação |
| Escrita | `redis_set`, `redis_hset`, `redis_incrby` | Alteram dados e pedem confirmação quando `writeApproval` está ligado |
| Destrutiva | `redis_del` | Apaga chaves e só é liberada com `tools.allowDestructive` ligado |
| Lock | `redis_lock`, `redis_unlock` | Primitivas de coordenação com TTL; seguem o modo somente leitura, mas não pedem confirmação |

Todas as ferramentas de escrita, a destrutiva e as de lock recebem, no schema MCP, o parâmetro
booleano `confirm` (padrão `false`). As de leitura não o recebem.

### `redis_list`

| Parâmetro | Tipo | Obrigatório | Descrição |
| :--- | :--- | :--- | :--- |
| — | — | — | Lista as conexões e testa cada uma |

**Resposta**: `{ connections: [{ name, target, keyPrefix, readOnly, tls, ok, error, durationMs }], readOnly, writeApproval, allowDestructive, maxKeys, pool, executor, implicitLocalDefault? }`

`target` é `host:porta/banco`. `implicitLocalDefault` aparece quando nenhuma conexão foi
configurada e o fallback local `127.0.0.1:6379/0` está em uso.

### `redis_get`

| Parâmetro | Tipo | Obrigatório | Descrição |
| :--- | :--- | :--- | :--- |
| `key` | string | sim | A chave Redis |
| `connection` | string | não | Nome da conexão (padrão: a primeira configurada) |

**Resposta**: `{ connection, key, value, exists, durationMs }` — `value` é a string do JSON do
valor, ou `null` quando a chave não existe.

### `redis_set`

| Parâmetro | Tipo | Obrigatório | Descrição |
| :--- | :--- | :--- | :--- |
| `key` | string | sim | A chave Redis |
| `value` | string | sim | Valor (JSON quando interpretável; texto puro caso contrário) |
| `ttlSeconds` | number | não | Tempo de vida em segundos (deve ser maior que 0) |
| `connection` | string | não | Nome da conexão |
| `confirm` | boolean | não | Executa a escrita após a confirmação do usuário |

**Resposta**: `{ connection, key, ok, ttl, durationMs }` — `ttl` é `null` quando não há TTL.

### `redis_del`

| Parâmetro | Tipo | Obrigatório | Descrição |
| :--- | :--- | :--- | :--- |
| `keys` | string[] | sim | Ao menos 1 chave (teto de 1000 por operação) |
| `connection` | string | não | Nome da conexão |
| `confirm` | boolean | não | Executa a remoção após a confirmação do usuário |

**Resposta**: `{ connection, keys, deleted, durationMs }` — exige `tools.allowDestructive`.

### `redis_scan`

| Parâmetro | Tipo | Obrigatório | Descrição |
| :--- | :--- | :--- | :--- |
| `match` | string | não | Padrão glob (padrão: `*`) |
| `limit` | number | não | Teto de chaves (limitado por `maxKeys`) |
| `connection` | string | não | Nome da conexão |

**Resposta**: `{ connection, match, keys, count, truncated, durationMs }`

### `redis_exists` · `redis_ttl` · `redis_type`

| Parâmetro | Tipo | Obrigatório |
| :--- | :--- | :--- |
| `key` | string | sim |
| `connection` | string | não |

**Resposta**: `{ connection, key, exists }` · `{ connection, key, ttl }` · `{ connection, key, type }`

### `redis_hgetall`

| Parâmetro | Tipo | Obrigatório |
| :--- | :--- | :--- |
| `key` | string | sim |
| `connection` | string | não |

**Resposta**: `{ connection, key, value, fieldCount }`

### `redis_hset`

| Parâmetro | Tipo | Obrigatório | Descrição |
| :--- | :--- | :--- | :--- |
| `key` | string | sim | A chave do hash Redis |
| `field` | string | sim | O campo do hash |
| `value` | string | sim | Valor do campo (JSON quando interpretável) |
| `connection` | string | não | Nome da conexão |
| `confirm` | boolean | não | Executa a escrita após a confirmação do usuário |

**Resposta**: `{ connection, key, field, added, durationMs }` — `added` vale 1 quando o campo
foi criado.

### `redis_incrby`

| Parâmetro | Tipo | Obrigatório | Descrição |
| :--- | :--- | :--- | :--- |
| `key` | string | sim | A chave do contador |
| `amount` | number | não (padrão 1; negativo decrementa) | Inteiro: o `INCRBY` do Redis só aceita inteiros |
| `connection` | string | não | Nome da conexão |
| `confirm` | boolean | não | Executa a alteração após a confirmação do usuário |

**Resposta**: `{ connection, key, value, durationMs }`

### `redis_lock` · `redis_unlock`

| Parâmetro | Tipo | Obrigatório | Notas |
| :--- | :--- | :--- | :--- |
| `key` | string | sim | A chave do lock |
| `ttlSeconds` | number | não | `redis_lock`: padrão 30 |
| `token` | string | `redis_unlock` | O token devolvido na aquisição |
| `connection` | string | não | Nome da conexão |
| `confirm` | boolean | não | Presente no schema, mas não exigido |

**Resposta**: `{ connection, key, acquired, token, heldCount, durationMs }` ·
`{ connection, key, released, heldCount, durationMs }`

### Tempo limite por ferramenta

| Ferramenta | Tempo limite |
| :--- | :--- |
| `redis_list`, `redis_scan` | 30 s |
| Todas as demais | 15 s |

## 2. Configuração

O plugin lê um arquivo JSON do usuário:

1. `MCODESUITE_REDIS_CONFIG` → caminho de um arquivo JSON;
2. `MCODESUITE_HOME/<plugin>.json` (padrão: `~/.mcode-suite/redis.json`).

A configuração é validada na subida do servidor. Um valor fora da faixa derruba a configuração
com uma mensagem que diz o que ajustar; nesse caso o servidor sobe sem as ferramentas do plugin
e o erro vai para `stderr`.

### Bloco `connections`

| Campo | Tipo | Padrão | Notas |
| :--- | :--- | :--- | :--- |
| `name` | string | — | **Obrigatório**; identifica a conexão e é único (comparação sem diferenciar maiúsculas) |
| `url` | string | — | `redis://` ou `rediss://`; os campos individuais têm prioridade |
| `host` | string | `127.0.0.1` | |
| `port` | number | `6379` (`6380` com TLS) | 1–65535 |
| `username` | string | `''` | Redis 6+ com ACL |
| `password` | string | `''` | Ou `MCODESUITE_REDIS_PASSWORD_<NOME>` |
| `db` | number | `0` | ≥ 0 |
| `keyPrefix` | string | `''` | Namespace das chaves desta conexão |
| `tls` | boolean \| objeto | `false` | O objeto aceita `ca`, `cert`, `key`, `rejectUnauthorized` |
| `readOnly` | boolean | `false` | Trava de somente leitura só nesta conexão |

Sem `connections`, o plugin usa uma conexão local implícita (`127.0.0.1:6379`, banco 0, sem
senha) e o `redis_list` avisa que o fallback está em uso.

### Blocos de governança

| Bloco | Campo | Padrão | Faixa |
| :--- | :--- | :--- | :--- |
| `pool` | `min` | 2 | 0–64 (connections kept warm in the `default` segment) |
| | `max` | 16 | 1–256 (ceiling for the **whole pool**, across all segments) |
| | `idleTimeoutMs` | 30000 | 0–3600000 (0 desliga) |
| | `healthCheckMs` | 15000 | 0–3600000 (0 desliga) |
| `executor` | `coreSize` | 8 | 1–256 |
| | `maxSize` | 32 | 1–512 (≥ `coreSize`) |
| | `queueCapacity` | 1024 | 0–100000 |
| | `timeoutMs` | 3000 | 100–600000 |
| | `rejectPolicy` | `abort` | `abort` \| `discardOldest` \| `callerRuns` |
| | `retry.maxAttempts` | 3 | 1–10 |
| | `retry.backoffMs` | 200 | 0–60000 |
| `codec` | `value` | `json` | `json` \| `string` \| `raw` |
| | `typeHint` | `false` | Embute `@type` para Date/Map/Set/Buffer |
| `lock` | `defaultTtlMs` | 30000 | 1000–86400000 |
| | `watchdogIntervalMs` | 1000 | 50–600000 |
| | `renewAheadMs` | 10000 | 0–3600000 |
| | `releaseOnDispose` | `false` | Libera os locks ao desligar |
| `tools` | `enabled` | `true` | Registra as ferramentas |
| | `allowDestructive` | `false` | Libera `redis_del` |

### Blocos globais

| Campo | Tipo | Padrão | Efeito |
| :--- | :--- | :--- | :--- |
| `readOnly` | boolean | `false` | Recusa toda ferramenta de escrita |
| `writeApproval` | boolean | `true` | Exige confirmação antes de cada escrita |
| `maxKeys` | number | 500 | Teto de chaves por varredura (1–100000) |

### Precedência entre a URI e os campos

Ao preencher a `url` (`redis://…`) e os campos individuais (host, porta, banco), os **campos
individuais têm prioridade**: a URI preenche apenas o que ficou em branco. O caminho da URI
indica o banco lógico (`redis://host:6379/2`). `rediss://` ativa o TLS.

### Redis atrás de um túnel SSH

O plugin fala Redis puro (TCP) e não abre túnel SSH por conta própria. No ambiente CloudPilot
o túnel é aberto por `D:\Projetos\Login-Cloud-Services.ps1`, que escuta em `127.0.0.1:16379` e
encaminha para o container `redis` no VPS; a conexão `cloudpilot` aponta para essa porta. **Se o
túnel não estiver de pé, a conexão falha** com `ECONNREFUSED`.

## 3. Variáveis de ambiente

| Variável | Efeito |
| :--- | :--- |
| `MCODESUITE_REDIS_CONFIG` | Caminho do arquivo JSON de configuração |
| `MCODESUITE_HOME` | Pasta base da configuração (padrão: `~/.mcode-suite`) |
| `MCODESUITE_REDIS_PASSWORD_<NOME>` | Senha da conexão `<NOME>` (maiúsculas, com `_` no lugar de outros caracteres) |

## 4. Comportamento no MCP

### Gate de aprovação

O plugin classifica as ferramentas em quatro categorias e o gate age antes de cada execução:

| Situação | Resultado na chamada |
| :--- | :--- |
| Ferramenta de leitura | Executa |
| Ferramenta de escrita com `writeApproval` ligado | Devolve **CONFIRMACAO NECESSARIA** com destino, chave, valor e TTL; executa só na repetição com `confirm: true` |
| Ferramenta de lock | Executa direto (segue o modo somente leitura) |
| `readOnly` global ou da conexão de destino | Recusada, com o motivo |
| `tools.allowDestructive: false` e ferramenta destrutiva | Recusada, com o motivo |
| `tools.enabled: false` | Todas as ferramentas recusadas, de leitura inclusive |
| Nome de conexão inexistente | Recusado, com a instrução de chamar `redis_list` |

As negações são **monotônicas**: nenhum passo posterior pode transformar a recusa em permissão.
A recusa volta como erro na chamada e nada executa.

### Cartão de confirmação

O texto devolvido na primeira chamada traz o destino da conexão, a chave (ou as chaves, até 20
na tela), o campo, o valor e o TTL. Valores acima de 120 caracteres são truncados e as quebras
de linha viram `\n`.

### Erros

Toda mensagem de erro traz uma linha **"Próximo passo"** com a ação sugerida — destino errado,
túnel SSH caído, credencial inválida, Redis em réplica, contador não inteiro, memória esgotada
e assim por diante.

## 5. API do núcleo

### `createRedis(params, options)`

```ts
createRedis(
  {
    connection: ResolvedRedisConnection,
    pool: RedisPoolConfig,
    executor: RedisExecutorConfig,
    codec: RedisCodecConfig,
    lock: RedisLockConfig,
  },
  { clientCtor?, logger? },
): RedisService
```

### Superfície de `RedisService`

**Chaves**: `del`, `exists`, `expire`, `expireAt`, `persist`, `ttl`, `type`, `rename`,
`renameIfAbsent`, `randomKey`, `scan`, `scanKeys`, `batchSearch`.

> `scanIter` e `scanKeys` aceitam o padrão como atalho: `scanKeys('usuario:*')` é o mesmo que
> `scanKeys({ match: 'usuario:*' })`. As chaves devolvidas já vêm **sem** o prefixo da conexão.

**Strings**: `get`, `set`, `setEx`, `setIfAbsent`, `getAndSet`, `getRange`, `setRange`, `size`,
`append`, `incrBy`, `incrByFloat`, `decrBy`, `getBit`, `setBit`, `multiGet`, `multiSet`,
`multiSetIfAbsent`.

**Hashes**: `hGet`, `hSet`, `hSetAll`, `hDel`, `hExists`, `hKeys`, `hVals`, `hGetAll`, `hLen`,
`hMGet`, `hIncrBy`, `hIncrByFloat`.

**Listas**: `lPush`, `rPush`, `lPop`, `rPop`, `lLen`, `lRange`, `lIndex`, `lSet`, `lRem`, `lTrim`,
`blPop`, `brPop`.

**Conjuntos**: `sAdd`, `sRem`, `sMembers`, `sIsMember`, `sCard`, `sPop`, `sRandMember`, `sInter`,
`sUnion`, `sDiff`.

**Conjuntos ordenados**: `zAdd`, `zRem`, `zScore`, `zCard`, `zCount`, `zRank`, `zIncrBy`, `zRange`,
`zRangeWithScores`, `zRangeByScore`, `zRevRange`.

**Lote e transação**: `pipeline()`, `multi()`.

**Lock**: `lock.tryLock`, `lock.tryLockWithRetry`, `lock.withLock`, `lock.unlock`, `lock.renew`,
`lock.isHeldByMe`, `lock.heldCount`, `lock.startWatchdog`, `lock.stopWatchdog`, `lock.dispose`.

> `tryLock(chave, ttl, unidade)` devolve um objeto `LockToken` (`{ key, value, ttlMs,
> acquiredAt }`) ou `null`. A unidade padrão é `ms` — passe `'s'` para segundos.
> `isHeldByMe(chave)` sem token responde se o lock está sendo retido por este processo;
> `isHeldByMe(chave, token)` compara com um token específico.

**Ciclo de vida**: `start()`, `stats()`, `ping()`, `dispose()`.

> `pipeline()` e `multi()` devolvem a **saída crua** dos comandos: os valores ainda estão
> codificados pelo codec. Use `service.get()` quando precisar do valor tipado.

### `resolveConfig(config, env?)`

Resolve e valida a configuração. Sem `connections`, devolve a conexão local padrão. Lança
`Error` com mensagem explicativa quando um valor está fora da faixa.

### `RedisRegistry`

Sincroniza os serviços por conexão com a configuração viva, recriando apenas o que mudou:

```ts
const registry = new RedisRegistry()
registry.sync(resolveConfig(config))
registry.get('cache')     // por nome
registry.defaultService() // a primeira conexão
registry.names()
await registry.dispose()
```

## 6. Arquitetura

```text
packages/redis/
  src/
    mcp.ts          ponto de entrada MCP: carrega a configuração e sobe o servidor stdio
    index.ts        apply() do plugin: configuração, registro das ferramentas, gate de aprovação
    config.ts       resolução e validação da configuração
    service.ts      fachada Redis (operações + lock + governança)
    registry.ts     serviços por conexão, com rotação a quente
    tools.ts        as treze ferramentas e as dicas de erro
    approval.ts     leitura da política de aprovação
    codec/          serialização de chaves e valores
    connection/     fábrica de conexões e pool
    executor/       executor de tarefas (admissão, tempo limite, repetição)
    operations/     operações por tipo de dado
    lock/           lock distribuído, registro, scripts Lua e watchdog
  plugin/
    .minimax-plugin/plugin.json   manifesto do MiniMax Plugin
    servers.mcp.json              descritor do servidor MCP stdio
    skills/redis/SKILL.md         Skill de uso do agente
```

O runtime compartilhado fica em `runtime/src/`: `host.ts` simula o host (registro de
ferramentas, guard monotônico, waterfall `tools/pre-execute`, ciclo de vida) e `start.ts`
traduz as ferramentas registradas para o protocolo MCP, acrescentando o parâmetro `confirm`
às ferramentas sujeitas a aprovação.

**Fluxo de uma escrita**: `tools/pre-execute` → gate (leitura da configuração + política de
aprovação) → executor (admissão, tempo limite) → pool (empréstimo de conexão) → ioredis →
devolução da conexão. Em caso de timeout, a conexão é derrubada em vez de voltar ao pool.

**Codec de chaves**: cada conexão tem o seu `keyPrefix`, aplicado a todas as chaves enviadas
ao Redis e removido das chaves devolvidas por `SCAN`.

**Rotação a quente**: quando a configuração efetiva muda, o registro compara a impressão
digital de cada conexão com a anterior e recria apenas os serviços que mudaram; as conexões
intocadas continuam com o mesmo pool. No MiniMax Code a configuração vem de um arquivo lido na
subida do servidor MCP, então uma alteração no arquivo vale na próxima subida do servidor.
