# mcode-suite

Porta dos plugins do [DSH Harness](https://github.com/DeepSeek-Harness) para o
**MiniMax Code**: cada plugin do `dsh-suite` vira um pacote MiniMax Plugin com um
servidor MCP stdio e uma Skill de uso.

O repositorio de origem (`D:\Projetos\dsh-suite`) **nao e' alterado**: o codigo e'
copiado para ca e o que muda e' a camada de execucao.

## O que cada plugin virou

| Plugin de origem | Pacote no MiniMax Code | Ferramentas |
| --- | --- | --- |
| `packages/sql` | `mcode-sql` | sql_list, sql_query, sql_exec, sql_schema, sql_stats, sql_health |
| `packages/redis` | `mcode-redis` | 13 ferramentas de cache, datastore e lock distribuido |
| `packages/docker` | `mcode-docker` | docker_ps, docker_logs, docker_images, docker_inspect, docker_exec, docker_manage, docker_health |
| `packages/code-security` | `mcode-code-security` | 10 ferramentas de varredura, diff, dependencias e politica |

## Como funciona

O codigo de negocio dos plugins nao foi reescrito. O `apply(ctx, config)` original do
DSH e' chamado dentro de um **host simulado** (`runtime/src/host.ts`) que reproduz a
superficie minima do host do DSH Harness:

- `ctx.tools.register` / `ctx.tools.guard`;
- `ctx.subprocess.spawn` (implementado sobre `node:child_process`);
- o waterfall `tools/pre-execute`, que e' onde o DSH decide negar ou pedir aprovacao;
- `ctx.effect` / `ctx.on('dispose')` para o ciclo de vida.

O adaptador (`runtime/src/start.ts`) traduz as ferramentas registradas para o protocolo
MCP e preserva a semantica de aprovacao:

| Decisao do host DSH | Comportamento no MCP |
| --- | --- |
| `allow` | a ferramenta executa |
| `deny` | erro na chamada, nada executa |
| `ask` | a chamada devolve o texto de confirmacao; so executa na repeticao com `confirm: true` |

As ferramentas sujeitas a aprovacao recebem, no schema MCP, o parametro booleano
`confirm`.

## Layout

```text
mcode-suite/
  packages/<pacote>/
    src/        codigo herdado do DSH + mcp.ts (ponto de entrada MCP)
    test/       testes herdados, adaptados ao runtime novo
    docs/       documentacao de uso herdada
    plugin/     template do pacote MiniMax Plugin (manifesto, icone, Skill)
  runtime/src/  host simulado do DSH + servidor MCP stdio
  scripts/      scaffold, build, smoke, teste e instalacao
  docs/         contrato de portabilidade
```

## Comandos

```bash
npm install                # dependencias unicas da raiz (o build e' por pacote)
npm run typecheck          # tsc do runtime e dos quatro pacotes
npm test                   # compila e roda a suite herdada de cada plugin
npm run build              # empacota plugins/<pacote>/ (manifesto + server.js)
npm run install:plugins    # copia para C:\Users\ECUNHA\.minimax\plugins
node scripts/smoke-mcp.mjs docker   # initialize + tools/list de um pacote
```

O empacotamento usa esbuild: cada `server.mjs` sai autocontido, sem `node_modules`
externo, para respeitar o limite de tamanho do pacote do MiniMax Code.

## Configuracao

Nenhuma credencial entra no repositorio. A configuracao de cada plugin fica em
`~/.mcode-suite/<pacote>.json` (ou no caminho de `MCODESUITE_<PACOTE>_CONFIG`):

```json
{
  "connections": [
    { "name": "local", "engine": "postgres", "host": "127.0.0.1", "port": 5432, "database": "app", "user": "app" }
  ]
}
```

Senhas podem vir do ambiente (`MCODESUITE_SQL_PASSWORD_<NOME>`,
`MCODESUITE_REDIS_PASSWORD_<NOME>`), com o nome antigo do DSH como fallback.

## Origem

O codigo vem de `D:\Projetos\dsh-suite` (repositorio do autor dos plugins). O
`scripts/copy-from-dsh.ps1` refaz a copia de forma reproduzivel, sem escrever na origem.
