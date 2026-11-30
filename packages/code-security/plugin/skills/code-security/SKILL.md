---
name: code-security
description: Use quando a tarefa envolver segurança de código - varrer o workspace em busca de segredos, injeção e criptografia fraca, revisar o diff do Git, auditar dependências, aceitar uma linha de base ou gerar relatório SARIF/Markdown. Tambem quando o usuario falar em "segurança de código", "vulnerabilidade", "SAST", "segredo no código", "revisar o diff" ou "auditar dependências".
---

# Segurança de código

Dez ferramentas de revisão de segurança sobre o workspace da sessão, com as mesmas
regras, a mesma linha de base e o mesmo gate de severidade.

## Antes de comecar

1. Rode `secure_health`: ele confirma o diretório de estado, o gate de severidade, os
   limites de varredura e se os motores opcionais estao instalados. Nao faz rede.
2. Escolha a rota pelo que o usuario pediu (varredura local, diff do Git ou
   dependencias) e chame apenas a ferramenta correspondente.

## Ferramentas

| Ferramenta | Quando usar | Escreve |
| :-- | :-- | :-- |
| `secure_scan` | Varrer o workspace inteiro ou um arquivo/diretorio (`target`) | Estado |
| `secure_diff` | Revisar as alteracoes do Git (`base`, `staged`, `includeUntracked`) | Estado |
| `secure_fix_verify` | Reconfirmar no mesmo escopo o que foi corrigido | Estado, apenas em reverificacao completa |
| `secure_report` | Resumir estado, politica e cobertura da ultima varredura | Nenhuma |
| `secure_export` | Exportar SARIF 2.1.0 ou Markdown da ultima varredura (`format`, `path`) | Arquivo, se `path` for informado |
| `secure_baseline` | Aceitar os problemas atuais como linha de base (`reason` obrigatorio) | Linha de base |
| `secure_deps` | Inventariar dependencias e auditar avisos do OSV (`audit`) | Nenhuma |
| `secure_policy_show` | Ver a politica `.code-security.json` do projeto | Nenhuma |
| `secure_policy_set` | Gravar a politica do projeto (`policy` = JSON completo) | Arquivo |
| `secure_health` | Diagnostico de configuracao e motores | Nenhuma |

## As tres rotas de varredura

- **Codigo local**: `secure_scan { target: "src" }` (ou `{}` para o workspace
  inteiro). Devolve contagens por severidade, achados com arquivo/linha e a lista de
  problemas novos fora da linha de base.
- **Diff do Git**: `secure_diff { base: "HEAD" }`, `{ staged: true }` para a area de
  stage ou `{ includeUntracked: true }` para incluir arquivos novos. Reporta
  somente problemas que envolvem linhas adicionadas. Se o Git nao conseguir isolar
  atributos com seguranca, a varredura devolve resultado incompleto em vez de um
  diff nao endurecido.
- **Dependencias**: `secure_deps { audit: "none" }` faz o inventario offline dos
  manifestos e lockfiles; `"offline"` exige um banco local do OSV e `"online"`
  consulta o OSV explicitamente (envia nome e versao do pacote, nunca o codigo).
  Inventario nao equivale a auditoria de vulnerabilidades conhecidas.

Depois de corrigir o codigo, rode `secure_fix_verify` no mesmo escopo e com os mesmos
motores: somente uma reverificacao completa encerra achados.

## Motores

- `builtin`: mais de 40 regras de injecao, desserializacao, criptografia, segredos e
  configuracao perigosa. Habilitado por padrao, roda local e sem rede.
- `betterleaks` e `semgrep`: binarios externos **opcionais**. Instale por conta
  propria, aponte o caminho em `enginePaths` (ou coloque no PATH) e selecione `engines:
  ["builtin","semgrep"]`. O plugin nunca instala scanner. Um motor ausente, que
  falhe ou atinja o tempo limite **nao** produz aprovacao: a cobertura fica
  marcada como nao concluida.

## Politica do projeto

O arquivo `.code-security.json` na raiz do projeto define `exclude`, `ignore` e
`failOn`:

```json
{"version":1,"exclude":["vendor/**"],"ignore":[{"ruleId":"SEC-206","file":"test/**","reason":"nao e sensivel"}],"failOn":"high"}
```

Use `secure_policy_show` para ler a politica vigente. `secure_policy_set` substitui
a politica inteira - a escrita **exige aprovacao**.

## Linha de base (baseline)

A linha de base e o conjunto de problemas aceitos. Depois que ela existe, o gate
(`passed`) considera apenas os achados **novos**; os aceitos aparecem como
`acceptedFindings`. `secure_baseline` exige um `reason` e **exige aprovacao**:
aceitar tudo sem revisar antes esconde regressao real.

## Como pedir aprovacao

`secure_policy_set`, `secure_baseline` e `secure_export` com `path` passam pelo
gate. Quando a chamada voltar com "CONFIRMACAO NECESSARIA":

1. mostre ao usuario o motivo devolvido e **pergunte**;
2. so depois da resposta afirmativa, chame a mesma ferramenta com `confirm: true`;
3. se o usuario recusar, nao repita a chamada.

## Quando nao ha findings

Nao e um resultado vazio: e um resultado que precisa ser dito. Responda com o que a
ferramenta devolveu - contagem por severidade, arquivos varridos e cobertura - e
diga que a varredura foi concluida sem achados novos. Se a cobertura estiver parcial
ou um motor opcional nao tiver rodado, diga isso: resultado incompleto nao e
aprovacao de seguranca. Nao afirme que o codigo esta seguro.

## Configuracao

A configuracao fica em `~/.mcode-suite/code-security.json` (ou no caminho apontado
por `MCODESUITE_CODE_SECURITY_CONFIG`): `engines`, `enginePaths`,
`engineTimeoutMs`, `osvDatabaseDir`, `maxFiles`, `maxFileBytes`, `failOn` e
`stateDir`.

## Onde a varredura pode acontecer

O alvo precisa ficar dentro da raiz autorizada. Por padrao, a raiz e a pasta do
usuario (e o cliente MCP expoe essa pasta); com `workspaceRoot` na configuracao, a raiz
vira o diretorio que voce autorizar - e' a escolha do usuario sobre o que pode ser
varrido. Exemplo no ambiente CloudPilot:

```json
{ "workspaceRoot": "D:\\Projetos" }
```

Um alvo fora dessa raiz e' recusado com a mensagem de que o alvo deve permanecer dentro
do workspace. Se o usuario pedir para varrer um projeto que esta fora da raiz, peça para
ajustar `workspaceRoot` - nao contorne o limite. O estado (linha de base, cobertura, historico) fica por padrao em
`~/.mcode-suite/code-security-state/<workspace>` - na pasta do usuario, nunca dentro
do pacote instalado. Um `stateDir` relativo (por exemplo `.code-security`) no
arquivo de configuracao volta a gravar o estado junto do projeto.
