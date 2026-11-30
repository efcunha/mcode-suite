# Referência completa — dsh-redis

- [Instalação no DSH](#instalação-no-dsh)
- [1. Superfície da ferramenta](#1-superfície-da-ferramenta)
- [2. Configuração](#2-configuração)
- [3. API do núcleo](#3-api-do-núcleo)
- [4. Rotas HTTP](#4-rotas-http)
- [5. Eventos do host](#5-eventos-do-host)
- [6. Arquitetura](#6-arquitetura)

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

## 1. Superfície da ferramenta

### `redis_list`

| Parâmetro | Tipo | Obrigatório | Descrição |
| :--- | :--- | :--- | :--- |
| — | — | — | Lista as conexões e testa cada uma |

**Resposta**: `{ connections: [{ name, target, keyPrefix, readOnly, tls, ok, error, durationMs }], readOnly, writeApproval, allowDestructive, maxKeys, pool, executor, implicitLocalDefault? }`

### `redis_get`

| Parâmetro | Tipo | Obrigatório | Descrição |
| :--- | :--- | :--- | :--- |
| `key` | string | sim | A chave Redis |
| `connection` | string | não | Nome da conexão (padrão: a primeira configurada) |

**Resposta**: `{ connection, key, value, exists, durationMs }` — `value` é a string do JSON do valor, ou `null` quando a chave não existe.

### `redis_set`

| Parâmetro | Tipo | Obrigatório | Descrição |
| :--- | :--- | :--- | :--- |
| `key` | string | sim | A chave Redis |
| `value` | string | sim | Valor (JSON quando interpretável; texto puro caso contrário) |
| `ttlSeconds` | number | não | Tempo de vida em segundos |
| `connection` | string | não | Nome da conexão |

**Resposta**: `{ connection, key, ok, ttl, durationMs }`

### `redis_del`

| Parâmetro | Tipo | Obrigatório | Descrição |
| :--- | :--- | :--- | :--- |
| `keys` | string[] | sim | Ao menos 1 chave (teto de 1000 por operação) |
| `connection` | string | não | Nome da conexão |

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

| Parâmetro | Tipo | Obrigatório |
| :--- | :--- | :--- |
| `key` | string | sim |
| `field` | string | sim |
| `value` | string | sim |
| `connection` | string | não |

**Resposta**: `{ connection, key, field, added, durationMs }` — `added` vale 1 quando o campo foi criado.

### `redis_incrby`

| Parâmetro | Tipo | Obrigatório |
| :--- | :--- | :--- |
| `key` | string | sim |
| `amount` | number | não (padrão 1; negativo decrementa) | Inteiro: o `INCRBY` do Redis só aceita inteiros |
| `connection` | string | não |

**Resposta**: `{ connection, key, value, durationMs }`

### `redis_lock` · `redis_unlock`

| Parâmetro | Tipo | Obrigatório | Notas |
| :--- | :--- | :--- | :--- |
| `key` | string | sim | A chave do lock |
| `ttlSeconds` | number | não | `redis_lock`: padrão 30 |
| `token` | string | `redis_unlock` | O token devolvido na aquisição |

**Resposta**: `{ connection, key, acquired, token, heldCount, durationMs }` · `{ connection, key, released, heldCount, durationMs }`

## 2. Configuração

### Bloco `connections`

| Campo | Tipo | Padrão | Notas |
| :--- | :--- | :--- | :--- |
| `name` | string | — | **Obrigatório**; identifica a conexão |
| `url` | string | — | `redis://` ou `rediss://`; os campos individuais têm prioridade |
| `host` | string | `127.0.0.1` | |
| `port` | number | `6379` (`6380` com TLS) | 1–65535 |
| `username` | string | `''` | Redis 6+ com ACL |
| `password` | string | `''` | Ou `DSH_REDIS_PASSWORD_<NOME>` |
| `db` | number | `0` | ≥ 0 |
| `tls` | boolean \| objeto | `false` | Objeto aceita `ca`, `cert`, `key`, `rejectUnauthorized` |
| `keyPrefix` | string | `''` | Namespace das chaves desta conexão |
| `readOnly` | boolean | `false` | Trava de somente leitura só nesta conexão |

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

## 3. API do núcleo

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

## 4. Rotas HTTP

O painel usa duas rotas, ambas com o cabeçalho `X-DSH-REDIS: 1`:

| Rota | Descrição |
| :--- | :--- |
| `/api/dsh-redis/settings` | Rota autenticada do host (pipeline `connection`) |
| `/_dsh/dsh-redis/settings` | Rota de compatibilidade de loopback (`webServer`) |

**GET** devolve `{ snapshot }`.

**POST** recebe `{ action, ... }` e devolve `{ ...resultado, snapshot }`:

| `action` | Campos | Resultado |
| :--- | :--- | :--- |
| `saveConnection` | `connection`, `revision`, `originalName?`, `clearPassword?` | `{ saved }` |
| `removeConnection` | `name`, `revision` | `{ removed }` |
| `testConnection` | `name` ou `connection` (+ `originalName?`, `clearPassword?`) | `{ test: { ok, durationMs, error? } }` |
| `saveGuardrails` | `revision`, `readOnly?`, `writeApproval?`, `allowDestructive?`, `maxKeys?`, `poolMin?`, `poolMax?`, `commandTimeoutMs?` | `{ saved: true }` |

**Códigos de erro**: `400` (`invalid`, `invalid_json`, `invalid_action`), `403` (`origin`,
`local_only`, `readonly`), `404` (`not_found`), `405` (`method`), `409` (`conflict`), `413`
(`body_too_large`), `415` (`unsupported_media_type`), `401` (`unauthorized`).

O corpo do erro é `{ error, code, snapshot? }`. A mensagem nunca contém a senha: ela é redigida
antes de voltar.

## 5. Eventos do host

| Evento | Uso no plugin |
| :--- | :--- |
| `tools/pre-execute` | Gate de aprovação: decide entre `allow`, `ask` e `deny` antes de cada escrita |
| `ctx.tools.guard` | Negações **monotônicas**: somente leitura global e por conexão, ferramenta destrutiva bloqueada e o interruptor geral. Um guard não pode ser revertido por nenhum listener posterior |

O gate é registrado sempre e lê a configuração a cada execução, então salvar uma alteração no
painel muda o comportamento na chamada seguinte, sem reiniciar o DSH.

## 6. Arquitetura

```
src/
  index.ts          entrada do plugin: configuração, registro das ferramentas, gate de aprovação
  config.ts         resolução e validação da configuração
  host-config.ts    esquema do Config do host (volatile) e referência viva
  service.ts        fachada Redis (operações + lock + governança)
  registry.ts       serviços por conexão, com rotação a quente
  tools.ts          as treze ferramentas e as dicas de erro
  web.ts            backend HTTP do painel de configurações
  approval.ts       leitura da política de aprovação do host
  codec/            serialização de chaves e valores
  connection/       fábrica de conexões e pool
  executor/         executor de tarefas (admissão, tempo limite, repetição)
  operations/       operações por tipo de dado
  lock/             lock distribuído, registro, scripts Lua e watchdog
```

**Fluxo de uma escrita**: `tools/pre-execute` → gate (leitura de configuração + política do host)
→ executor (admissão, tempo limite) → pool (empréstimo de conexão) → ioredis → devolução da
conexão. Em caso de timeout, a conexão é derrubada em vez de voltar ao pool.

**Rotação a quente**: a configuração é marcada como `volatile` no host. Quando o usuário salva, o
registro compara a impressão digital de cada conexão com a anterior e recria apenas os serviços
que mudaram; as conexões intocadas continuam com o mesmo pool.
