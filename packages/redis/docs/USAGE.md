# Guia de uso — dsh-redis

Este guia cobre o uso no dia a dia do plugin de Redis para o DeepSeek Harness.

- [1. Instalação no DSH](#1-instalação-no-dsh)
- [2. Primeiros passos](#2-primeiros-passos)
- [3. Ferramentas](#3-ferramentas)
- [4. Proteções de escrita](#4-proteções-de-escrita)
- [5. Várias conexões](#5-várias-conexões)
- [6. Codec e namespaces](#6-codec-e-namespaces)
- [7. Lock distribuído](#7-lock-distribuído)
- [8. Pool e executor](#8-pool-e-executor)
- [9. Painel de configurações](#9-painel-de-configurações)
- [10. Uso como biblioteca](#10-uso-como-biblioteca)
- [11. Diagnóstico](#11-diagnóstico)

## 1. Instalação no DSH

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

O pacote não traz o SDK do host como dependência: `ioredis` é a única dependência de execução, e
o núcleo (`dsh-redis/core`) não depende do DSH.

### Redis atrás de um túnel SSH

O plugin fala Redis puro (TCP) e **não** sabe fazer SSH. Para um Redis que só existe na rede
privada de outra máquina, abra um túnel e aponte a conexão para a porta local:

```powershell
ssh -i $env:USERPROFILE\.ssh\id_ed25519_contabo -N `
  -L 127.0.0.1:16379:127.0.0.1:16379 admin@86.48.21.112
```

No `cordis.patch.yml` do profile:

```yaml
- id: redis
  name: 'dsh-redis'
  config:
    connections:
      - name: cloudpilot
        host: 127.0.0.1
        port: 16379
        password: '<senha do Redis>'
        db: 0
        tls: false
        readOnly: true
```

A senha pode vir da variável de ambiente `DSH_REDIS_PASSWORD_CLOUDPILOT` em vez do arquivo, para
não ficar gravada em disco. Sem `username`, o plugin usa `AUTH <senha>`, que é o que o
`requirepass` do Redis espera; com `username` preenchido, ele usa `AUTH <usuário> <senha>`, o
formato do ACL.

## 2. Primeiros passos

Sem nenhuma configuração, o plugin conecta no Redis local `127.0.0.1:6379`, banco 0, sem senha.
Isso basta para experimentar, mas não é o estado final recomendado: o painel de configurações
exibe um aviso quando o fallback local está em uso.

1. Abra **Configurações do DSH → Redis**.
2. Clique em **Adicionar conexão**, preencha nome, host, porta e banco.
3. Clique em **Testar** e confirme que o teste passou.
4. Clique em **Salvar conexão**. A alteração entra em vigor imediatamente: o pool daquela conexão
   é recriado sem derrubar o DSH.

## 3. Ferramentas

O plugin registra treze ferramentas. A tabela do README traz o resumo; aqui está o detalhe do
comportamento.

### `redis_list`

Devolve, para cada conexão configurada: nome, destino (`host:porta/banco`), prefixo de chaves,
se está em somente leitura, se usa TLS e o resultado de um `PING` (com a duração). Traz também as
proteções globais em vigor (`readOnly`, `writeApproval`, `allowDestructive`, `maxKeys`).

É a primeira chamada a fazer: ela mostra tanto o estado do Redis quanto o do plugin.

### `redis_get`

Lê uma chave e devolve o valor **desserializado** conforme o codec da conexão:

| `codec.value` | O que `redis_get` devolve |
| :--- | :--- |
| `json` (padrão) | o objeto/array/número que o JSON representa |
| `string` | o texto exato gravado |
| `raw` | o buffer bruto |

Quando a chave não existe, a ferramenta devolve `exists: false` e `value: null` — não é erro.

### `redis_set`

Grava uma chave. O `value` chega como texto e é interpretado como JSON quando o conteúdo é JSON
válido; caso contrário, é gravado como texto. `ttlSeconds` é opcional; sem ele a chave não expira.

### `redis_del`

Apaga uma ou mais chaves. É **destrutiva** e vem bloqueada: para liberá-la, ative **Ferramentas
destrutivas** em *Configurações → Redis* (`tools.allowDestructive`). Mesmo liberada, ela passa pela
aprovação de escrita.

### `redis_scan`

Varredura por cursor (`SCAN`), nunca `KEYS`. Aceita `match` (padrão glob) e `limit`. O resultado é
limitado por `maxKeys` (padrão 500) e a resposta diz `truncated: true` quando o limite cortou a
lista — nesse caso, refine o padrão para ver o resto.

### `redis_exists`, `redis_ttl`, `redis_type`

Leituras pontuais. `redis_ttl` devolve segundos; `-1` significa "sem expiração" e `-2` significa
"chave inexistente".

### `redis_hgetall`, `redis_hset`

Leem e gravam campos de hash. `redis_hset` exige aprovação.

### `redis_incrby`

Incrementa (ou decrementa, com valor negativo) um contador de forma atômica. Exige que a chave
guarde um inteiro: **não** use uma chave criada por `redis_set` com o codec `json`, porque ali o
valor fica como texto JSON (`"1"`) e o Redis recusa a operação com
`ERR value is not an integer or out of range`. Use uma chave criada pelo próprio `redis_incrby`, ou
troque `codec.value` para `string`.

### `redis_lock`, `redis_unlock`

Lock distribuído. `redis_lock` devolve um token opaco; passe-o para `redis_unlock`. Veja a
[seção 7](#7-lock-distribuído).

## 4. Proteções de escrita

Três camadas independentes, combináveis:

| Proteção | Onde | Efeito |
| :--- | :--- | :--- |
| Somente leitura global | `readOnly` | Todas as ferramentas de escrita são recusadas, inclusive as de lock |
| Somente leitura por conexão | `readOnly` na conexão | A escrita é recusada só naquela conexão; as outras seguem normais |
| Aprovação de escrita | `writeApproval` (ligado por padrão) | A escrita vira um cartão de confirmação com conexão, chave e valor |
| Ferramenta destrutiva | `tools.allowDestructive` (desligado por padrão) | `redis_del` é recusada |

O cartão de aprovação mostra o destino, a chave (ou as chaves), o campo, o valor e o TTL. Os valores
longos são truncados em 120 caracteres, e as quebras de linha viram `\n` para o cartão não quebrar.

As primitivas de lock seguem o modo somente leitura, mas **não** pedem confirmação: exigir
aprovação em cada passo tornaria o par aquisição/liberação impraticável.

Quando a política de aprovação da sessão é `never` (o host bloqueia cartões interativos), a
escrita é recusada com uma mensagem que explica o que fazer — nada é gravado.

## 5. Várias conexões

Cada conexão tem nome, e é por ele que o modelo escolhe o destino (`connection` nas ferramentas, ou
`ctx.redis` na API da biblioteca).

```yaml
connections:
  - name: cache
    host: redis.internal
    port: 6379
    db: 0
    keyPrefix: 'cache:'
  - name: sessoes
    host: redis-sessions.internal
    port: 6380
    tls: true
    readOnly: true        # esta conexão nunca é escrita
```

Pontos importantes:

- **A senha nunca volta no snapshot.** O painel mostra apenas se existe senha e de onde ela veio
  (`config` ou variável de ambiente).
- **Variável de ambiente**: `DSH_REDIS_PASSWORD_<NOME em maiúsculas, com `_>`. Para a conexão
  `cache`, é `DSH_REDIS_PASSWORD_CACHE`. Ela tem precedência sobre uma senha em branco no
  formulário e nunca é copiada para a configuração salva.
- **URI e campos individuais**: quando ambos estão preenchidos, os campos individuais (host, porta,
  banco) têm prioridade; a URI preenche o que ficou em branco.
- **Prefixo de chaves**: cada conexão tem o seu. Duas conexões apontando para a mesma instância
  não se misturam.

## 6. Codec e namespaces

`codec.value` define como os valores são gravados:

| Valor | Comportamento |
| :--- | :--- |
| `json` (padrão) | `JSON.stringify` na escrita, `JSON.parse` na leitura. Objetos, arrays, números e booleanos voltam como são |
| `string` | Texto puro, sem parsing. Use quando os valores são tokens, identificadores ou HTML |
| `raw` | Binário (Buffer/Uint8Array). Só faz sentido com dados binários |

`codec.typeHint` embute uma dica `@type` no JSON, permitindo o round-trip de `Date`, `Map`, `Set`
e `Buffer`. Sem a dica, uma `Date` volta como string ISO.

> O codec é aplicado **por conexão** no que se refere ao valor, e o prefixo de chaves é aplicado
> sempre. Não misture conexões com codecs diferentes no mesmo prefixo: uma chave gravada como
> `string` e lida como `json` devolve o texto bruto (o `JSON.parse` falha e o texto é devolvido
> como está) em vez de um erro.

## 7. Lock distribuído

```ts
const token = await redis.lock.tryLock('recurso', 30, 's')   // null se outra sessão já detém
if (token === null) return
try {
  // região crítica
} finally {
  await redis.lock.unlock('recurso', token)
}
```

> `tryLock` devolve um objeto `LockToken` (`{ key, value, ttlMs, acquiredAt }`). A unidade do TTL é
> **milissegundos por padrão** — passe `'s'` para segundos, como no exemplo acima. Para conferir
> se o lock continua sendo seu depois de um tempo, use `redis.lock.isHeldByMe('recurso')`, que
> responde se o lock está sendo retido por este processo.

Ou, no curto-circuito, com `withLock`:

```ts
await redis.lock.withLock('recurso', async () => {
  // o watchdog mantém o lock vivo durante a execução
}, { ttl: 30_000, retryCount: 10, retryInterval: 100, onLost: (key) => log.warn('lock perdido', key) })
```

Garantias:

- A aquisição é atômica (`SET chave token NX PX ttl`).
- A liberação e a renovação usam scripts Lua que **conferem o token**: um dono nunca apaga nem
  estende um lock que outra pessoa já adquiriu.
- A rotina de renovação (o "watchdog") estende os locks retidos por este processo, para que uma
  região crítica longa não perca o lock por expiração do TTL. Quando a renovação falha, o `onLost`
  é chamado.
- Por padrão, o desligamento **não** libera os locks: eles expiram sozinhos, o que evita apagar o
  lock de uma região crítica que ainda esteja rodando. Para liberar ativamente, use
  `lock.releaseOnDispose: true`.

## 8. Pool e executor

O pool mantém conexões vivas sem deixá-las crescer sem parar:

| Parâmetro | Padrão | Efeito |
| :--- | :--- | :--- |
| `pool.min` | 2 | Conexões mantidas abertas |
| `pool.max` | 16 | Teto de conexões simultâneas por conexão configurada |
| `pool.idleTimeoutMs` | 30000 | Tempo ocioso até a conexão ser descartada |
| `pool.healthCheckMs` | 15000 | Intervalo do `PING` de saúde (0 desliga) |

O executor limita as operações em voo e aplica tempo limite por comando:

| Parâmetro | Padrão | Efeito |
| :--- | :--- | :--- |
| `executor.coreSize` | 8 | Operações em paralelo sem enfileirar |
| `executor.maxSize` | 32 | Teto de operações em voo |
| `executor.queueCapacity` | 1024 | Tamanho da fila de espera |
| `executor.timeoutMs` | 3000 | Tempo limite de cada comando |
| `executor.rejectPolicy` | `abort` | Comportamento quando a fila satura |
| `executor.retry.maxAttempts` | 3 | Repetições de comandos **idempotentes** |

A repetição automática vale apenas para comandos idempotentes (`GET`, `SET`, `HGET`, `EXISTS`...).
`INCR`, `LPUSH` e afins nunca são repetidos, para não duplicar o efeito.

Quando um comando estoura o tempo limite, a conexão em uso é derrubada na hora (em vez de voltar
ao pool) e o erro explica o próximo passo.

## 9. Painel de configurações

O painel fica em **Configurações do DSH → Redis** (e em **Plugins → Redis (`dsh-redis`)**). Ele
oferece:

- listagem das conexões, com selos de somente leitura, TLS, prefixo e origem da senha;
- **Testar** em uma conexão salva e **Testar rascunho** em uma conexão ainda não salva (o teste de
  rascunho não persiste nada);
- edição, remoção (com confirmação) e criação de conexões;
- as proteções: somente leitura global, aprovação de escrita, ferramentas destrutivas, limite de
  varredura, tamanho do pool e tempo limite por comando.

Tudo o que é salvo entra em vigor imediatamente, sem reiniciar o DSH. Alterações em uma conexão
recriam apenas o pool dela; as demais conexões não são tocadas.

Quando duas janelas editam ao mesmo tempo, a segunda recebe um conflito explícito ("a configuração
mudou; recarregue antes de salvar") em vez de sobrescrever o trabalho da primeira.

Se o host não expuser o serviço de configurações, o painel informa que a página está somente
leitura, e o plugin continua funcionando com a configuração do `cordis.patch.yml`.

## 10. Uso como biblioteca

O núcleo (`dsh-redis/core`) não depende do host:

```ts
import { createRedis, resolveConfig } from 'dsh-redis/core'

const cfg = resolveConfig({ connections: [{ name: 'cache', host: '127.0.0.1' }] })
const redis = createRedis({
  connection: cfg.connections[0],
  pool: cfg.pool,
  executor: cfg.executor,
  codec: cfg.codec,
  lock: cfg.lock,
})
await redis.start()
```

Dentro do DSH, outras plugins do mesmo profile acessam o serviço por `ctx.redis`:

```ts
export const inject = ['redis']
// ctx.redis.get('chave'), ctx.redis.lock.withLock(...), ...
```

## 11. Diagnóstico

| Sintoma | Causa provável | Solução |
| :--- | :--- | :--- |
| `redis_list` mostra `127.0.0.1:6379` sem você ter configurado nada | Nenhuma conexão externa configurada | Adicione e teste a conexão em *Configurações → Redis* e salve |
| `ECONNREFUSED` | Serviço parado, host/porta errados ou firewall | Verifique host, porta e status do serviço; clique em **Testar** |
| `ENOTFOUND` / falha de DNS | Nome do host incorreto ou DNS indisponível | Confira a grafia em *Configurações → Redis* |
| `NOAUTH` / `WRONGPASS` | Credenciais incorretas | Atualize a senha (confirme com **Testar**) ou defina `DSH_REDIS_PASSWORD_<NOME>` |
| `LOADING` / `MISCONF` / `READONLY` | O servidor recusou a escrita: ainda carregando o dump, sem memória (`maxmemory`) ou em réplica | Verifique o estado do servidor antes de repetir |
| `ERR value is not an integer` no `redis_incrby` | A chave foi gravada com `redis_set` e é texto JSON | Use uma chave criada pelo `redis_incrby`, ou `codec.value: string` |
| Tempo limite estourado | Redis lento ou inalcançável | Confira a rede e a carga do servidor; aumente `executor.timeoutMs` |
| `redis_del` recusado | Ferramenta destrutiva bloqueada | Ative **Ferramentas destrutivas** em *Configurações → Redis* |
| Escrita recusada sob a política `never` | A sessão bloqueia cartões interativos | Volte ao modo interativo (`ask`) ou ative `readOnly` |

Todas as mensagens de erro do plugin trazem uma linha **"Próximo passo"** com a ação sugerida.
