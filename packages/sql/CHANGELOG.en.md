# Changelog

[Português (Brasil)](CHANGELOG.md) · **English**

[Overview](README.en.md) · [Usage guide](docs/USAGE.en.md) · [Full reference](docs/REFERENCE.en.md)


> Every release lists the entry in English; the Portuguese wording of the same entry is kept in the pt-BR changelog.

## 0.9.6-ptbr.1 (2026-11-28)

- Plugin converted to Brazilian Portuguese: settings panel interface, tool descriptions, error/validation messages, approval notes and the configuration schema all translated.
- Brazilian Portuguese display metadata
- README, usage guide and reference in Portuguese;
- Test suite updated for the Portuguese texts.

## 0.9.5 (2026-11-28)

- The details page now keeps newer update-check results; a slow polling round that returns later no longer rolls the version or job status back to an old value.

## 0.9.4 (2026-11-25)

- SQL connection URIs are marked as secret in generic settings descriptions and mutation responses; legacy Web settings requests now authenticate with the host before applying the existing request-origin checks, failing closed if authentication is unavailable.

## 0.9.3 (2026-11-25)

- SQLite operations moved into a persistent child process so timeouts and host cancellation stop real native queries and await process exit without blocking the host; each connection is serialized and cancelling a queued request is isolated from other operations.
- Queued writes are not replayed after a session reset; file databases reopen with committed data intact, interrupted memory databases are explicitly invalidated, and uncertain-write warnings are preserved so callers verify outcomes before retrying.
- Pooled MySQL/PostgreSQL connections are discarded after session-state changes, including default databases, variables, temporary objects and advisory locks; failed SQLite scripts roll back only the transaction opened by the script itself.

## 0.9.2 (2026-11-25)

- Multi-column alignment in the visual Database Settings form is fixed by adding `align-items: start` to `.mcode-sql-grid-2` and `.mcode-sql-grid-3`, so adjacent inputs stay top-aligned when hints or checkboxes appear.

## 0.9.1 (2026-11-23)

- Atualizados os comentários de configuração do `cordis.patch.yml` (com `url`, `ssl`, `readOnly` por conexão e `redactColumns`) e a documentação de referência bilíngue `docs/REFERENCE.{pt-BR,en}.md` (com o painel visual de configurações da v0.9.0, `redactColumns`, links de troca de idioma e a redação das atualizações automáticas de versão menor e de correção). (Updated `cordis.patch.yml` config comments (`url`, `ssl`, per-connection `readOnly`, `redactColumns`) and bilingual `docs/REFERENCE.{pt-BR,en}.md` (v0.9.0 visual Settings panel, `redactColumns`, peer language links, and compatible minor+patch auto-update wording).)

## 0.9.0 (2026-11-23)

