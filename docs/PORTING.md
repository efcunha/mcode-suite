Português (Brasil) · [English](PORTING.en.md)

# Contrato de portabilidade

Este documento e' o contrato da porta. Quem portar um plugin precisa seguir exatamente
o que esta escrito aqui, para que os quatro pacotes tenham a mesma forma, o mesmo
comportamento de aprovacao e o mesmo padrao de teste.

## 1. O que muda (e o que nao muda)

**Nao muda:** o codigo de negocio de cada plugin. `src/` traz as ferramentas, os
adaptadores, o lexer de SQL, as operacoes de Redis, o scanner de seguranca e os testes.
O `apply(ctx, config)` e' chamado tal e qual.

**Muda:**
- o ponto de entrada: cada plugin ganha um `src/mcp.ts`;
- a configuracao: em vez de um patch de profile, um arquivo JSON do usuario;
- o empacotamento: em vez de um pacote publicado, um pacote local do MiniMax Code.

## 2. Layout do projeto

```text
packages/<pacote>/
  src/            codigo do plugin + mcp.ts (ponto de entrada MCP)
  test/           testes do plugin contra o runtime novo
  docs/           guia de uso, referencia e diagramas de fluxo
  assets/         capa, banner e icone do plugin
  plugin/         pacote MiniMax Plugin (manifesto, icone, Skill)
runtime/src/      host simulado + servidor MCP stdio
scripts/          scaffold, build, smoke, teste, marca e instalacao
```

## 3. O runtime compartilhado

`runtime/src/start.ts`:

```ts
startPlugin({
  name: 'mcode-sql',              // nome do servidor MCP
  version: '0.1.0',
  apply,                          // apply(ctx, config) do plugin
  config,                         // objeto de configuracao ja carregado
  gatedTools: [...],              // ferramentas que podem pedir confirmacao
  workspace,                      // raiz autorizada (opcional)
  cwd, env, inject, log,
})
```

Ele sobe o `PluginHost` (simulador do host), chama `apply(host.ctx, config)` e expoe as
ferramentas registradas como servidor MCP stdio.

Mapeamento de aprovacao (preserva a semantica original):

| Decisao da politica | Comportamento no MCP |
| --- | --- |
| `allow` | a ferramenta executa |
| `deny` | a chamada devolve erro (`isError: true`) e nada executa |
| `ask` | a chamada devolve o texto de confirmacao; so executa quando o agente repete a chamada com `confirm: true` |

Por isso as ferramentas `gated` recebem um parametro booleano `confirm` no schema.

O `inject` controla o acesso a servicos do host: `'noop'` expoe `ctx.inject` sem efeito
(o painel de configuracoes nao existe aqui) e `'absent'` remove a funcao (o que impede que o
plugin crie estado na pasta de dados do host).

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
- `gatedTools` pode ser uma lista ou uma funcao `(tools) => string[]`, avaliada depois do
  `apply` (util quando a classificacao de leitura/escrita vem do proprio plugin);
- a configuracao vem de `loadConfig('<pacote>')`: `MCODESUITE_<PACOTE>_CONFIG` ou
  `~/.mcode-suite/<pacote>.json`. Nenhum arquivo de credencial entra no repositorio;
- erros de configuracao vao para `stderr` (stdout e' do JSON-RPC);
- o `workspace`, quando informado, tem precedencia sobre a raiz que o cliente MCP expoe.

## 5. Manifesto e Skill

O template `plugin/` ja vem gerado por `scripts/scaffold-plugin.mjs`. Ajuste apenas:
- `description`: texto proprio do plugin;
- `exampleQueries`: 2 a 4 consultas de exemplo reais, em portugues;
- `version`: semver do pacote.

A Skill fica em `plugin/skills/<pacote>/SKILL.md`, com frontmatter:

```markdown
---
name: <pacote>
description: <quando o agente deve carregar esta Skill>
---

# <Titulo>

<procedimento reaproveitavel>
```

A Skill e' o procedimento que o agente carrega: quando usar, como configurar, quais
ferramentas chamar, quais sao destrutivas e o que fazer quando a configuracao faltar.
Nao copie o manual inteiro: escreva o procedimento.

O servidor e' gerado como `server.mjs` (ESM). O `args` do `servers.mcp.json` tem de
ser `["./server.mjs"]`: a pasta do plugin instalado nao tem `package.json`, e um
`.js` seria carregado como CommonJS pelo Node.

## 6. Imagens da documentacao

Cada plugin tem:

- `assets/cover.png` e `assets/banner.png` (gerados por `scripts/make-brand-assets.py`);
- `assets/plugin-icon.webp`, que e' tambem o icone do pacote MiniMax;
- `docs/assets/intro/workflow-<idioma>-<tema>.svg`, nos pares claro/escuro e
  desktop/mobile (gerados por `scripts/make-workflows.py`).

O README do plugin mostra a capa no topo e o diagrama de fluxo logo abaixo da
apresentacao, com `<picture>` para respeitar o tema e a largura da tela.

## 7. Testes

Os testes usam `node --test` e importam de `../lib/index.js` (compilado).
Regras:
- `tsconfig.json` compila `src` (menos `src/mcp.ts`) para `lib/`;
- `tsconfig.mcp.json` faz o type-check do `mcp.ts` junto com o runtime;
- rode `node scripts/run-tests.mjs <pacote>` para compilar e testar;
- o runtime e' TypeScript: nos testes, importe o JS compilado em
  `../../../runtime/lib/host.js` (o runner compila o runtime antes dos testes);
- acrescente um teste de paridade que use o `PluginHost`: chame `apply(ctx, config)` e
  verifique as ferramentas registradas, com descricao e inputSchema validos;
- o teste de manifesto valida o manifesto MiniMax do pacote;
- nada de teste pode depender de rede, de engine local ou de banco real.

## 8. Definicao de pronto (por plugin)

1. `npx tsc -p packages/<pacote>/tsconfig.json` compila sem erro;
2. `npx tsc -p packages/<pacote>/tsconfig.mcp.json` (noEmit) passa;
3. `node scripts/run-tests.mjs <pacote>` verde;
4. o servidor MCP responde `initialize` e `tools/list` com as ferramentas esperadas;
5. `node scripts/validate-plugin.mjs <pacote>` confirma a conformidade do pacote;
6. nenhuma referencia a servico do host antigo ficou pendente no texto do plugin.
