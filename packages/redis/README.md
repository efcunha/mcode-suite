**Português (Brasil)** · [English](README.en.md)

# Redis

> **Cache e datastore Redis para o agente: leitura e escrita com pool limitado, lock distribuído e aprovação antes de cada escrita.**

Plugin de Redis para o DeepSeek Harness (`>=0.2.2-rc.3`) com várias conexões, pool de conexões limitado e com teste de saúde, varredura segura por cursor (nunca `KEYS`), lock distribuído com renovação automática, painel visual de configurações que se aplica na hora e três camadas independentes de proteção contra escrita acidental.

## Recursos

| Módulo | Principais capacidades |
| :--- | :--- |
| **Várias conexões** | Configure quantas instâncias quiser (`cache`, `sessoes`, `fila`…). Cada uma tem host/porta/banco, TLS, prefixo de namespace e trava de somente leitura; a senha vem de um campo mascarado ou de `DSH_REDIS_PASSWORD_<NOME>` |
| **Pool limitado e saudável** | Conexões aquecidas até `pool.min`, teto em `pool.max`, teste de saúde com `PING` e descarte das conexões ociosas que passam do tempo — o `connected_clients` do Redis não cresce sem parar |
| **Governança de comandos** | Teto de operações em voo, fila com contrapressão, tempo limite por comando e repetição automática **somente** de comandos idempotentes (`INCR` nunca é repetido) |
| **Varredura segura** | `redis_scan` usa o cursor do `SCAN`, respeita o limite de chaves e informa quando o resultado foi truncado. O `KEYS`, que bloqueia o servidor, não é exposto |
| **Lock distribuído** | Aquisição atômica (`SET NX PX`), liberação e renovação por script Lua que confere o token, e uma rotina que renova os locks retidos para que uma região crítica longa nunca perca o lock por expiração do TTL |
| **Três camadas de proteção** | Modo somente leitura (global e por conexão), aprovação humana antes de cada escrita (com a conexão, a chave e o valor no cartão) e bloqueio das ferramentas destrutivas (`redis_del` vem desligado) |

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

## Comece em 3 passos

1. **Configure a conexão**: abra **Configurações do DSH → Redis** (também acessível por **Configurações → Plugins integrados → Redis** ou **Plugins → Redis (`dsh-redis`)**), preencha host/porta/banco e clique em **Testar**. Sem configurar nada, o plugin usa o Redis local `127.0.0.1:6379/0`.
2. **Explore antes de escrever**: peça a lista das conexões e a varredura das chaves (`redis_list` e `redis_scan`) para saber o que existe.
3. **Escreva com aprovação**: as gravações passam por um cartão de confirmação que mostra a conexão, a chave e o valor. Desligar `readOnly` e `writeApproval` torna as escritas imediatas, mas irreversíveis.

### Prompts prontos para copiar

- **Diagnóstico**: `Liste minhas conexões Redis e teste a conectividade de cada uma.`
- **Inventário seguro**: `Varredura as chaves com o padrão ` + "`sessao:*`" + ` e me diga quantas existem e o que guardam.`
- **Escrita com revisão**: `Grave em ` + "`contador:pedidos`" + ` o valor 10 e depois me devolva o TTL da chave.`

## Ferramentas

| Ferramenta | O que faz | Confirmação |
| :--- | :--- | :--- |
| `redis_list` | Lista as conexões, testa cada uma com `PING` e mostra as proteções em vigor | não |
| `redis_get` | Lê uma chave e a devolve desserializada | não |
| `redis_set` | Grava uma chave, com TTL opcional | **sim** |
| `redis_del` | Apaga uma ou mais chaves | **sim** + exige `allowDestructive` |
| `redis_scan` | Varredura por cursor, com limite de chaves | não |
| `redis_exists` / `redis_ttl` / `redis_type` | Existência, tempo de expiração e tipo do dado | não |
| `redis_hgetall` / `redis_hset` | Leitura e escrita de campos de hash | `hset`: **sim** |
| `redis_incrby` | Incrementa (ou decrementa) um contador atômico | **sim** |
| `redis_lock` / `redis_unlock` | Lock distribuído com token opaco | não |

## Configuração

Tudo é configurável por **Configurações do DSH → Redis** (aplica na hora, sem reiniciar) ou pelo `cordis.patch.yml` do seu profile:

```yaml
- id: redis
  name: 'dsh-redis'
  config:
    connections:
      - name: cache
        host: redis.internal
        port: 6379
        username: default
        password: <do secret manager>   # ou a variável DSH_REDIS_PASSWORD_CACHE
        db: 0
        keyPrefix: 'cache:'             # namespace das chaves desta conexão
        tls: false
        readOnly: false                 # trava somente leitura só desta conexão
    pool:
      min: 2
      max: 16
      idleTimeoutMs: 30000
      healthCheckMs: 15000
    executor:
      coreSize: 8
      maxSize: 32
      queueCapacity: 1024
      timeoutMs: 3000
      rejectPolicy: abort               # abort | discardOldest | callerRuns
      retry:
        maxAttempts: 3
        backoffMs: 200
    codec:
      value: json                       # json | string | raw
      typeHint: false                   # embute @type para Date/Map/Set/Buffer
    lock:
      defaultTtlMs: 30000
      watchdogIntervalMs: 1000
      renewAheadMs: 10000
      releaseOnDispose: false
    tools:
      enabled: true
      allowDestructive: false           # bloqueia redis_del até ser liberado
    readOnly: false                     # true desabilita todas as ferramentas de escrita
    writeApproval: true                 # escrita pede aprovação antes
    maxKeys: 500                        # limite de chaves devolvidas por redis_scan
```

