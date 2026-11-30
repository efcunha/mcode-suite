# Guia de uso — mcode-redis
**Português (Brasil)** · [English](docs/USAGE.en.md)


Este guia cobre o uso no dia a dia do plugin de Redis para o **MiniMax Code**.

- [1. Instalação no MiniMax Code](#1-instalação-no-minimax-code)
- [2. Configuração](#2-configuração)
- [3. Primeiros passos](#3-primeiros-passos)
- [4. Ferramentas](#4-ferramentas)
- [5. Aprovação de escrita](#5-aprovação-de-escrita)
- [6. Proteções de escrita](#6-proteções-de-escrita)
- [7. Várias conexões](#7-várias-conexões)
- [8. Codec e namespaces](#8-codec-e-namespaces)
- [9. Lock distribuído](#9-lock-distribuído)
- [10. Pool e executor](#10-pool-e-executor)
- [11. Uso como biblioteca](#11-uso-como-biblioteca)
- [12. Diagnóstico](#12-diagnóstico)

## 1. Instalação no MiniMax Code

O plugin é empacotado a partir da suíte `mcode-suite` e copiado para a pasta de plugins do
MiniMax Code. Na raiz da suíte (`D:\Projetos\mcode-suite`):

```bash
npm run build             # empacota plugins/<pacote>/ (manifesto + server.mjs)
npm run install:plugins   # copia para C:\Users\ECUNHA\.minimax\plugins
```

O pacote instalado é `C:\Users\ECUNHA\.minimax\plugins\mcode-redis`. O nome vem do
manifesto `packages/redis/plugin/.minimax-plugin/plugin.json`, e o servidor MCP é um processo
`node ./server.mjs` que fala JSON-RPC por stdio.

Depois da instalação, o Desktop reconhece o plugin e os servidores MCP dele entram no catálogo
de ferramentas da **sessão seguinte**.

O código-fonte do plugin fica em `D:\Projetos\mcode-suite\packages\redis`. Para
reinstalar depois de mudar o código, rode `npm run build` e `npm run install:plugins` de novo,
na raiz da suíte.

## 2. Configuração

A configuração é um **arquivo JSON do usuário**, fora do pacote do plugin e fora do
repositório:

- `~/.mcode-suite/redis.json` (padrão);
- ou o caminho apontado por `MCODESUITE_REDIS_CONFIG`;
- a pasta base pode ser trocada por `MCODESUITE_HOME`.

O arquivo é lido quando o servidor MCP sobe. Uma configuração inválida (campo fora da faixa,
tipo errado) é reportada em `stderr` e o servidor sobe sem as ferramentas do plugin, em vez de
derrubar o processo.

### Campos aceitos

| Bloco | Campo | Padrão | Faixa / valores |
| :--- | :--- | :--- | :--- |
| `connections[]` | `name` | — | **Obrigatório**; identifica a conexão |
| | `url` | — | `redis://` ou `rediss://`; os campos individuais têm prioridade |
| | `host` | `127.0.0.1` | |
| | `port` | `6379` (`6380` com TLS) | 1–65535 |
| | `username` | `''` | Redis 6+ com ACL |
| | `password` | `''` | Ou `MCODESUITE_REDIS_PASSWORD_<NOME>` |
| | `db` | `0` | ≥ 0 |
| | `keyPrefix` | `''` | Namespace das chaves desta conexão |
| | `tls` | `false` | Booleano ou `{ ca, cert, key, rejectUnauthorized }` |
| | `readOnly` | `false` | Trava de somente leitura só nesta conexão |
| `pool` | `min` | 2 | 0–64 (conexões aquecidas no segmento `default`) |
| | `max` | 16 | 1–256 (teto do pool inteiro, somando os segmentos) |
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
| Global | `readOnly` | `false` | Recusa toda ferramenta de escrita |
| | `writeApproval` | `true` | Exige confirmação antes de cada escrita |
| | `maxKeys` | 500 | Teto de chaves por varredura (1–100000) |

### Exemplo genérico

```json
{
  "connections": [
    {
      "name": "cache",
      "host": "redis.internal",
      "port": 6379,
      "username": "default",
      "db": 0,
      "keyPrefix": "cache:",
      "tls": false,
      "readOnly": false
    }
  ],
  "tools": { "enabled": true, "allowDestructive": false },
  "writeApproval": true,
  "maxKeys": 500
}
```

### Exemplo real do ambiente CloudPilot

```json
{
  "connections": [
    {
      "name": "cloudpilot",
      "host": "127.0.0.1",
      "port": 16379,
      "username": "",
      "password": "",
      "db": 0,
      "keyPrefix": "",
      "tls": false,
      "readOnly": true
    }
  ],
  "pool": { "min": 1, "max": 8, "idleTimeoutMs": 30000, "healthCheckMs": 15000 },
  "executor": { "coreSize": 4, "maxSize": 16, "queueCapacity": 256, "timeoutMs": 5000 },
  "codec": { "value": "json", "typeHint": false },
  "lock": { "defaultTtlMs": 30000, "watchdogIntervalMs": 1000, "renewAheadMs": 10000, "releaseOnDispose": false },
  "tools": { "enabled": true, "allowDestructive": false },
  "readOnly": false,
  "writeApproval": true,
  "maxKeys": 200
}
```

### Senha

A senha nunca é gravada no repositório. Ela vem da variável de ambiente
`MCODESUITE_REDIS_PASSWORD_<NOME DA CONEXÃO EM MAIÚSCULAS>`:

| Conexão | Variável |
| :--- | :--- |
| `cache` | `MCODESUITE_REDIS_PASSWORD_CACHE` |
| `cloudpilot` | `MCODESUITE_REDIS_PASSWORD_CLOUDPILOT` |

Caracteres fora de `A-Z`, `0-9` e `_` viram `_`. A precedência é: campo `password` do
arquivo → senha embutida na `url` → variável de ambiente. Sem `username`, o plugin usa
`AUTH <senha>` (o que o `requirepass` do Redis espera); com `username`, usa
`AUTH <usuário> <senha>` (a forma do ACL).

### Redis atrás de um túnel SSH

O plugin fala Redis puro (TCP) e **não** sabe abrir túnel SSH. No ambiente CloudPilot o túnel
é aberto por `D:\Projetos\Login-Cloud-Services.ps1`, que escuta em `127.0.0.1:16379` e
encaminha para o container `redis` no VPS. A conexão `cloudpilot` da configuração usa essa
porta.

**Se o túnel não estiver de pé, a conexão falha** com `ECONNREFUSED`: rode o script antes de
usar a conexão.

## 3. Primeiros passos

Sem nenhuma configuração, o plugin conecta no Redis local `127.0.0.1:6379`, banco 0, sem
senha. Isso basta para experimentar, mas quase nunca é o destino desejado — o `redis_list`
avisa quando o fallback local está em uso.

1. Escreva `~/.mcode-suite/redis.json` com a conexão que você quer usar.
2. Reinicie o plugin (reabra a sessão) para que o servidor MCP leia o arquivo.
3. Chame `redis_list` e confirme que a conexão aparece com `ok: true`.
4. Explore com `redis_scan` antes de escrever.

## 4. Ferramentas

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
válido; caso contrário, é gravado como texto. `ttlSeconds` é opcional; sem ele a chave não
expira.

### `redis_del`

Apaga uma ou mais chaves. É **destrutiva** e vem bloqueada: para liberá-la, ative
`tools.allowDestructive` na configuração. Mesmo liberada, ela passa pela aprovação de escrita.
O limite é de **1000 chaves por chamada** — apague em lotes menores.

### `redis_scan`

Varredura por cursor (`SCAN`), nunca `KEYS`. Aceita `match` (padrão glob) e `limit`. O
resultado é limitado por `maxKeys` (padrão 500) e a resposta diz `truncated: true` quando o
limite cortou a lista — nesse caso, refine o padrão para ver o resto.

### `redis_exists`, `redis_ttl`, `redis_type`

Leituras pontuais. `redis_ttl` devolve segundos; `-1` significa "sem expiração" e `-2`
significa "chave inexistente".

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
[seção 9](#9-lock-distribuído).

## 5. Aprovação de escrita

As ferramentas de escrita (`redis_set`, `redis_hset`, `redis_incrby`), a destrutiva
(`redis_del`) e as de lock recebem, no schema MCP, o parâmetro booleano `confirm`.

Com `writeApproval` ligado (padrão), a primeira chamada **não executa**: devolve o texto
**CONFIRMACAO NECESSARIA**, com o destino, a chave (ou as chaves), o campo, o valor e o TTL.
Depois da confirmação do usuário, a mesma ferramenta é chamada de novo com `confirm: true` — e
só então executa.

O cartão de aprovação mostra o destino, a chave (ou as chaves), o campo, o valor e o TTL. Os
valores longos são truncados em 120 caracteres, e as quebras de linha viram `\n` para o cartão
não quebrar.

As ferramentas de leitura (`redis_list`, `redis_get`, `redis_scan`, `redis_exists`,
`redis_ttl`, `redis_type`, `redis_hgetall`) não têm `confirm`: vão direto.

`redis_lock` e `redis_unlock` recebem o parâmetro por uniformidade do schema, mas **não pedem
confirmação**: exigir aprovação em cada passo tornaria o par aquisição/liberação impraticável.
Elas seguem o modo somente leitura.

## 6. Proteções de escrita

Três camadas independentes, combináveis:

| Proteção | Onde | Efeito |
| :--- | :--- | :--- |
| Somente leitura global | `readOnly` | Todas as ferramentas de escrita são recusadas, inclusive as de lock |
| Somente leitura por conexão | `readOnly` na conexão | A escrita é recusada só naquela conexão; as outras seguem normais |
| Aprovação de escrita | `writeApproval` (ligado por padrão) | A escrita vira um cartão de confirmação com conexão, chave e valor |
| Ferramenta destrutiva | `tools.allowDestructive` (desligado por padrão) | `redis_del` é recusada |

O interruptor geral `tools.enabled` desliga **todas** as ferramentas, de leitura inclusive.

A recusa vem com o motivo e o próximo passo. Não contorne tentando outra ferramenta: se a
conexão está em somente leitura, até o `redis_lock` é recusado.

## 7. Várias conexões

Cada conexão tem nome, e é por ele que o modelo escolhe o destino (parâmetro `connection` nas
ferramentas).

```json
{
  "connections": [
    { "name": "cache", "host": "redis.internal", "port": 6379, "db": 0, "keyPrefix": "cache:" },
    { "name": "sessoes", "host": "redis-sessions.internal", "port": 6380, "tls": true, "readOnly": true }
  ]
}
```

Pontos importantes:

- **Nome é obrigatório** e único (a comparação ignora maiúsculas). Nome repetido derruba a
  configuração.
- **URI e campos individuais**: quando ambos estão preenchidos, os campos individuais (host,
  porta, banco) têm prioridade; a URI preenche o que ficou em branco.
- **Prefixo de chaves**: cada conexão tem o seu. Duas conexões apontando para a mesma instância
  não se misturam.
- **Conexão inexistente**: pedir uma conexão pelo nome que não existe é recusado, com a
  instrução de chamar `redis_list` para ver os nomes.

## 8. Codec e namespaces

`codec.value` define como os valores são gravados:

| Valor | Comportamento |
| :--- | :--- |
| `json` (padrão) | `JSON.stringify` na escrita, `JSON.parse` na leitura. Objetos, arrays, números e booleanos voltam como são |
| `string` | Texto puro, sem parsing. Use quando os valores são tokens, identificadores ou HTML |
| `raw` | Binário (Buffer/Uint8Array). Só faz sentido com dados binários |

`codec.typeHint` embute uma dica `@type` no JSON, permitindo o round-trip de `Date`, `Map`, `Set`
e `Buffer`. Sem a dica, uma `Date` volta como string ISO.

> O codec é aplicado **por conexão** no que se refere ao valor, e o prefixo de chaves é aplicado
> sempre. Não misture codecs na mesma chave.

## 9. Lock distribuído

O fluxo com as ferramentas é:

1. `redis_lock` com a chave e o TTL desejado (`ttlSeconds`, padrão 30);
2. o plugin devolve `acquired: true` e um **token opaco** (ou `acquired: false`, quando outra
   sessão já detém o lock);
3. `redis_unlock` com a mesma chave e o token, ao terminar a região crítica.

Garantias:

- A aquisição é atômica (`SET chave token NX PX ttl`).
- A liberação e a renovação usam scripts Lua que **conferem o token**: um dono nunca apaga nem
  estende um lock que outra pessoa já adquiriu.
- A renovação é automática enquanto o processo retém o lock, para que uma região crítica longa
  não perca o lock por expiração do TTL. A renovação começa quando o TTL está a menos de
  `renewAheadMs` do fim, e nunca antes de metade do TTL.
- Se `acquired` vier `false`, outra sessão já detém o lock: não tente de novo em laço.
- Por padrão, o desligamento **não** libera os locks: eles expiram sozinhos. Para liberar
  ativamente, use `lock.releaseOnDispose: true`.

## 10. Pool e executor

O pool mantém conexões vivas sem deixá-las crescer sem parar:

| Parâmetro | Padrão | Efeito |
| :--- | :--- | :--- |
| `pool.min` | 2 | Conexões mantidas abertas (segmento `default`) |
| `pool.max` | 16 | Teto de conexões simultâneas do pool |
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

A repetição automática vale apenas para operações idempotentes (`GET`, `SET`, `EXISTS`,
`DEL`…). `INCRBY` nunca é repetido, para não duplicar o efeito.

Quando um comando estoura o tempo limite, a conexão em uso é derrubada na hora (em vez de voltar
ao pool) e o erro explica o próximo passo.

Cada ferramenta também tem o seu próprio tempo limite: 30 segundos para `redis_list` e
`redis_scan`, 15 segundos para as demais.

## 11. Uso como biblioteca

O núcleo (`mcode-redis/core`) não depende do host e pode ser usado direto no seu código:

```ts
import { createRedis, resolveConfig } from 'mcode-redis/core'

const cfg = resolveConfig({ connections: [{ name: 'cache', host: '127.0.0.1' }] })
const redis = createRedis({
  connection: cfg.connections[0],
  pool: cfg.pool,
  executor: cfg.executor,
  codec: cfg.codec,
  lock: cfg.lock,
})
await redis.start()
await redis.set('saudacao', { texto: 'olá' }, { ex: 60 })
await redis.lock.withLock('recurso', async () => {
  // região crítica protegida por lock distribuído
})
await redis.dispose()
```

## 12. Diagnóstico

| Sintoma | Causa provável | Solução |
| :--- | :--- | :--- |
| `redis_list` mostra `127.0.0.1:6379` sem você ter configurado nada | Nenhuma conexão externa configurada | Adicione `connections` em `~/.mcode-suite/redis.json` e reinicie o plugin |
| `ECONNREFUSED` | Serviço parado, host/porta errados, firewall ou túnel SSH caído | Verifique o destino com `redis_list`; no ambiente CloudPilot, rode `D:\Projetos\Login-Cloud-Services.ps1` |
| `ENOTFOUND` / falha de DNS | Nome do host incorreto ou DNS indisponível | Confira a grafia do host na configuração |
| `NOAUTH` / `WRONGPASS` | Credenciais incorretas | Defina `MCODESUITE_REDIS_PASSWORD_<NOME>` ou corrija o campo `password` |
| `LOADING` / `MISCONF` / `READONLY` | O servidor recusou a escrita: ainda carregando o dump, sem memória (`maxmemory`) ou em réplica | Verifique o estado do servidor antes de repetir |
| `ERR value is not an integer` no `redis_incrby` | A chave foi gravada com `redis_set` e é texto JSON | Use uma chave criada pelo `redis_incrby`, ou `codec.value: string` |
| Tempo limite estourado | Redis lento ou inalcançável | Confira a rede e a carga do servidor; aumente `executor.timeoutMs` |
| `redis_del` recusado | Ferramenta destrutiva bloqueada | Ative `tools.allowDestructive` na configuração |
| `Nenhuma conexão Redis chamada "X" foi encontrada` | Nome de conexão inexistente | Chame `redis_list` para ver os nomes disponíveis |
| Todas as ferramentas recusadas | `tools.enabled: false` | Ative `tools.enabled` na configuração |

Todas as mensagens de erro do plugin trazem uma linha **"Próximo passo"** com a ação sugerida.
