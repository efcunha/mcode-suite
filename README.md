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

## Estado verificado (2026-11-30)

| Checagem | Resultado |
| :-- | :-- |
| Testes herdados dos 4 plugins | 573 testes, 555 passam, 0 falha (18 pulados por dependencia externa) |
| Type-check | `npm run typecheck` verde (runtime + 4 pacotes) |
| Build dos pacotes | sql 1,8 MiB · redis 514 KiB · docker 58 KiB · code-security 2,3 MiB |
| Conformidade MiniMax Plugin V1 | 4/4 OK (limites, manifesto, icone, MCP, Skills) |
| Pacote instalado (fora do repo, sem package.json pai) | 4/4 sobem e listam as ferramentas |
| Teste funcional | sql grava e le em SQLite de verdade · code-security acha o segredo plantado · redis e docker devolvem erro tratavel sem cair |
| Reconhecimento no Desktop | 4/4 como plugin local, habilitado |
| `dsh-suite` | nao alterado (leitura apenas) |

O `dsh-suite` continua com alteracoes nao commitadas que **nao** sao desta porta: sao a
regeneracao da marca (icones, capas e banners) feita em outra sessao as 13:30.

## Onde as ferramentas aparecem

Depois que o Desktop reconhece o plugin, os servidores MCP entram no catalogo de
ferramentas da sessao seguinte. Nesta sessao (que comecou antes da instalacao) as
ferramentas ainda nao aparecem no catalogo, mas os quatro servidores respondem
initialize e tools/list, como o `scripts/verify-install.mjs` prova.

## Aprovacao: como o DSH vira MCP

O gate do host do DSH e' o waterfall `tools/pre-execute`. O runtime novo o
executa antes de qualquer ferramenta:

- `deny` (somente leitura, ferramenta destrutiva bloqueada, conexao inexistente)
  vira erro na chamada e nada executa;
- `ask` (escrita no SQL, escrita no Redis, `docker_exec`, `docker_manage`
  destrutivo, `secure_policy_set`, `secure_baseline`, `secure_export`)
  vira o texto de confirmacao: a ferramenta so roda quando o agente pergunta ao
  usuario e repete a chamada com `confirm: true`.

As ferramentas sujeitas a aprovacao recebem `confirm` no schema MCP; as de
leitura nao recebem.
