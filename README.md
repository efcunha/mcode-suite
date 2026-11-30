Português (Brasil) · [English](README.en.md)

<p align="center">
  <img src="assets/logo-cloudpilot.png" alt="CloudPilot" width="720">
</p>

<h1 align="center">mcode-suite</h1>

<p align="center">
  <img src="assets/plugins/sql.webp" width="72" alt="Plugin SQL">
  <img src="assets/plugins/redis.webp" width="72" alt="Plugin Redis">
  <img src="assets/plugins/docker.webp" width="72" alt="Plugin Docker">
  <img src="assets/plugins/code-security.webp" width="72" alt="Plugin Code Security">
</p>

<p align="center"><strong>Quatro plugins de infraestrutura como plugins locais do MiniMax Code.</strong></p>

Cada plugin é um pacote MiniMax Plugin com um **servidor MCP stdio** e uma **Skill de uso**:
o agente ganha as ferramentas de SQL, Redis, Docker e segurança de código sem sair do Desktop.

| | Plugin | Ferramentas |
| :-- | :-- | :-- |
| <img src="assets/plugins/sql.webp" width="36" alt="SQL"> | **SQL** | `sql_list`, `sql_query`, `sql_exec`, `sql_schema`, `sql_stats`, `sql_health` |
| <img src="assets/plugins/redis.webp" width="36" alt="Redis"> | **Redis** | 13 ferramentas de cache, datastore e lock distribuído |
| <img src="assets/plugins/docker.webp" width="36" alt="Docker"> | **Docker** | `docker_ps`, `docker_logs`, `docker_images`, `docker_inspect`, `docker_exec`, `docker_manage`, `docker_health` |
| <img src="assets/plugins/code-security.webp" width="36" alt="Code Security"> | **Code Security** | 10 ferramentas de varredura, diff, dependências e política |

## Como funciona

Cada plugin expõe as mesmas ferramentas de sempre, com as mesmas garantias: argumentos sem
shell, limite de linhas, modo somente leitura, codec de valores, pool de conexões e **aprovação
explícita antes de qualquer escrita**.

O servidor MCP é o ponto de entrada; atrás dele, um **host simulado** (`runtime/src/host.ts`)
reproduz a superfície mínima de plugins que o `apply(ctx, config)` de cada pacote espera:

- `ctx.tools.register` / `ctx.tools.guard`;
- `ctx.subprocess.spawn` (implementado sobre `node:child_process`);
- o waterfall `tools/pre-execute`, onde a política decide negar ou pedir aprovação;
- `ctx.effect` / `ctx.on('dispose')` para o ciclo de vida.

O adaptador (`runtime/src/start.ts`) traduz as ferramentas registradas para o protocolo MCP:

| Decisão da política | Comportamento no MCP |
| --- | --- |
| `allow` | a ferramenta executa |
| `deny` | erro na chamada, nada executa |
| `ask` | a chamada devolve o texto de confirmação; só executa na repetição com `confirm: true` |

As ferramentas sujeitas a aprovação recebem, no schema MCP, o parâmetro booleano
`confirm`. As de leitura não recebem.

O runtime também negocia a versão de protocolo do cliente, pede as **raízes do workspace**
(`roots/list`) e repassa a raiz da sessão no mesmo formato que o plugin usa internamente. Quando
a raiz do cliente é a pasta do usuário — que guarda credenciais —, a configuração do plugin pode
declarar uma `workspaceRoot` mais estreita: é uma escolha explícita do usuário sobre o que pode
ser varrido.

## Layout

```text
mcode-suite/
  packages/<pacote>/
    src/        código do plugin + mcp.ts (ponto de entrada MCP)
    test/       testes do plugin contra o runtime novo
    docs/       guia de uso, referência e diagramas de fluxo
    assets/     capa, banner e ícone do plugin
    plugin/     pacote MiniMax Plugin (manifesto, ícone, Skill)
  runtime/src/  host simulado + servidor MCP stdio
  scripts/      scaffold, build, smoke, teste, marca e instalação
  assets/       marca da suite e ícones dos plugins
  examples/     modelos de configuração
  docs/         contrato de portabilidade
```

## Comandos

