# mcode-suite

Quatro plugins de infraestrutura rodando como **plugins locais do MiniMax Code**: SQL,
Redis, Docker e Code Security. Cada um e' um pacote MiniMax Plugin com um servidor MCP
stdio e uma Skill de uso.

O codigo de negocio veio do `dsh-suite` (repositorio do autor dos plugins do DeepSeek
Harness) e **nao foi reescrito**: o que mudou foi a camada de execucao. O repositorio de
origem (`D:\Projetos\dsh-suite`) nao e' alterado - o `scripts/copy-from-dsh.ps1` refaz a
copia de forma reproduzivel, so de leitura.

## Os quatro plugins

| Pacote | Nome no Desktop | Ferramentas |
| --- | --- | --- |
| `packages/sql` | SQL | sql_list, sql_query, sql_exec, sql_schema, sql_stats, sql_health |
| `packages/redis` | Redis | 13 ferramentas de cache, datastore e lock distribuido |
| `packages/docker` | Docker | docker_ps, docker_logs, docker_images, docker_inspect, docker_exec, docker_manage, docker_health |
| `packages/code-security` | Code Security | 10 ferramentas de varredura, diff, dependencias e politica |

## Como funciona

O `apply(ctx, config)` original de cada plugin e' chamado dentro de um **host simulado**
(`runtime/src/host.ts`) que reproduz a superficie minima do host original:

- `ctx.tools.register` / `ctx.tools.guard`;
- `ctx.subprocess.spawn` (implementado sobre `node:child_process`);
- o waterfall `tools/pre-execute`, onde o host decide negar ou pedir aprovacao;
- `ctx.effect` / `ctx.on('dispose')` para o ciclo de vida.

O adaptador (`runtime/src/start.ts`) traduz as ferramentas registradas para o protocolo MCP:

| Decisao do host | Comportamento no MCP |
| --- | --- |
| `allow` | a ferramenta executa |
| `deny` | erro na chamada, nada executa |
| `ask` | a chamada devolve o texto de confirmacao; so executa na repeticao com `confirm: true` |

As ferramentas sujeitas a aprovacao recebem, no schema MCP, o parametro booleano
`confirm`. As de leitura nao recebem.

O runtime tambem negocia a versao de protocolo do cliente, pede as **raizes do workspace**
(`roots/list`) e repassa a raiz da sessao no mesmo formato que o host original usava
(`exec.agent.session.header.cwd`). Quando a raiz do cliente e' a pasta do usuario - que
guarda credenciais -, a configuracao do plugin pode declarar uma `workspaceRoot` mais
estreita: e' uma escolha explicita do usuario sobre o que pode ser varrido.

## Layout

```text
mcode-suite/
  packages/<pacote>/
    src/        codigo herdado + mcp.ts (ponto de entrada MCP)
    test/       testes herdados, adaptados ao runtime novo
    docs/       documentacao de uso (portada)
    plugin/     template do pacote MiniMax Plugin (manifesto, icone, Skill)
  runtime/src/  host simulado + servidor MCP stdio
  scripts/      scaffold, build, smoke, teste, migracao e instalacao
  examples/     modelos de configuracao
  docs/         contrato de portabilidade
```

## Comandos

```bash
npm install                # dependencias unicas da raiz (o build e' por pacote)
npm run typecheck          # tsc do runtime e dos quatro pacotes
npm test                   # compila e roda a suite herdada de cada plugin
npm run build              # empacota plugins/<pacote>/ (manifesto + server.mjs)
npm run install:plugins    # copia para C:\Users\ECUNHA\.minimax\plugins

node scripts/smoke-mcp.mjs docker       # initialize + tools/list de um pacote
node scripts/verify-install.mjs docker  # sobe o pacote instalado como o Desktop faz
node scripts/check-config.mjs           # testa as conexoes configuradas de cada plugin
node scripts/functional-test.mjs        # exercita ferramentas de verdade
node scripts/migrate-dsh-profile.mjs    # importa a configuracao do profile original
```

O empacotamento usa esbuild: cada `server.mjs` sai autocontido, sem `node_modules`
externo, para respeitar o limite de tamanho do pacote do MiniMax Code. O plugin de SQL
ainda emite `sqlite-process.js` e `sqlite-thread.js` ao lado, porque o motor SQLite sobe
um processo e um worker por caminho relativo.

