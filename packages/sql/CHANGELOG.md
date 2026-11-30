# Registro de alterações

[Visão geral](README.md) · [Guia de uso](docs/USAGE.md) · [Registro de validação](docs/VALIDATION.md) · [English](README.en.md)

> Cada versão traz a entrada em português do Brasil e, entre parênteses, a linha equivalente em inglês.

## 0.9.6-ptbr.1 (2026-11-28)

- Conversão do plugin para português do Brasil: interface do painel de configurações, descrições das ferramentas, mensagens de erro/validação, notas de aprovação e schema de configuração traduzidos.
- Metadados de exibição em pt-BR (`locale/pt-BR.json`, `locale/pt.json`); o painel passa a exibir português independentemente do idioma da interface do DSH.
- README, guia de uso e referência em português; diagramas de fluxo atualizados.
- Suíte de testes atualizada para os textos em português.

## 0.9.5 (2026-11-28)

- A página de detalhes agora preserva o resultado de verificações mais recentes: um polling lento que retorna depois não reverte mais a versão ou o estado da tarefa para um valor antigo. (The details page now keeps newer update-check results; a slow polling round that returns later no longer rolls the version or job status back to an old value.)

## 0.9.4 (2026-11-25)

- A URI de conexão SQL passa a ser marcada como campo secreto nas descrições genéricas de configuração e nas respostas de alteração; a rota antiga de configurações web passa a executar primeiro a autenticação do host, recusando a requisição quando ela falta ou falha, e só depois aplica as verificações de origem já existentes. (SQL connection URIs are marked as secret in generic settings descriptions and mutation responses; legacy Web settings requests now authenticate with the host before applying the existing request-origin checks, failing closed if authentication is unavailable.)

## 0.9.3 (2026-11-25)

- As operações de banco SQLite foram movidas para um subprocesso persistente: tempo limite e cancelamento do host passam a encerrar de fato consultas nativas longas e esperar a saída do processo, sem bloquear o host; as requisições de uma mesma conexão são serializadas e o cancelamento de uma requisição enfileirada não interrompe outras operações. (SQLite operations moved into a persistent child process so timeouts and host cancellation stop real native queries and await process exit without blocking the host; each connection is serialized and cancelling a queued request is isolated from other operations.)
- Após uma interrupção, as operações de escrita enfileiradas da sessão antiga não são reproduzidas automaticamente; bancos em arquivo podem ser reabertos com os dados já confirmados intactos, bancos em memória são explicitamente invalidados e o aviso de escrita incerta é preservado para que o chamador verifique o resultado antes de tentar de novo. (Queued writes are not replayed after a session reset; file databases reopen with committed data intact, interrupted memory databases are explicitly invalidated, and uncertain-write warnings are preserved so callers verify outcomes before retrying.)
- Conexões de MySQL/PostgreSQL do pool são descartadas após mudanças de estado da sessão, incluindo banco padrão, variáveis, objetos temporários e travas consultivas; scripts SQLite com falha reverteem apenas a transacción aberta pelo próprio script. (Pooled MySQL/PostgreSQL connections are discarded after session-state changes, including default databases, variables, temporary objects and advisory locks; failed SQLite scripts roll back only the transaction opened by the script itself.)

## 0.9.2 (2026-11-25)

- Corrigido o alinhamento de múltiplas colunas no formulário visual de configurações do banco de dados: `.mcode-sql-grid-2` e `.mcode-sql-grid-3` passaram a usar `align-items: start`, evitando que campos vizinhos com dicas ou caixas de "limpar senha" fiquem desalinhados na vertical. (Multi-column alignment in the visual Database Settings form is fixed by adding `align-items: start` to `.mcode-sql-grid-2` and `.mcode-sql-grid-3`, so adjacent inputs stay top-aligned when hints or checkboxes appear.)

## 0.9.1 (2026-11-23)