```bash
npm install                # dependências únicas da raiz
npm run typecheck          # tsc do runtime e dos quatro pacotes
npm test                   # compila e roda a suíte de cada plugin
npm run build              # empacota plugins/<pacote>/ (manifesto + server.mjs)
npm run install:plugins    # copia para C:\Users\ECUNHA\.minimax\plugins

node scripts/smoke-mcp.mjs docker       # initialize + tools/list de um pacote
node scripts/verify-install.mjs docker  # sobe o pacote instalado como o Desktop faz
node scripts/check-config.mjs           # testa as conexões configuradas de cada plugin
node scripts/functional-test.mjs        # exercita ferramentas de verdade
```

O empacotamento usa esbuild: cada `server.mjs` sai autocontido, sem `node_modules` externo,
para respeitar o limite de tamanho do pacote do MiniMax Code. O plugin de SQL ainda emite
`sqlite-process.js` e `sqlite-thread.js` ao lado, porque o motor SQLite sobe um processo e um
worker por caminho relativo.

As imagens de marca e os diagramas de fluxo são gerados por scripts versionados:

```bash
python scripts/make-brand-assets.py   # capas e banners dos plugins
python scripts/make-workflows.py      # diagramas de fluxo (claro/escuro, desktop/mobile)
pwsh -File scripts/prepare-images.ps1 # marca da suite a partir das imagens do autor
pwsh -File scripts/sync-sources.ps1 -Source <pasta> # sincroniza o codigo de uma origem externa
```

## Configuração

Nenhuma credencial entra no repositório. A configuração de cada plugin fica em
`~/.mcode-suite/<pacote>.json` (ou no caminho de `MCODESUITE_<PACOTE>_CONFIG`):

```json
{
  "connections": [
    { "name": "cloudpilot", "engine": "postgres", "host": "127.0.0.1", "port": 15432,
      "database": "cloudpilot", "user": "app", "readOnly": true, "ssl": "disable" }
  ]
}
```

Senhas podem vir do ambiente (`MCODESUITE_SQL_PASSWORD_<NOME>`,
`MCODESUITE_REDIS_PASSWORD_<NOME>`). O `scripts/migrate-profile-config.mjs` importa uma
configuração já existente de um profile para `~/.mcode-suite`, sem imprimir segredo nenhum.

### Infraestrutura CloudPilot

| Alvo | Caminho | Detalhe |
| :-- | :-- | :-- |
| PostgreSQL | `127.0.0.1:15432` | túnel SSH aberto por `D:\Projetos\Login-Cloud-Services.ps1`; encaminha para o container `postgres` do VPS |
| Redis | `127.0.0.1:16379` | mesmo script; encaminha para o container `redis` do VPS |
| Containers | SSH | `admin@86.48.21.112`, `podman` via `sudo -n stackctl shell --` |

Com o túnel fechado, as conexões de banco e cache não respondem: rode o script antes de usar os
plugins.

## Estado verificado (2026-11-30)

| Checagem | Resultado |
| :-- | :-- |
| Testes dos 4 plugins | 574 testes, 556 passam, 0 falha (18 pulados por dependência externa) |
| Type-check | `npm run typecheck` verde (runtime + 4 pacotes) |
| Build dos pacotes | sql 1,8 MiB · redis 515 KiB · docker 59 KiB · code-security 2,3 MiB |
| Conformidade MiniMax Plugin V1 | 4/4 OK (limites, manifesto, ícone, MCP, Skills) |
| Pacote instalado (fora do repo, sem package.json pai) | 4/4 sobem e listam as ferramentas |
| Teste funcional | sql grava e lê em SQLite de verdade · code-security acha o segredo plantado · redis e docker devolvem erro tratável sem cair |
| Conexões reais | Postgres e Redis pelo túnel respondem · 38 containers do VPS listados · varredura de segurança em `D:\Projetos` encontra achados |
| Reconhecimento no Desktop | 4/4 como plugin local, habilitado |

## Onde as ferramentas aparecem

Depois que o Desktop reconhece o plugin, os servidores MCP entram no catálogo de ferramentas. Para
pegar uma versão nova do pacote em uma sessão aberta, reinicie o servidor MCP do plugin (o Desktop
o sobe de novo) - foi assim que a configuração e o build novos passaram a valer no meio de uma
sessão.

<p align="center">
  <img src="assets/banner-ef-cunha.png" alt="E F Cunha Soft House" width="820">
</p>
