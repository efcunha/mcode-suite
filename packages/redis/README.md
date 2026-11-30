<p align="center">
  <img src="assets/cover.png" alt="Capa do plugin Redis" width="720">
<p align="center">
  <picture>
    <source media="(max-width: 700px) and (prefers-color-scheme: dark)" srcset="docs/assets/intro/workflow-ptbr-mobile-dark.svg">
    <source media="(max-width: 700px)" srcset="docs/assets/intro/workflow-ptbr-mobile-light.svg">
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/intro/workflow-ptbr-dark.svg">
    <img alt="Fluxo de uso do plugin Redis" src="docs/assets/intro/workflow-ptbr-light.svg" width="1200">
  </picture>
</p>


</p>


# Redis — plugin para o MiniMax Code

**Português (Brasil)** · [English](README.en.md)

> **Cache e datastore Redis para o agente: leitura e escrita com pool limitado, lock distribuído e aprovação antes de cada escrita.**

Plugin local do **MiniMax Code** que expõe o Redis como **servidor MCP stdio**, com treze
ferramentas: várias conexões, pool de conexões limitado e testado por `PING`, varredura segura
por cursor (nunca `KEYS`), codec de valores por conexão, lock distribuído com renovação
automática e três camadas independentes de proteção contra escrita acidental.

O código-fonte vive em `D:\Projetos\mcode-suite\packages\redis` e é empacotado como o
MiniMax Plugin `mcode-redis`.

## Recursos

| Módulo | Principais capacidades |
| :--- | :--- |
| **Várias conexões** | Configure quantas instâncias quiser (`cache`, `sessoes`, `fila`…). Cada uma tem host/porta/banco, TLS, prefixo de namespace e trava de somente leitura; a senha vem do ambiente (`MCODESUITE_REDIS_PASSWORD_<NOME>`) |
| **Pool limitado e saudável** | Conexões aquecidas até `pool.min`, teto em `pool.max`, teste de saúde com `PING` e descarte das conexões ociosas que passam do tempo — o `connected_clients` do Redis não cresce sem parar |
| **Governança de comandos** | Teto de operações em voo, fila com contrapressão, tempo limite por comando e repetição automática **somente** de operações idempotentes (`INCRBY` nunca é repetido) |
| **Varredura segura** | `redis_scan` usa o cursor do `SCAN`, respeita o limite de chaves e informa quando o resultado foi truncado. O `KEYS`, que bloqueia o servidor, não é exposto |
| **Lock distribuído** | Aquisição atômica (`SET NX PX`), liberação e renovação por script Lua que confere o token, e uma rotina que renova os locks retidos para que uma região crítica longa nunca perca o lock por expiração do TTL |
| **Três camadas de proteção** | Modo somente leitura (global e por conexão), aprovação humana antes de cada escrita (com a conexão, a chave e o valor no cartão) e bloqueio das ferramentas destrutivas (`redis_del` vem desligado) |

## Instalação no MiniMax Code

O plugin é empacotado a partir da suíte `mcode-suite` e copiado para a pasta de plugins do
MiniMax Code. Na raiz da suíte (`D:\Projetos\mcode-suite`):

```bash
npm run build             # empacota plugins/<pacote>/ (manifesto + server.mjs)
npm run install:plugins   # copia para C:\Users\ECUNHA\.minimax\plugins
```

O pacote instalado é `C:\Users\ECUNHA\.minimax\plugins\mcode-redis` — o nome vem de
`packages/redis/plugin/.minimax-plugin/plugin.json`.

Depois da instalação, o Desktop reconhece o plugin e os servidores MCP dele entram no catálogo
de ferramentas da **sessão seguinte**.

### Reinstalar depois de mudar o código

Rode `npm run build` e `npm run install:plugins` de novo, na raiz da suíte. O passo de
instalação limpa o conteúdo do destino antes de copiar, então a reinstalação é completa.

## Configuração

A configuração é um **arquivo JSON do usuário**, fora do pacote do plugin e do repositório:

- `~/.mcode-suite/redis.json` (padrão);
- ou o caminho apontado por `MCODESUITE_REDIS_CONFIG`;
- a pasta base pode ser trocada por `MCODESUITE_HOME`.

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
  "pool": {
    "min": 2,
    "max": 16,
    "idleTimeoutMs": 30000,
    "healthCheckMs": 15000
  },
  "executor": {
    "coreSize": 8,
    "maxSize": 32,
    "queueCapacity": 1024,
    "timeoutMs": 3000,
    "rejectPolicy": "abort",
    "retry": { "maxAttempts": 3, "backoffMs": 200 }
  },
  "codec": {
    "value": "json",
    "typeHint": false
  },
  "lock": {
    "defaultTtlMs": 30000,
    "watchdogIntervalMs": 1000,
    "renewAheadMs": 10000,
    "releaseOnDispose": false
  },
  "tools": {
    "enabled": true,
    "allowDestructive": false
  },
  "readOnly": false,
  "writeApproval": true,
  "maxKeys": 500
}
```

### Exemplo real do ambiente CloudPilot

No ambiente CloudPilot o Redis vive no VPS e é alcançado por um túnel SSH local
(`127.0.0.1:16379`). A conexão `cloudpilot` aponta para essa porta:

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

### Senha por variável de ambiente

A senha **não entra no repositório**. Use a variável de ambiente
`MCODESUITE_REDIS_PASSWORD_<NOME DA CONEXÃO EM MAIÚSCULAS>` — para a conexão `cloudpilot`,
`MCODESUITE_REDIS_PASSWORD_CLOUDPILOT`; para a conexão `cache`,
`MCODESUITE_REDIS_PASSWORD_CACHE`. Caracteres fora de `A-Z`, `0-9` e `_` viram `_`.

A precedência da senha é: campo `password` do arquivo → senha embutida na `url` →
variável de ambiente.

### Redis atrás de um túnel SSH

O plugin fala Redis puro (TCP): ele não abre túnel SSH por conta própria. No ambiente
CloudPilot o túnel é aberto por `D:\Projetos\Login-Cloud-Services.ps1`, que escuta em
`127.0.0.1:16379` e encaminha para o container `redis` no VPS. **Se o túnel não estiver de
pé, a conexão falha** com `ECONNREFUSED` — rode o script antes de usar a conexão
`cloudpilot`.

## Ferramentas

| Ferramenta | O que faz | Confirmação |
| :--- | :--- | :--- |
| `redis_list` | Lista as conexões, testa cada uma com `PING` e mostra as proteções em vigor | não |
| `redis_get` | Lê uma chave e a devolve desserializada conforme o codec | não |
| `redis_set` | Grava uma chave, com TTL opcional | **sim** |
| `redis_del` | Apaga uma ou mais chaves | **sim** + exige `allowDestructive` |
| `redis_scan` | Varredura por cursor, com limite de chaves | não |
| `redis_exists` / `redis_ttl` / `redis_type` | Existência, tempo de expiração e tipo do dado | não |
| `redis_hgetall` | Leitura dos campos de um hash | não |
| `redis_hset` | Escrita de um campo de hash | **sim** |
| `redis_incrby` | Incrementa (ou decrementa) um contador atômico | **sim** |
| `redis_lock` / `redis_unlock` | Lock distribuído com token opaco | não |

## Aprovação de escrita

As ferramentas de escrita (`redis_set`, `redis_hset`, `redis_incrby`), a destrutiva
(`redis_del`) e as de lock recebem no schema MCP o parâmetro booleano `confirm`. Quando
`writeApproval` está ligado (padrão), a primeira chamada devolve
**CONFIRMACAO NECESSARIA** com o destino, a chave e o valor; só executa depois da confirmação
do usuário, repetindo a mesma chamada com `confirm: true`.

As ferramentas de leitura não têm `confirm`. `redis_lock` e `redis_unlock` recebem o
parâmetro por uniformidade do schema, mas **não exigem confirmação**: elas seguem o modo
somente leitura e são primitivas de coordenação com TTL.

## Checklist rápido de problemas comuns

| Sintoma | Causa provável | Solução |
| :--- | :--- | :--- |
| `redis_list` mostra `127.0.0.1:6379` sem você ter configurado nada | Nenhuma conexão externa configurada | Adicione `connections` em `~/.mcode-suite/redis.json` e reinicie o plugin |
| `ECONNREFUSED` | Serviço Redis parado, host/porta errados ou túnel SSH caído | Confira o destino com `redis_list`; no ambiente CloudPilot, rode `D:\Projetos\Login-Cloud-Services.ps1` |
| `NOAUTH` / falha de autenticação | Credenciais incorretas | Defina `MCODESUITE_REDIS_PASSWORD_<NOME>` ou corrija o campo `password` |
| `ERR value is not an integer or out of range` no `redis_incrby` | A chave foi gravada com `redis_set` (JSON), e não é um contador | Use uma chave criada pelo próprio `redis_incrby`, ou troque `codec.value` para `string` |
| `redis_del` recusado | Ferramenta destrutiva bloqueada por padrão | Ative `tools.allowDestructive` na configuração |
| Escrita recusada | Modo somente leitura global ou da conexão | Revise `readOnly` (global e por conexão) |
| A escrita volta pedindo confirmação | `writeApproval` ligado (padrão) | Confirme com o usuário e repita com `confirm: true` |

## Documentação

- [Guia de uso](docs/USAGE.md) · [Referência completa](docs/REFERENCE.pt-BR.md) · [Notas de versão](CHANGELOG.md)
- Suíte: [visão geral da mcode-suite](../../README.md)

## License

[MIT](LICENSE)
