# Portabilidade dos plugins do DSH Harness para o MiniMax Code

Este documento e' o contrato da porta. Quem portar um plugin precisa seguir exatamente
o que esta escrito aqui, para que os quatro pacotes tenham a mesma forma, o mesmo
comportamento de aprovacao e o mesmo padrao de teste.

## 1. O que muda (e o que nao muda)

**Nao muda:** o codigo de negocio herdado. `src/` vem do `dsh-suite` com as ferramentas,
os adaptadores, o lexer de SQL, as operacoes de Redis, o scanner de seguranca e os
testes. O `apply(ctx, config)` original e' chamado tal e qual.

**Muda:**
- a importacao de `@stardustlc/dsh-updates` (servico de atualizacao do DSH) sai do
  `src/index.ts`, junto com a chamada `registerUpdates(ctx, ...)`;
- `cordis.patch.yml` (configuracao do profile do DSH) sai: a configuracao passa a ser
  lida de um arquivo JSON do usuario;
- cada plugin ganha um `src/mcp.ts` (ponto de entrada MCP) e um `plugin/` (template do
  pacote MiniMax Plugin).

## 2. Layout do projeto

```text
mcode-suite/
  packages/<pacote>/
    src/            codigo herdado do DSH + mcp.ts
    test/           testes herdados, adaptados ao runtime novo
    docs/           documentacao de uso herdada (fonte da Skill)
    plugin/         template do pacote MiniMax Plugin
      .minimax-plugin/plugin.json
      servers.mcp.json
      icon.webp
      skills/<pacote>/SKILL.md
  runtime/src/      runtime compartilhado (host simulado + servidor MCP)
  scripts/          scaffold, build, teste, instalacao
```

## 3. O runtime compartilhado

`runtime/src/start.ts`:

```ts
startPlugin({
  name: 'mcode-sql',              // nome do servidor MCP
  version: '0.1.0',
  apply,                          // apply(ctx, config) herdado do DSH
  config,                         // objeto de configuracao ja carregado
  gatedTools: [...],              // ferramentas que podem pedir confirmacao
  cwd, env, inject, log,
})
```

Ele sobe o `DshHost` (simulador do host do DSH), chama `apply(host.ctx, config)` e expoe
as ferramentas registradas como servidor MCP stdio.

Mapeamento de aprovacao (preserva a semantica do DSH):

| Decisao do host | Comportamento no MCP |
| --- | --- |
| `allow` | a ferramenta executa |
| `deny` | a chamada devolve erro (`isError: true`) e nada executa |
| `ask` | a chamada devolve o texto de confirmacao; so executa quando o agente repete a chamada com `confirm: true` |

Por isso as ferramentas `gated` recebem um parametro booleano `confirm` no schema.

## 4. O que o `mcp.ts` de cada plugin deve fazer

```ts
import { loadConfig } from '../../../runtime/src/config.js'
import { startPlugin } from '../../../runtime/src/start.js'
import { apply } from './index.js'

const { config, error } = loadConfig('sql')
if (error !== undefined) console.error('[mcode-sql] configuracao invalida: ' + error)

startPlugin({
  name: 'mcode-sql',
  version: '0.1.0',
  apply,
  config,
  gatedTools: ['sql_exec'],
})
```

Regras:
- `gatedTools` pode ser uma lista ou uma funcao `(tools) => string[]`, avaliada depois
  do `apply` (util quando a classificacao de leitura/escrita vem do proprio plugin);
- a configuracao vem de `loadConfig('<pacote>')`: `MCODESUITE_<PACOTE>_CONFIG` ou
  `~/.mcode-suite/<pacote>.json`. Nenhum arquivo de credencial entra no repositorio;
- erros de configuracao vao para `stderr` (stdout e' do JSON-RPC).

## 5. Manifesto e Skill

O template `plugin/` ja vem gerado por `scripts/scaffold-plugin.mjs`. Ajuste apenas:
- `description`: texto proprio do plugin;
- `exampleQueries`: 2 a 4 consultas de exemplo reais, em portugues;
- `version`: semver do pacote.

O servidor e' gerado como `server.mjs` (ESM). O `args` do `servers.mcp.json` tem de
ser `["./server.mjs"]`: a pasta do plugin instalado nao tem `package.json`, e um
`.js` seria carregado como CommonJS pelo Node.

A Skill fica em `plugin/skills/<pacote>/SKILL.md`, com frontmatter:

```markdown
---
name: <pacote>
description: <quando o agente deve carregar esta Skill>
---

# <Titulo>

<procedimento reaproveitavel>
```

A Skill e' a traducao do `docs/USAGE.md` herdado para o MiniMax Code: quando usar, como
configurar, quais ferramentas chamar, quais sao destrutivas e o que fazer quando a
configuracao faltar. Nao copie o manual inteiro: escreva o procedimento.

## 6. Testes

Os testes herdados usam `node --test` e importam de `../lib/index.js` (compilado).
Regras:
- `tsconfig.json` compila `src` (menos `src/mcp.ts`) para `lib/`;
- `tsconfig.mcp.json` faz o type-check do `mcp.ts` junto com o runtime;
- rode `node scripts/run-tests.mjs <pacote>` para compilar e testar;
- o runtime e' TypeScript: nos testes, importe o JS compilado em
  `../../../runtime/lib/host.js` (o runner compila o runtime antes dos testes);
- acrescente um teste de paridade que use o `DshHost`: chame `apply(ctx, config)` e
  verifique as ferramentas registradas, com descricao e inputSchema validos;
- `test/manifest.test.mjs` testava o `cordis.patch.yml` do DSH: reescreva para
  testar o manifesto MiniMax do pacote;
- `test/register.test.mjs` (ou equivalente) usa um `ctx` falso: pode ficar como esta,
  mas aproveite para acrescentar um caso que use o `DshHost` do runtime;
- testes do painel web do DSH (`client-ui`, `settings-web`) nao tem equivalente no
  MiniMax Code: remova-os ou deixe-os pulando com uma explicacao;
- nada de teste pode depender de rede, de Docker local ou de banco real.

## 7. Definicao de pronto (por plugin)

1. `npx tsc -p packages/<pacote>/tsconfig.json` compila sem erro;
2. `npx tsc -p packages/<pacote>/tsconfig.mcp.json` (noEmit) passa;
3. `node scripts/run-tests.mjs <pacote>` verde;
4. o servidor MCP responde `initialize` e `tools/list` com as ferramentas esperadas;
5. nenhuma referencia a `@stardustlc/dsh-updates`, `cordis.patch.yml` ou servico do
   host do DSH ficou pendente no codigo do plugin.