- Corrigidos os problemas de validação de schema de ferramentas do host DSH 0.2.2 que provocavam rollback (#4, #5): as 4 ocorrências de `type: ['string', 'null']` na definição de saída do `sql_schema` foram trocadas por `oneOf: [{ type: 'string' }, { type: 'null' }]`, aceito pelo host, e a palavra-chave de restrição `minimum`, não suportada por `@deepseek-ai/dsh-tools`, foi removida de `sql_query.parameters.properties.limit` (a validação estrita de limites em runtime foi mantida). (Fix DSH 0.2.2 host schema failures (#4, #5): replace `type: ['string', 'null']` arrays in `sql_schema` outputs with `oneOf` and remove the unsupported `minimum` keyword on `sql_query.parameters.properties.limit`, keeping the runtime strict bound validation.)
- Corrigido o erro de carregamento de configuração do `@deepseek-ai/schemastery@3.19.0` (#5): removidas as restrições `.step(100)`, `.step(1000)` e `.step(1)`, que conflavam com `min(1)` e `min(5000)` — antes elas faziam o padrão `maxRows: 1000` ser rejeitado por `(1000 - 1) % 100 === 99` e travavam a inicialização; o comportamento de validação de `step` em `src/host-config.ts` foi alinhado e foi adicionado o teste de regressão `test/host-contract.test.mjs`, que cobre o schema real do host e o contrato de validação de configuração. (Fix `@deepseek-ai/schemastery@3.19.0` load failures (#5): remove conflicting `.step(...)` constraints on `maxRows`/`queryTimeoutMs`/`execTimeoutMs`/`port` that rejected default `{ maxRows: 1000 }`, align `src/host-config.ts` step validation and add host contract tests.)
- Ship a native bilingual visual Database Settings panel across all 3 official DSH slots backed by `/api/mcode-sql/settings` with zero-plaintext-secret responses, one-click live connectivity tests, custom multi-line PEM TLS support, and live-reloading guardrails.

## 0.8.0 (2026-11-22)

- Approval card strengthened: display bound `params`, high-risk warnings for `DROP`/`TRUNCATE`/unfiltered `DELETE`/`UPDATE` across CTEs and subqueries, and fast-deny for unknown connections.
- Mascaramento de colunas sensíveis (`redactColumns`): nova opção de configuração com aplicação imediata, que aceita `false` (padrão, desligado), `true` (12 regras internas de senha, segredo e token) ou um array próprio de substrings de nome de coluna e padrões `/regex/`; antes da renderização em `rows` / `table` / `markdown` / `csv` / `json`, os valores não nulos correspondentes são substituídos por `[REDACTED]` (`NULL` é preservado), e o estado do mascaramento é informado no resultado e no `sql_health`. (Live-reloadable `redactColumns` sensitive-column masking (`[REDACTED]` across all formats), reported in `redactedColumns` and `sql_health`.)
- Consultas e inspeção de estrutura aprimoradas: o `sql_query` ganhou `format: "markdown"`, o `table` padrão passou a renderizar como tabela Markdown GFM padrão, `sql_query` e `sql_exec` retornam e exibem o tempo de execução `durationMs`, e o `sql_schema` passou a consultar até 20 tabelas em paralelo (`tables`, com isolamento de erro por tabela); o `describeTableDetail` retorna cedo quando não há colunas e passou a buscar metadados do MySQL/PostgreSQL em paralelo; a listagem de tabelas do PostgreSQL passou a incluir views materializadas e a extrair os valores de enumeração das colunas (`enumValues`) a partir de `pg_enum`. (Add `format: "markdown"`, GFM Markdown default tables, `durationMs` timing, concurrent batch `sql_schema` (`tables`), PG materialized views and `enumValues`, and parallel `describeTableDetail` with 0-column early exit.)
- Conexão com banco em nuvem e governança no servidor: o suporte a `ssl` e a `?sslmode=` na string de conexão foi ampliado para `disable` / `allow` / `prefer` / `require` / `verify-ca` / `verify-full`, validando o caminho ausente de `ssl.ca`; o `PostgresAdapter.exec()` passou a definir e restaurar o `statement_timeout` do servidor; ao cancelar uma consulta, o plugin envia o melhor esforço de abortar no servidor (`pg_cancel_backend` no PostgreSQL e `KILL QUERY` no MySQL); consultas somente leitura limitadas sem parâmetros no PostgreSQL usam o protocolo estendido `NO SCROLL CURSOR` para reaproveitar a conexão do pool; e o `sql_health` passou a reconhecer corretamente o cenário em que todas as conexões são somente leitura. (Full 6-mode cloud `sslmode` + CA path validation, PG `exec()` `statement_timeout`, best-effort server-side cancellation, PG `NO SCROLL CURSOR` pool reuse, and all-connections-readOnly `sql_health` detection.)

## 0.7.1 (2026-11-22)

- Corrigido um problema de compatibilidade no Node 22: os temporizadores `AbortSignal.timeout()` sem referência de evento loop podiam deixar o ping de timeout pendente resolver o event loop mais cedo; foram substituídos por um `createTimeoutScope` descartado explicitamente, que limpa os temporizadores imediatamente ao concluir. (Fix Node 22 compatibility where unref'd `AbortSignal.timeout()` timers could let pending ping timeouts resolve the event loop early; replace them with an explicitly disposed `createTimeoutScope` that clears timers immediately on completion.)

## 0.7.0 (2026-11-22)

- Guardrails de segurança reforçados: novo módulo de léxico SQL sensível ao dialeto (`sql-lexer`), que corrige a colagem de tokens de comentários de bloco, os comentários condicionais e as barras invertidas em aspas duplas do MySQL, o operador `#` e `U&'...'` do PostgreSQL e os desvios de varredura de escrita via `DESCRIBE`/`DESC`, ao mesmo tempo que elimina falsos positivos frequentes em consultas somente leitura como `REPLACE(...)`, `(SELECT ...) UNION (...)` e `EXPLAIN ANALYZE SELECT`; cada consulta somente leitura no SQLite também aplica `PRAGMA query_only = ON` e passa a bloquear escrita em `:memory:`. (Extract a dialect-aware `sql-lexer` closing comment-glue, MySQL conditional-comment/quote, PostgreSQL `U&'...'`/`#`, and `DESCRIBE` read-guard bypasses while removing `REPLACE(...)` and `EXPLAIN ANALYZE SELECT` false positives; enforce SQLite `PRAGMA query_only = ON`.)
- Attach a `pg.Pool` idle `error` listener, fix the `writeApproval` `false → true` hot-reload, enrich the write approval card and evict stale pools on config reload.
- Add per-connection `readOnly`, cloud `ssl`, `url` URIs, rich `sql_schema` metadata, parameterized queries, multi-statement writes across all three engines, concurrent health pings, and lazy driver loading.

## 0.6.7 (2026-11-20)

- Shared update component upgraded to 0.2.10, removing the cross-plugin floating reminder while keeping workbench and plugin detail update controls.
- SQLite composite primary key columns are now all marked correctly, preserving the original return shape and the other database adapter behaviors.

## 0.6.6 (2026-11-20)

- Cancel MySQL/PostgreSQL pool acquisition promptly, return late unused connections, and observe late acquisition failures without running cancelled SQL.
- Shared update component synced to 0.2.9, fixing the cancel window and failed-response cleanup, and ensuring the running old coordinator takes over the fix when idle.

## 0.6.5 (2026-11-20)

- Upgrade `a biblioteca compartilhada de atualizacoes` to `0.2.7`: auto-dismiss idle update reminder cards after 15s and silent complete cards after 6s while pausing on hover/focus/notes/dialogs and keeping active, failed, or restart-required cards pinned.

## 0.6.4 (2026-11-20)

- Upgrade `a biblioteca compartilhada de atualizacoes` to `0.2.6`: E2E-verified fixes for floating Calendar FAB clearance, immediate reminder yield on native detail/workbench mount, and clearer `package-moved` / package-manager error messages.

## 0.6.3 (2026-11-18)

- Upgrade `a biblioteca compartilhada de atualizacoes` to `0.2.5`: deduplicate standalone native plugin detail footers while keeping Suite delegation and in-chat reminder cards, surface clear `bundle-in-use` guidance, and automatically refresh expired update checks.

## 0.6.2 (2026-11-18)

- Upgrade `a biblioteca compartilhada de atualizacoes` to `0.2.4`: add an actionable in-chat hot-update reminder card, 6-hour background update checks, compatible minor+patch idle auto-updates, and a post-update opt-in prompt.

## 0.6.1 (2026-11-18)

- Sync `a biblioteca compartilhada de atualizacoes` to `0.2.3`: keep the sidebar workbench update footer hidden by default when up-to-date and surface a single-line compact strip only for actionable updates or active jobs.

## 0.6.0 (2026-11-18)

- Export a zero-dependency native DSH `Config` schema with password masking and automatic adapter hot-reload on Settings saves, improved unconfigured `:memory:` guidance, and human-centric SQL workflow docs.

## 0.5.16 (2026-11-18)

- Add subtle, non-intrusive GitHub Star and issue feedback links in the update footer, and expand search keywords.

## 0.5.15 (2026-11-18)

- Sync `a biblioteca compartilhada de atualizacoes` to `0.2.1`: restore unified Suite bundle updates while retaining in-place hot reload and automatic rollback.

## 0.5.14 (2026-11-18)

- Deeply adapt to DSH 0.2.2: add manifestVersion 1 and bilingual locale metadata; await database adapter teardown via async Cordis 4 `ctx.effect`, honor `effectivePolicy` in approval checks, and mark read-only tools concurrency-safe.

## 0.5.13 (2026-11-17)

- Check and install compatible versions separately from the native plugin details; automatic installation is off by default, with optional stable patches while idle.

## 0.5.12 (2026-11-14)

- Support DSH 0.2.2-rc.3: raise the minimum host declaration to 0.2.2-rc.3; runtime code is unchanged.

## 0.5.11 (2026-11-04)

- Align embedded surfaces, themed inputs, readable empty states and optional native settings icons.

## 0.5.10 (2026-11-03)

- Connection and schema failures keep the original error and add next steps; `sql_list` shows ports; empty states guide the next action.

## 0.5.9 (2026-10-30)

- Refresh bilingual landing pages, workflow artwork, quick starts and reference navigation.
- Keep the download statistics, independent update choice, problem reporting and contribution entry; the original cover and the running features were preserved.

## 0.5.8 (2026-10-30)

- Add purpose-made CloudPilot artwork with a distinct function emblem, transparent padding and small-size readability; preserve the original cover.

## 0.5.7 (2026-10-29)

- Add practical getting-started workflows and lifetime npm download badges alongside monthly counts.

## 0.5.6 (2026-10-29)

- Sync npm descriptions and both README guides with the repository, including issue and pull-request links.

## 0.5.5 (2026-10-28)

- Write confirmation and health checks read the session approval policy correctly; `never` or unknown policies explicitly state that the operation did not run and how to recover.

## 0.5.4 (2026-10-28)

- Every query is forced into an independent read-only transaction with rollback; the query tool stays read-only even when approved writes are allowed.
- PostgreSQL queries use the extended protocol so the server rejects multiple commands; MySQL waits for the read-only transaction and refuses the query when setup fails.
- Rollback after success or failure; destroy the connection on cancel or row cap; do not return failed-rollback connections to the pool.
- Add an optional real PostgreSQL regression; the default test run starts or downloads no database.

## 0.5.3 (2026-10-27)

- Fix the mixing of old and new update controls during staged updates: the original page, the draft and the install guard are preserved, the old controller takes over when idle, and old entry points stay compatible.

## 0.5.2 (2026-10-27)

- Update controls moved to the bottom of the existing workbench or native plugin detail page; release notes and options expand in place, removing the separate update menu and page.
- Preserve the original page actions and draft; automatic installation is off by default, with a confirmation before installing and a pause on unsaved changes or running tasks.

## 0.5.1 (2026-10-27)

- Keep this component's own update entry visible when installed transitively through Suite.
- Keep automatic installation off by default and preserve independent installation behavior.

## 0.5.0 (2026-10-26)

- Add this plugin's own update controls and independent preferences; automatic installation stays off until explicitly enabled.
- Confirm manual installs, preserve local sources and disabled state, pause for tasks or unsaved changes, and use native DSH recovery without forced restarts.
- Require the public DSH 0.2.1-rc.3 update APIs; Suite components remain managed through Suite.

## 0.4.6 (2026-10-20)

- Fix `sql_query` read-only validation vs PostgreSQL backslash semantics; two-statement payloads are rejected and can no longer drop tables under `readOnly=true`.
- Fix function-style `PRAGMA` read-only bypasses; only introspection statements are allowed.
- With `readOnly=true`, the read-only constraint is enforced by the database itself, so the server still refuses writes.
- `sql_exec` approval text is no longer truncated; each statement is listed individually and a `DROP TABLE` past the 200-character limit no longer disappears.
- Add `test/readonly-hardening.test.mjs` with 10 regressions and update the `PRAGMA` assertions in `tools.test.mjs`.

## 0.4.5 (2026-10-05)

- Keep SQLite 64-bit integers and duplicate columns across the three engines; zero-row results keep the column names; JSON export uses `columns` / `rows` so later columns never overwrite earlier ones.

## 0.4.4 (2026-09-28)

- Update the compatibility statement and joint-loading verification for the official host 0.2.0-rc.1; runtime code is unchanged.

## Earlier changes

The complete history is in the [GitHub commit history](https://github.com/efcunha/dsh-database/commits/main).