## Configuracao

Nenhuma credencial entra no repositorio. A configuracao de cada plugin fica em
`~/.mcode-suite/<pacote>.json` (ou no caminho de `MCODESUITE_<PACOTE>_CONFIG`):

```json
{
  "connections": [
    { "name": "cloudpilot", "engine": "postgres", "host": "127.0.0.1", "port": 15432,
      "database": "cloudpilot", "user": "dsh_ro", "readOnly": true, "ssl": "disable" }
  ]
}
```

Senhas podem vir do ambiente (`MCODESUITE_SQL_PASSWORD_<NOME>`,
`MCODESUITE_REDIS_PASSWORD_<NOME>`). O `scripts/migrate-dsh-profile.mjs` importa a
configuracao ja existente no profile original para `~/.mcode-suite`, sem imprimir
segredo nenhum.

### Infraestrutura CloudPilot

| Alvo | Caminho | Detalhe |
| :-- | :-- | :-- |
| PostgreSQL | `127.0.0.1:15432` | tunel SSH aberto por `D:\Projetos\Login-Cloud-Services.ps1`; encaminha para o container `postgres` do VPS |
| Redis | `127.0.0.1:16379` | mesmo script; encaminha para o container `redis` do VPS |
| Containers | SSH | `admin@86.48.21.112`, `podman` via `sudo -n stackctl shell --` |

Com o tunel fechado, as conexoes de banco e cache nao respondem: rode o script antes de
usar os plugins.

## Estado verificado (2026-11-30)

| Checagem | Resultado |
| :-- | :-- |
| Testes herdados dos 4 plugins | 573 testes, 555 passam, 0 falha (18 pulados por dependencia externa) |
| Type-check | `npm run typecheck` verde (runtime + 4 pacotes) |
| Build dos pacotes | sql 1,8 MiB · redis 515 KiB · docker 59 KiB · code-security 2,3 MiB |
| Conformidade MiniMax Plugin V1 | 4/4 OK (limites, manifesto, icone, MCP, Skills) |
| Pacote instalado (fora do repo, sem package.json pai) | 4/4 sobem e listam as ferramentas |
| Teste funcional | sql grava e le em SQLite de verdade · code-security acha o segredo plantado · redis e docker devolvem erro tratavel sem cair |
| Conexoes reais | Postgres e Redis pelo tunel respondem · 38 containers do VPS listados · varredura de seguranca em `D:\Projetos` encontra achados |
| Reconhecimento no Desktop | 4/4 como plugin local, habilitado, sem marca do host original |
| `dsh-suite` | nao alterado (leitura apenas) |

O `dsh-suite` continua com alteracoes nao commitadas que **nao** sao desta porta: sao a
regeneracao da marca (icones, capas e banners) feita em outra sessao.

## Onde as ferramentas aparecem

Depois que o Desktop reconhece o plugin, os servidores MCP entram no catalogo de
ferramentas. Para pegar uma versao nova do pacote em uma sessao aberta, reinicie o
servidor MCP do plugin (o Desktop o sobe de novo) - foi assim que a configuracao e o
build novos passaram a valer no meio desta sessao.

## O que ainda cita o ambiente de origem

Nada disso chega ao usuario - nem no Desktop, nem nas saidas das ferramentas, nem nas
Skills, nem na documentacao de uso. Fica so no historico e na procedencia:

| Onde | O que e |
| :-- | :-- |
| `package.json` (`repository`, `bugs`, `homepage`) | URL do repositorio de onde o codigo veio |
| `CHANGELOG.md` de cada pacote | registro de versoes do upstream |
| `src/config.ts` (redis, sql, docker) | fallback das variaveis de ambiente legadas (`DSH_*_PASSWORD_*`), que segue valendo e e' invisivel |
| `src/web.ts` (sql, redis) | identificadores de protocolo do painel de configuracoes do host original: o painel nao existe aqui, entao o codigo e' inerte |

A documentacao de validacao do upstream (VALIDATION e afins) e o guia do painel de
workspaces foram removidos da porta; continuam no repositorio de origem, que nao e'
alterado.