### Precedência entre a URI e os campos

Ao preencher a **URI de conexão** (`redis://…`) e os campos individuais (host, porta, banco), os **campos individuais têm prioridade**: a URI preenche apenas o que ficou em branco. A senha nunca é copiada da URI para a configuração salva — prefira o campo mascarado ou a variável de ambiente.

### Redis atrás de um túnel SSH

O plugin fala Redis puro (TCP): ele não abre túnel SSH por conta própria. Para um Redis que só
existe na rede privada de outra máquina, abra o túnel e aponte a conexão para a porta local:

```powershell
ssh -i $env:USERPROFILE\.ssh\id_ed25519_contabo -N `
  -L 127.0.0.1:16379:127.0.0.1:16379 admin@86.48.21.112
```

```yaml
- id: redis
  name: 'dsh-redis'
  config:
    connections:
      - name: cloudpilot
        host: 127.0.0.1
        port: 16379
        password: '<senha>'                 # ou DSH_REDIS_PASSWORD_CLOUDPILOT
        db: 0
        tls: false
        readOnly: true                     # consulta em produção sem alterar o estado
```

Sem `username`, o plugin usa `AUTH <senha>` (o que o `requirepass` espera); com `username`, usa
`AUTH <usuário> <senha>` (a forma do ACL). Para um Redis de produção, `readOnly: true` na conexão
e `allowDestructive: false` são as opções seguras: o agente lê, mas não altera nada.

## Checklist rápido de problemas comuns

| Sintoma | Causa provável | Solução |
| :--- | :--- | :--- |
| `redis_list` mostra `127.0.0.1:6379` sem você ter configurado nada | Nenhuma conexão externa configurada | Abra **Configurações do DSH → Redis**, adicione e teste a conexão e salve (aplica na hora) |
| `ECONNREFUSED` | Serviço Redis parado, host/porta errados ou firewall | Verifique host, porta e status do servidor; clique em **Testar** no painel |
| `NOAUTH` / falha de autenticação | Credenciais incorretas | Atualize a senha no painel (confirme com **Testar**) ou defina `DSH_REDIS_PASSWORD_<NOME>` |
| `ERR value is not an integer or out of range` no `redis_incrby` | A chave foi gravada com `redis_set` (JSON), e não é um contador | Use uma chave criada pelo próprio `redis_incrby`, ou troque `codec.value` para `string` |
| `redis_del` recusado | Ferramenta destrutiva bloqueada por padrão | Ative **Ferramentas destrutivas** em **Configurações → Redis** |
| Escrita bloqueada sob a política `never` | A sessão bloqueia os cartões de aprovação interativos | Volte ao modo interativo (`ask`) ou ative `readOnly` para fluxos somente leitura |

## Uso como biblioteca

O núcleo não depende do host DSH e pode ser usado direto no seu código:

```ts
import { createRedis } from 'dsh-redis/core'

const redis = createRedis({
  connection: { name: 'default', host: '127.0.0.1', port: 6379, username: '', password: '', db: 0, tls: false, keyPrefix: '', readOnly: false },
  pool: { min: 2, max: 16, idleTimeoutMs: 30_000, healthCheckMs: 15_000 },
  executor: { coreSize: 8, maxSize: 32, queueCapacity: 1024, timeoutMs: 3_000, rejectPolicy: 'abort', retry: { maxAttempts: 3, backoffMs: 200 } },
  codec: { value: 'json', typeHint: false },
  lock: { defaultTtlMs: 30_000, watchdogIntervalMs: 1_000, renewAheadMs: 10_000, releaseOnDispose: false },
})

await redis.start()
await redis.set('saudacao', { texto: 'olá' }, { ex: 60 })
await redis.lock.withLock('recurso', async () => {
  // região crítica protegida por lock distribuído
})
await redis.dispose()
```

Dentro do DSH, outras plugins do mesmo profile podem usar o serviço exposto em `ctx.redis`.

## Documentação e feedback

- [Guia de uso](docs/USAGE.md) · [Referência completa](docs/REFERENCE.pt-BR.md) · [Notas de versão](CHANGELOG.md)
- Suíte: [Guia de instalação e visão geral](https://github.com/efcunha/dsh-suite/blob/main/README.md)
- Estrelas, [issues](https://github.com/efcunha/dsh-suite/issues) e [PRs](https://github.com/efcunha/dsh-suite/pulls) são bem-vindos (remova as credenciais antes).

## License

[MIT](LICENSE)
