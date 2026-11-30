---
name: redis
description: Use quando a tarefa envolver Redis - listar conexoes configuradas, ler ou gravar chaves, inspecionar TTL/tipo/hash, fazer varredura de chaves, contar com INCRBY, apagar chaves ou adquirir e liberar um lock distribuido. Tambem quando o usuario falar em "Redis", "cache", "chave", "TTL" ou "lock distribuido".
---

# Redis

Treze ferramentas de Redis: pool de conexoes
limitado, codec de valores por conexao, tres camadas de protecao de escrita (somente leitura
global e por conexao, aprovacao de escrita e bloqueio das ferramentas destrutivas) e lock
distribuido com renovacao automatica.

## Antes de comecar

1. Chame `redis_list`: ela mostra as conexoes configuradas, o destino de cada uma
   (host:porta/banco), o prefixo de chaves, o modo somente leitura, o TLS e o resultado do
   PING. E o diagnostico do ambiente inteiro.
2. Se aparecer `127.0.0.1:6379` sem voce ter configurado nada, o plugin esta no fallback
   local automatico. Isso nao e' um erro, mas quase nunca e' o destino desejado: configure a
   conexao real (secao "Configuracao" abaixo).
3. Escolha o destino pelo parametro `connection` (nome da conexao). Sem ele, vale a primeira
   conexao da configuracao.

## Ferramentas

| Ferramenta | Uso |
| :-- | :-- |
| `redis_list` | Estado das conexoes, destino, protecoes em vigor e PING de cada uma |
| `redis_get` | Le a chave e devolve o valor **decodificado** conforme o codec da conexao |
| `redis_set` | Grava a chave (`value` em texto, interpretado como JSON quando valido); `ttlSeconds` opcional |
| `redis_del` | Apaga uma ou varias chaves - **destrutiva**, bloqueada por configuracao |
| `redis_scan` | Varredura por cursor (SCAN, nunca KEYS); aceita `match` e `limit` |
| `redis_exists` | Se a chave existe |
| `redis_ttl` | Segundos ate expirar (-1 = sem expiracao, -2 = chave inexistente) |
| `redis_type` | Tipo do valor guardado na chave |
| `redis_hgetall` | Todos os campos do hash |
| `redis_hset` | Grava um campo do hash |
| `redis_incrby` | Incrementa (ou decrementa, com valor negativo) um contador de forma atomica |
| `redis_lock` | Adquire o lock distribuido e devolve o token opaco |
| `redis_unlock` | Libera o lock, conferindo o token |

## Como pedir aprovacao

As ferramentas de escrita (`redis_set`, `redis_hset`, `redis_incrby`, `redis_del`) e as
de lock recebem o parametro booleano `confirm`. Quando a chamada voltar com
"CONFIRMACAO NECESSARIA":

1. mostre ao usuario o motivo devolvido (conexao de destino, chave, valor, TTL) e **pergunte**;
2. so depois da resposta afirmativa, chame a mesma ferramenta com `confirm: true`;
3. se o usuario recusar, nao repita a chamada.

As ferramentas de leitura (`redis_list`, `redis_get`, `redis_scan`, `redis_exists`,
`redis_ttl`, `redis_type`, `redis_hgetall`) nao tem `confirm`: vao direto.

## Protecoes de escrita

| Protecao | Configuracao | Efeito |
| :-- | :-- | :-- |
| Somente leitura global | `readOnly: true` | Recusa toda escrita, inclusive o lock |
| Somente leitura por conexao | `readOnly` na conexao | Recusa a escrita so naquela conexao |
| Aprovacao de escrita | `writeApproval` (ligado por padrao) | A escrita vira cartao de confirmacao |
| Ferramenta destrutiva | `tools.allowDestructive` (desligado por padrao) | `redis_del` e recusada |

A recusa vem com o motivo e o proximo passo. Nao contorne tentando outra ferramenta: se a
conexao esta em somente leitura, ate o `redis_lock` e recusado.

## Lock distribuido

`redis_lock` devolve um token opaco; `redis_unlock` exige esse token e so libera o lock se
ele ainda for seu (a liberacao confere o token em script Lua, como a renovacao).

- Ele **nao pede confirmacao**: e uma primitiva de coordenacao com TTL, e exigir aprovacao em
  cada passo tornaria o par aquisicao/liberacao impraticavel. Ele segue o modo somente leitura.
- A renovacao e automatica enquanto o processo retem o lock, para que uma regiao critica longa
  nao perca o lock por expiracao.
- Sempre libere com `redis_unlock` passando o token, ao terminar a regiao critica.
- Se `acquired` vier `false`, outra sessao ja detem o lock: nao tente de novo em laco.

## Boas praticas

- `redis_incrby` exige que a chave guarde um inteiro. Uma chave criada por `redis_set` com o
  codec `json` fica como texto JSON (`"1"`) e o Redis recusa com
  `ERR value is not an integer`: use uma chave criada pelo proprio `redis_incrby`, ou
  `codec.value: string`.
- `redis_scan` e limitado por `maxKeys` (500 por padrao) e avisa quando a lista foi truncada:
  refine o `match` em vez de repetir a mesma varredura.
- `redis_del` apaga no maximo 1000 chaves por chamada: apague em lotes menores.
- Codec: `json` (padrao) faz parse/stringify, `string` guarda texto puro, `raw` guarda
  binario. Nao misture codecs na mesma chave.

## Configuracao

O plugin le a configuracao do arquivo JSON do usuario, fora do pacote:

- `~/.mcode-suite/redis.json` (ou o caminho apontado por `MCODESUITE_REDIS_CONFIG`).

Exemplo:

```json
{
  "connections": [
    { "name": "cache", "host": "redis.internal", "port": 6379, "db": 0, "keyPrefix": "cache:" }
  ],
  "tools": { "allowDestructive": false },
  "writeApproval": true
}
```

A senha nao entra no arquivo: use a variavel de ambiente
`MCODESUITE_REDIS_PASSWORD_<NOME DA CONEXAO EM MAIUSCULAS>` (para a conexao `cache`,
`MCODESUITE_REDIS_PASSWORD_CACHE`). O plugin fala Redis puro
(TCP): para um Redis que so existe na rede privada de outra maquina, abra um tunel SSH e aponte
a conexao para a porta local.

No ambiente CloudPilot, o tunel do Redis ja existe: e aberto por
`D:\Projetos\Login-Cloud-Services.ps1` e escuta em `127.0.0.1:16379`, encaminhando para o
container `redis` no VPS. A conexao `cloudpilot` da configuracao usa essa porta.

## Quando a configuracao falta

- Sem arquivo de configuracao, o plugin conecta no Redis local `127.0.0.1:6379`, banco 0, sem
  senha. As ferramentas de leitura funcionam; as escritas falham com `NOAUTH` ou
  `ECONNREFUSED`.
- `NOAUTH` / `WRONGPASS`: credencial errada - ajuste a senha no arquivo ou defina
  `MCODESUITE_REDIS_PASSWORD_<NOME>`.
- `ECONNREFUSED`: servico parado, host/porta errados ou firewall - confira o destino com
  `redis_list`.
- `Nenhuma conexao Redis chamada X foi encontrada`: o nome da conexao nao existe - use
  `redis_list` para ver os nomes.
- `Ferramenta destrutiva bloqueada`: falta `tools.allowDestructive: true` na configuracao.
- `Erro de configuracao` no log do servidor: o JSON tem campo invalido (porta, pool, timeout).
  O plugin sobe sem as ferramentas ate a configuracao ser corrigida.
