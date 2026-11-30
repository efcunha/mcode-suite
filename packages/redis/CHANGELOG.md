# Changelog

Todas as mudanças relevantes deste plugin são anotadas aqui. O formato segue o
[Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o versionamento é o
[SemVer](https://semver.org/lang/pt-BR/).

## [Não publicado]

## [0.1.0] — 2026-11-29

### Adicionado

- Plugin `mcode-redis` para o o host original (`>=0.2.2-rc.3`), com núcleo independente do host
  (`mcode-redis/core`).
- Várias conexões Redis, cada uma com host/porta/banco, TLS, prefixo de namespace, trava de
  somente leitura e senha por campo mascarado ou variável de ambiente
  `DSH_REDIS_PASSWORD_<NOME>`.
- Pool de conexões limitado (`min`/`max`), com teste de saúde por `PING` e descarte das conexões
  ociosas que passam do tempo.
- Executor de comandos com teto de operações em voo, fila com contrpressão, tempo limite por
  comando e repetição automática apenas de comandos idempotentes.
- Codec de valores (`json`, `string`, `raw`) com dica de tipo opcional para `Date`, `Map`, `Set` e
  `Buffer`.
- Operações por tipo de dado: chaves, strings, hashes, listas, conjuntos e conjuntos ordenados,
  além de `pipeline()` e `multi()`.
- Varredura por cursor (`SCAN`) com limite de chaves; o comando `KEYS` não é exposto.
- Lock distribuído com aquisição atômica, liberação e renovação por script Lua com conferência de
  token, e rotina de renovação (watchdog) para os locks retidos por este processo.
- Treze ferramentas visíveis ao modelo: `redis_list`, `redis_get`, `redis_set`, `redis_del`,
  `redis_scan`, `redis_exists`, `redis_ttl`, `redis_type`, `redis_hgetall`, `redis_hset`,
  `redis_incrby`, `redis_lock` e `redis_unlock`.
- Três camadas de proteção de escrita: modo somente leitura (global e por conexão), aprovação
  humana antes de cada escrita (com conexão, chave e valor no cartão) e bloqueio das ferramentas
  destrutivas.
- As negações de somente leitura e de ferramenta destrutiva são aplicadas pelo `ctx.tools.guard`
  do host, que é monotônico: nenhum listener posterior pode transformar a negação em permissão.
- Painel de configurações visual (DSH "Configurações → Redis") com teste de conectividade em um
  clique, edição e remoção de conexões e edição das proteções; as alterações aplicam na hora,
  sem reiniciar o DSH.
- Rotação a quente: salvar no painel recria apenas o pool das conexões alteradas. O registro é
  dono do ciclo de vida de cada serviço: o pool é aquecido e a rotina de renovação dos locks
  entra em funcionamento junto.
- Esquema de configuração `volatile` para o Config nativo do host, com descrições em português.
- Mensagens de erro com linha de "Próximo passo" para as falhas mais comuns (conexão recusada,
  DNS, tempo limite, autenticação, somente leitura, memória e contador inválido).
- 178 testes automatizados cobrindo configuração, codec, pool, executor, operações, lock,
  ferramentas, gate de aprovação, manifesto, backend de configurações e integração contra um
  Redis 7 real.
- Documentação do uso atrás de um túnel SSH: o plugin fala Redis puro (TCP) e não abre túnel
  por conta própria; a conexão aponta para a porta local do túnel.

### Verificado contra o Redis de produção

O plugin foi implantado contra o Redis do CloudPilot, que fica na rede privada de uma VPS e não
é exposto publicamente. O caminho é um túnel SSH sobre um sidecar `socat` no VPS, no mesmo
desenho já usado pelo `mcode-sql` para o PostgreSQL. As 14 verificações de integração passaram
contra esse Redis, e no host as 13 ferramentas foram registradas com a conexão marcada como
somente leitura.

[Não publicado]: https://github.com/efcunha/dsh-database/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/efcunha/dsh-database/releases/tag/mcode-redis-v0.1.0