- Atualizados os comentários de configuração do `cordis.patch.yml` (com `url`, `ssl`, `readOnly` por conexão e `redactColumns`) e a documentação de referência bilíngue `docs/REFERENCE.{pt-BR,en}.md` (com o painel visual de configurações da v0.9.0, `redactColumns`, links de troca de idioma e a redação das atualizações automáticas de versão menor e de correção). (Updated `cordis.patch.yml` config comments (`url`, `ssl`, per-connection `readOnly`, `redactColumns`) and bilingual `docs/REFERENCE.{pt-BR,en}.md` (v0.9.0 visual Settings panel, `redactColumns`, peer language links, and compatible minor+patch auto-update wording).)

## 0.9.0 (2026-11-23)

- Corrigidos os problemas de validação de schema de ferramentas do host DSH 0.2.2 que provocavam rollback (#4, #5): as 4 ocorrências de `type: ['string', 'null']` na definição de saída do `sql_schema` foram trocadas por `oneOf: [{ type: 'string' }, { type: 'null' }]`, aceito pelo host, e a palavra-chave de restrição `minimum`, não suportada por `@deepseek-ai/dsh-tools`, foi removida de `sql_query.parameters.properties.limit` (a validação estrita de limites em runtime foi mantida). (Fix DSH 0.2.2 host schema failures (#4, #5): replace `type: ['string', 'null']` arrays in `sql_schema` outputs with `oneOf` and remove the unsupported `minimum` keyword on `sql_query.parameters.properties.limit`, keeping the runtime strict bound validation.)
- Corrigido o erro de carregamento de configuração do `@deepseek-ai/schemastery@3.19.0` (#5): removidas as restrições `.step(100)`, `.step(1000)` e `.step(1)`, que conflavam com `min(1)` e `min(5000)` — antes elas faziam o padrão `maxRows: 1000` ser rejeitado por `(1000 - 1) % 100 === 99` e travavam a inicialização; o comportamento de validação de `step` em `src/host-config.ts` foi alinhado e foi adicionado o teste de regressão `test/host-contract.test.mjs`, que cobre o schema real do host e o contrato de validação de configuração. (Fix `@deepseek-ai/schemastery@3.19.0` load failures (#5): remove conflicting `.step(...)` constraints on `maxRows`/`queryTimeoutMs`/`execTimeoutMs`/`port` that rejected default `{ maxRows: 1000 }`, align `src/host-config.ts` step validation and add host contract tests.)
- Novo painel visual nativo de configuração de banco de dados com backend autenticado (#5): DSH passa a oferecer um painel visual bilíngue, adaptado aos temas claro e escuro, em três entradas oficiais — «Configurações → Banco de dados» (`settings.section`), «Configurações → Plugins integrados → Banco de dados» (`settings.plugins.tab`) e «Plugins → Banco de dados» (`plugins.bundle.config`) — com cadastro, edição e remoção de conexões SQLite / MySQL / PostgreSQL, URI de conexão, 6 níveis de SSL para banco em nuvem e certificado CA PEM de várias linhas, somente leitura por conexão, preservação da senha ao deixar o campo em branco e opção de limpá-la, teste de conectividade em um clique («Testar conexão / Testar rascunho», com pool temporário somente leitura, timeout de 8 s e liberação garantida) e salvamento com aplicação imediata dos guardrails de somente leitura global, aprovação de escrita, limite de linhas, timeout e mascaramento de colunas sensíveis; o novo backend `/api/mcode-sql/settings` (com compatibilidade com o antigo loopback `/_dsh/mcode-sql/settings`) nunca devolve senha em texto puro, e o artefato obsoleto `lib/update-client.js` foi removido. (Ship a native bilingual visual Database Settings panel across all 3 official DSH slots backed by `/api/mcode-sql/settings` with zero-plaintext-secret responses, one-click live connectivity tests, custom multi-line PEM TLS support, and live-reloading guardrails.)

## 0.8.0 (2026-11-22)

- Cartão de aprovação de escrita fortalecido: o `sql_exec` agora exibe por completo os valores vinculados de `params` (PostgreSQL `$1=...`; SQLite e MySQL `[1]=...`), e o `analyzeWriteRisks` identifica automaticamente as instruções de alto risco (`DROP`, `TRUNCATE`, `DELETE`/`UPDATE` sem `WHERE` de nível superior, atravessando CTE e subconsultas) e marca `⚠️ Avisos de risco crítico` no topo; nomes de conexão desconhecidos são recusados antes da aprovação e, em configuração somente leitura, o `sql_exec` é recusado consistentemente na camada de gate mesmo com `writeApproval` desligado. (Approval card strengthened: display bound `params`, high-risk warnings for `DROP`/`TRUNCATE`/unfiltered `DELETE`/`UPDATE` across CTEs and subqueries, and fast-deny for unknown connections.)
- Mascaramento de colunas sensíveis (`redactColumns`): nova opção de configuração com aplicação imediata, que aceita `false` (padrão, desligado), `true` (12 regras internas de senha, segredo e token) ou um array próprio de substrings de nome de coluna e padrões `/regex/`; antes da renderização em `rows` / `table` / `markdown` / `csv` / `json`, os valores não nulos correspondentes são substituídos por `[REDACTED]` (`NULL` é preservado), e o estado do mascaramento é informado no resultado e no `sql_health`. (Live-reloadable `redactColumns` sensitive-column masking (`[REDACTED]` across all formats), reported in `redactedColumns` and `sql_health`.)
- Consultas e inspeção de estrutura aprimoradas: o `sql_query` ganhou `format: "markdown"`, o `table` padrão passou a renderizar como tabela Markdown GFM padrão, `sql_query` e `sql_exec` retornam e exibem o tempo de execução `durationMs`, e o `sql_schema` passou a consultar até 20 tabelas em paralelo (`tables`, com isolamento de erro por tabela); o `describeTableDetail` retorna cedo quando não há colunas e passou a buscar metadados do MySQL/PostgreSQL em paralelo; a listagem de tabelas do PostgreSQL passou a incluir views materializadas e a extrair os valores de enumeração das colunas (`enumValues`) a partir de `pg_enum`. (Add `format: "markdown"`, GFM Markdown default tables, `durationMs` timing, concurrent batch `sql_schema` (`tables`), PG materialized views and `enumValues`, and parallel `describeTableDetail` with 0-column early exit.)
- Conexão com banco em nuvem e governança no servidor: o suporte a `ssl` e a `?sslmode=` na string de conexão foi ampliado para `disable` / `allow` / `prefer` / `require` / `verify-ca` / `verify-full`, validando o caminho ausente de `ssl.ca`; o `PostgresAdapter.exec()` passou a definir e restaurar o `statement_timeout` do servidor; ao cancelar uma consulta, o plugin envia o melhor esforço de abortar no servidor (`pg_cancel_backend` no PostgreSQL e `KILL QUERY` no MySQL); consultas somente leitura limitadas sem parâmetros no PostgreSQL usam o protocolo estendido `NO SCROLL CURSOR` para reaproveitar a conexão do pool; e o `sql_health` passou a reconhecer corretamente o cenário em que todas as conexões são somente leitura. (Full 6-mode cloud `sslmode` + CA path validation, PG `exec()` `statement_timeout`, best-effort server-side cancellation, PG `NO SCROLL CURSOR` pool reuse, and all-connections-readOnly `sql_health` detection.)

## 0.7.1 (2026-11-22)

- Corrigido um problema de compatibilidade no Node 22: os temporizadores `AbortSignal.timeout()` sem referência de evento loop podiam deixar o ping de timeout pendente resolver o event loop mais cedo; foram substituídos por um `createTimeoutScope` descartado explicitamente, que limpa os temporizadores imediatamente ao concluir. (Fix Node 22 compatibility where unref'd `AbortSignal.timeout()` timers could let pending ping timeouts resolve the event loop early; replace them with an explicitly disposed `createTimeoutScope` that clears timers immediately on completion.)

## 0.7.0 (2026-11-22)

- Guardrails de segurança reforçados: novo módulo de léxico SQL sensível ao dialeto (`sql-lexer`), que corrige a colagem de tokens de comentários de bloco, os comentários condicionais e as barras invertidas em aspas duplas do MySQL, o operador `#` e `U&'...'` do PostgreSQL e os desvios de varredura de escrita via `DESCRIBE`/`DESC`, ao mesmo tempo que elimina falsos positivos frequentes em consultas somente leitura como `REPLACE(...)`, `(SELECT ...) UNION (...)` e `EXPLAIN ANALYZE SELECT`; cada consulta somente leitura no SQLite também aplica `PRAGMA query_only = ON` e passa a bloquear escrita em `:memory:`. (Extract a dialect-aware `sql-lexer` closing comment-glue, MySQL conditional-comment/quote, PostgreSQL `U&'...'`/`#`, and `DESCRIBE` read-guard bypasses while removing `REPLACE(...)` and `EXPLAIN ANALYZE SELECT` false positives; enforce SQLite `PRAGMA query_only = ON`.)
- Estabilidade e aplicação imediata corrigidas: o `pg.Pool` ganhou um listener de `error` para impedir que uma desconexão ociosa derrube o host; o `writeApproval` deixou de ficar sem efeito na troca quente de `false` para `true`, e o cartão de aprovação de escrita passou a mostrar a conexão de destino e a separar as instruções com precisão por motor; na troca quente de configuração, os pools de conexão removidos ou renomeados são fechados e descartados automaticamente, e `queryTimeoutMs` / `execTimeoutMs` passam a valer de imediato e a ser repassados como timeout do servidor. (Attach a `pg.Pool` idle `error` listener, fix the `writeApproval` `false → true` hot-reload, enrich the write approval card and evict stale pools on config reload.)
- Três motores e experiência de consulta aprimorados: suporte a `readOnly` por conexão, `ssl` para banco em nuvem e string de conexão `url`; suporte a operações de escrita com múltiplas instruções e contagem precisa de linhas afetadas em SQLite / MySQL / PostgreSQL; o `sql_query` ganhou os parâmetros `limit` e `params`, corrigiu a semântica de `rowCount` truncado, a renderização de objetos `jsonb` e a truncagem de BLOB grande e de célula; o `sql_schema` passou a suportar múltiplos Schemas no PostgreSQL, os filtros `schema`/`pattern` e metadados de valor padrão, comentário, índice e chave estrangeira; e o `sql_list` / `sql_health` passaram a fazer a sondagem em paralelo, com `mysql2`/`pg` carregados sob demanda. (Add per-connection `readOnly`, cloud `ssl`, `url` URIs, rich `sql_schema` metadata, parameterized queries, multi-statement writes across all three engines, concurrent health pings, and lazy driver loading.)

## 0.6.7 (2026-11-20)

- Componente de atualização compartilhado elevado para 0.2.10: removido o lembrete flutuante no canto inferior direito entre plugins e mantidos os controles de atualização no painel de trabalho e na página de detalhes do plugin. (Shared update component upgraded to 0.2.10, removing the cross-plugin floating reminder while keeping workbench and plugin detail update controls.)
- Marcação corrigida de todas as colunas da chave primária composta do SQLite, preservando a estrutura de retorno original e o comportamento dos demais adaptadores de banco. (SQLite composite primary key columns are now all marked correctly, preserving the original return shape and the other database adapter behaviors.)

## 0.6.6 (2026-11-20)

- Corrigida a impossibilidade de cancelar a espera pelo pool de conexões no MySQL / PostgreSQL: o cancelamento encerra a espera imediatamente, as conexões não usadas que chegam tarde são devolvidas normalmente e os erros de conexão que chegam tarde também são tratados corretamente. (Cancel MySQL/PostgreSQL pool acquisition promptly, return late unused connections, and observe late acquisition failures without running cancelled SQL.)
- Componente de atualização compartilhado sincronizado para 0.2.9, corrigindo a janela de cancelamento e a limpeza de respostas de falha, e garantindo que o coordenador antigo em execução assuma a correção assim que ficar ocioso. (Shared update component synced to 0.2.9, fixing the cancel window and failed-response cleanup, and ensuring the running old coordinator takes over the fix when idle.)

## 0.6.5 (2026-11-20)

- Componente de atualização compartilhado elevado para `a biblioteca compartilhada de atualizacoes@0.2.7`: o cartão flutuante de lembrete «há uma nova versão» na página de conversa agora se recolhe sozinho após 15 s sem interação (com a pausa ao passar o mouse, focar, ver o histórico ou abrir o diálogo de confirmação; o aviso de instalação bem-sucedida se recolhe em 6 s, e os estados de instalação em andamento, falha ou necessidade de reinício permanecem visíveis). (Upgrade `a biblioteca compartilhada de atualizacoes` to `0.2.7`: auto-dismiss idle update reminder cards after 15s and silent complete cards after 6s while pausing on hover/focus/notes/dialogs and keeping active, failed, or restart-required cards pinned.)

## 0.6.4 (2026-11-20)

- Componente de atualização compartilhado elevado para `a biblioteca compartilhada de atualizacoes@0.2.6`: correções validadas de ponta a ponta para a sobreposição entre o cartão flutuante e o botão de calendário, a cede de lugar imediata na montagem da página de detalhes e do painel de trabalho, e a redação diagnóstica dos erros `package-moved` / do gerenciador de pacotes, mantendo a atualização automática das verificações expiradas e a orientação de `bundle-in-use`. (Upgrade `a biblioteca compartilhada de atualizacoes` to `0.2.6`: E2E-verified fixes for floating Calendar FAB clearance, immediate reminder yield on native detail/workbench mount, and clearer `package-moved` / package-manager error messages.)

## 0.6.3 (2026-11-18)

- Componente de atualização compartilhado elevado para `a biblioteca compartilhada de atualizacoes@0.2.5`: deduplicação do rodapé da página de detalhes de plugins instalados de forma independente (preservando a delegação de componentes do Suite e os cartões de atualização na conversa), explicação da mensagem de `bundle-in-use` para componentes em uso por um pacote e renovação automática dos metadados quando a verificação expira ou a versão remota muda, eliminando as travas de `check-first`. (Upgrade `a biblioteca compartilhada de atualizacoes` to `0.2.5`: deduplicate standalone native plugin detail footers while keeping Suite delegation and in-chat reminder cards, surface clear `bundle-in-use` guidance, and automatically refresh expired update checks.)

## 0.6.2 (2026-11-18)

- Componente de atualização compartilhado elevado para `a biblioteca compartilhada de atualizacoes@0.2.4`: novo cartão de lembrete de atualização em uma clique na página de conversa, verificação automática reduzida para 6 horas e, após uma atualização manual, a opção de habilitar a atualização automática ociosa com versões menores compatíveis. (Upgrade `a biblioteca compartilhada de atualizacoes` to `0.2.4`: add an actionable in-chat hot-update reminder card, 6-hour background update checks, compatible minor+patch idle auto-updates, and a post-update opt-in prompt.)

## 0.6.1 (2026-11-18)

- Sincronizado o `a biblioteca compartilhada de atualizacoes` 0.2.3: a barra de atualização do painel lateral permanece oculta por padrão quando o plugin já está atualizado (ocupação zero de altura) e surge como uma faixa compacta de uma linha apenas quando há uma nova versão compatível ou uma atualização em execução, mantendo os controles completos na página nativa de detalhes do plugin. (Sync `a biblioteca compartilhada de atualizacoes` to `0.2.3`: keep the sidebar workbench update footer hidden by default when up-to-date and surface a single-line compact strip only for actionable updates or active jobs.)

## 0.6.0 (2026-11-18)

- Nova declaração de formulário de configuração nativo do host, sem dependências externas (mascaramento automático da senha do banco, aplicação automática da reconfiguração dos adaptadores quando as conexões, o interruptor somente leitura ou a aprovação de escrita mudam nas Configurações), orientação melhorada para o banco em memória padrão e documentação dos fluxos de consulta em linguagem natural e de conciliação. (Export a zero-dependency native DSH `Config` schema with password masking and automatic adapter hot-reload on Settings saves, improved unconfigured `:memory:` guidance, and human-centric SQL workflow docs.)

## 0.5.16 (2026-11-18)

- Links discretos e sem interferência para \"dar star\" no GitHub e para o retorno de problemas na parte inferior da área de atualização, com as palavras-chave de busca em português e em inglês refinadas. (Add subtle, non-intrusive GitHub Star and issue feedback links in the update footer, and expand search keywords.)

## 0.5.15 (2026-11-18)

- Sincronizado o `a biblioteca compartilhada de atualizacoes` 0.2.1: restaurada a atualização unificada do pacote Suite (removendo a conversão em pacotes separados), preservando a atualização no local e o rollback automático em caso de falha, tanto para o Suite quanto para plugins independentes. (Sync `a biblioteca compartilhada de atualizacoes` to `0.2.1`: restore unified Suite bundle updates while retaining in-place hot reload and automatic rollback.)

## 0.5.14 (2026-11-18)

- Adaptação profunda ao DSH 0.2.2: `manifestVersion` 1 e metadados bilíngues completados; troca pelo `ctx.effect` assíncrono do Cordis 4 para aguardar o fechamento seguro de todos os pools de conexão do banco; compatibilidade com a política de aprovação `effectivePolicy` e declaração de segurança concorrente para as ferramentas somente leitura. (Deeply adapt to DSH 0.2.2: add manifestVersion 1 and bilingual locale metadata; await database adapter teardown via async Cordis 4 `ctx.effect`, honor `effectivePolicy` in approval checks, and mark read-only tools concurrency-safe.)

## 0.5.13 (2026-11-17)

- Verificação e instalação de versões compatíveis agora acontece de forma independente na página de detalhes nativo do plugin. A instalação automática vem desligada por padrão, e é possível habilitar para este plugin a aplicação de correções estáveis enquanto o sistema está ocioso. (Check and install compatible versions separately from the native plugin details; automatic installation is off by default, with optional stable patches while idle.)

## 0.5.12 (2026-11-14)

- Compatibilidade com DSH 0.2.2-rc.3: a declaração de versão mínima do host foi elevada para 0.2.2-rc.3, sem alterações no código de runtime. (Support DSH 0.2.2-rc.3: raise the minimum host declaration to 0.2.2-rc.3; runtime code is unchanged.)

## 0.5.11 (2026-11-04)

- Interface compartilhada alinhada: as superfícies incorporadas herdam a cor de fundo do host, os campos de entrada seguem o tema e os estados vazios mantêm uma largura legível; as versões mais recentes do DSH podem exibir o ícone de configurações do plugin. (Align embedded surfaces, themed inputs, readable empty states and optional native settings icons.)

## 0.5.10 (2026-11-03)

- Falhas de conexão e de consulta de esquema preservam o texto original e acrescentam o próximo passo; o `sql_list` passou a exibir a porta; e os estados vazios orientam a próxima ação. (Connection and schema failures keep the original error and add next steps; `sql_list` shows ports; empty states guide the next action.)

## 0.5.9 (2026-10-30)

- Páginas iniciais bilíngues reorganizadas: finalidade, diagrama de fluxo de três passos, entrada de instalação e exemplos de uso; a configuração detalhada e os limites ficaram concentrados na documentação completa. (Refresh bilingual landing pages, workflow artwork, quick starts and reference navigation.)
- Mantidas as estatísticas de download, a escolha de atualização independente, o retorno de problemas e a entrada de contribuição; a capa original e as funcionalidades em execução foram preservadas. (Keep the download statistics, independent update choice, problem reporting and contribution entry; the original cover and the running features were preserved.)

## 0.5.8 (2026-10-30)

- Lista nativa de plugins e página de detalhes passaram a contar com um ícone de marca CloudPilot gerado especialmente: avatar grande, emblema de função distinto, margem transparente e legibilidade em 30 / 36 px; a capa original foi mantida. (Add purpose-made CloudPilot artwork with a distinct function emblem, transparent padding and small-size readability; preserve the original cover.)

## 0.5.7 (2026-10-29)

- Fluxos de uso bilíngues completados: preparação, ponto de entrada, operação concreta e conferência do resultado; novos emblemas de download acumulado do npm, mantendo a estatística mensal. (Add practical getting-started workflows and lifetime npm download badges alongside monthly counts.)

## 0.5.6 (2026-10-29)

- Descrições resumidas do repositório e do npm, os dois READMEs bilíngues e a entrada de feedback foram sincronizados; esta foi uma atualização apenas de documentação e de metadados do pacote. (Sync npm descriptions and both README guides with the repository, including issue and pull-request links.)

## 0.5.5 (2026-10-28)

- A confirmação de escrita e o teste de saúde passaram a ler corretamente a política de aprovação da sessão. As políticas `never` ou desconhecidas explicam de forma explícita que a operação não foi executada e como recuperá-la; foram preservados o recusa do host, o limite somente leitura e o resumo completo da SQL na aprovação. (Write confirmation and health checks read the session approval policy correctly; `never` or unknown policies explicitly state that the operation did not run and how to recover.)

## 0.5.4 (2026-10-28)

- Corrigido o caso em que uma consulta PostgreSQL conseguia alterar as configurações padrão da sessão e, em seguida, gravar por meio de uma função de escrita. Cada consulta passa a usar uma transação somente leitura independente com rollback; mesmo quando a escrita via aprovação é permitida, a ferramenta de consulta continua somente leitura. (Every query is forced into an independent read-only transaction with rollback; the query tool stays read-only even when approved writes are allowed.)
- As consultas PostgreSQL passaram a usar o protocolo estendido, e o servidor recusa múltiplos comandos na mesma requisição. O MySQL passou a esperar de forma síncrona o estabelecimento da transação somente leitura, recusando a consulta se a configuração falhar; erros de inicialização de conexão não são mais ignorados. (PostgreSQL queries use the extended protocol so the server rejects multiple commands; MySQL waits for the read-only transaction and refuses the query when setup fails.)
- Após o sucesso ou a falha da consulta, há rollback; ao cancelar ou atingir o limite de linhas, a conexão é destruída; e as conexões cujo rollback falhou não voltam ao pool. Permanecem o limite de linhas, o tratamento de colunas com nomes repetidos e o de inteiros de 64 bits. (Rollback after success or failure; destroy the connection on cancel or row cap; do not return failed-rollback connections to the pool.)
- Adicionada uma regressão PostgreSQL real opcional, cobrindo alteração de configurações, função de escrita, múltiplos comandos, truncamento, cancelamento e escrita legítima via aprovação; os testes padrão não iniciam nem baixam banco algum. (Add an optional real PostgreSQL regression; the default test run starts or downloads no database.)

## 0.5.3 (2026-10-27)

- Corrigida a mistura entre os controles de atualização novos e antigos durante atualizações em lote: a página original, o rascunho e a proteção de instalação são preservados, o controlador antigo é assumido quando o sistema fica ocioso e as entradas antigas continuam compatíveis. (Fix the mixing of old and new update controls during staged updates: the original page, the draft and the install guard are preserved, the old controller takes over when idle, and old entry points stay compatible.)

## 0.5.2 (2026-10-27)

- Os controles de atualização foram movidos para o rodapé do painel de trabalho existente ou da página nativa de detalhes do plugin; o histórico de versões e as opções são expandidos no próprio lugar, removendo o menu e a página de atualização separados. (Update controls moved to the bottom of the existing workbench or native plugin detail page; release notes and options expand in place, removing the separate update menu and page.)
- Preservadas as operações e o rascunho da página original; a instalação automática vem desligada por padrão, com confirmação antes de instalar e pausa em caso de alterações não salvas ou tarefas em execução. (Preserve the original page actions and draft; automatic installation is off by default, with a confirmation before installing and a pause on unsaved changes or running tasks.)

## 0.5.1 (2026-10-27)

- A entrada de atualização deste componente permanece visível quando ele é instalado de forma transitória pelo Suite; confirme o escopo de atualização de todo o Suite antes de abrir os controles. (Keep this component's own update entry visible when installed transitively through Suite.)
- A instalação automática permanece desligada por padrão, preservando o comportamento de instalação independente. (Keep automatic installation off by default and preserve independent installation behavior.)

## 0.5.0 (2026-10-26)

- O plugin ganhou seus próprios controles de atualização e preferências independentes. A instalação automática permanece desligada até ser habilitada explicitamente. (Add this plugin's own update controls and independent preferences; automatic installation stays off until explicitly enabled.)
- Instalações manuais confirmadas, fontes locais e estado desabilitado preservados, pausa em caso de tarefas ou alterações não salvas e recuperação pelo DSH nativo sem reinicializações forçadas. (Confirm manual installs, preserve local sources and disabled state, pause for tasks or unsaved changes, and use native DSH recovery without forced restarts.)
- Requeridas as APIs públicas de atualização do DSH 0.2.1-rc.3; os componentes do Suite continuam gerenciados pelo Suite. (Require the public DSH 0.2.1-rc.3 update APIs; Suite components remain managed through Suite.)

## 0.4.6 (2026-10-20)

- Corrigida a inconsistência entre a validação somente leitura do `sql_query` e a semântica de barra invertida do PostgreSQL: a remoção de ruído léxico passou a tratar a barra invertida por motor (escape padrão no MySQL; escape apenas em `E'…'` e `U&'…'` no PostgreSQL; sem escape no SQLite e em identificadores entre aspas). Cargas de duas instruções como `SELECT '\'; DELETE FROM users; --'` são recusadas e não podem mais apagar tabelas com `readOnly=true`. (Fix `sql_query` read-only validation vs PostgreSQL backslash semantics; two-statement payloads are rejected and can no longer drop tables under `readOnly=true`.)
- Corrigida a escrita via `PRAGMA` na forma de função: `PRAGMA foreign_keys(0)`, `writable_schema(1)` e `user_version(4242)` são equivalentes a `name=value` e agora passam por uma lista de `PRAGMA` somente leitura, que só libera instruções de introspecção como `table_info`, `index_list` e `page_count`. (Fix function-style `PRAGMA` read-only bypasses; only introspection statements are allowed.)
- Com `readOnly=true`, a restrição somente leitura desceu para o próprio banco: o SQLite abre o arquivo em modo somente leitura, o PostgreSQL recebe `-c default_transaction_read_only=on` e o MySQL executa `SET SESSION TRANSACTION READ ONLY` a cada nova conexão. Mesmo que a validação léxica seja contornada, o servidor recusa a escrita. (With `readOnly=true`, the read-only constraint is enforced by the database itself, so the server still refuses writes.)
- O texto de aprovação do `sql_exec` não é mais truncado em 200 caracteres: cada instrução é listada individualmente com a contagem por tipo de instrução; acima de 800 caracteres, a SQL completa é apontada de volta para o parâmetro da ferramenta, e um `DROP TABLE` depois dos 200 caracteres não desaparece mais do cartão de aprovação. (`sql_exec` approval text is no longer truncated; each statement is listed individually and a `DROP TABLE` past the 200-character limit no longer disappears.)
- Novo `test/readonly-hardening.test.mjs` com 10 regressões; as asserções de `PRAGMA` em `tools.test.mjs` foram atualizadas em conjunto. (Add `test/readonly-hardening.test.mjs` with 10 regressions and update the `PRAGMA` assertions in `tools.test.mjs`.)

## 0.4.5 (2026-10-05)

- Preservados os inteiros de 64 bits do SQLite e as colunas com nomes repetidos nos três bancos; resultados com zero linhas mantêm os nomes das colunas. A exportação JSON com colunas de mesmo nome usa `columns` / `rows`, evitando que a coluna posterior sobrescreva a anterior. (Keep SQLite 64-bit integers and duplicate columns across the three engines; zero-row results keep the column names; JSON export uses `columns` / `rows` so later columns never overwrite earlier ones.)

## 0.4.4 (2026-09-28)

- Declaração de compatibilidade e verificação de carregamento conjunto atualizadas para o host oficial 0.2.0-rc.1; o código de runtime não mudou. O escopo da validação está em [Registro de validação](docs/VALIDATION.md). (Update the compatibility statement and joint-loading verification for the official host 0.2.0-rc.1; runtime code is unchanged.)

## Mudanças anteriores

O histórico completo pode ser consultado no [histórico de commits do GitHub](https://github.com/efcunha/dsh-database/commits/main).
