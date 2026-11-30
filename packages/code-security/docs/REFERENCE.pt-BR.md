> Referência completa do plugin de segurança de código do MiniMax Code: instalação, configuração, ferramentas, limites e diagnóstico de erros. O [guia de uso](USAGE.md) traz o passo a passo; este documento lista cada campo e parâmetro.

# mcode-code-security
**Português (Brasil)** · [English](docs/REFERENCE.en.md)


Inspecione código e alterações do Git a partir do MiniMax Code, revise as evidências dos
achados e verifique as correções. As regras embutidas rodam localmente e podem ser
complementadas por Semgrep, Betterleaks e OSV, com achados, skips e verificações
incompletas reportados separadamente.

[Guia de uso](USAGE.md) · [Full reference (English)](REFERENCE.en.md) · [Registro de mudanças](../CHANGELOG.md) · [Histórico de validação](VALIDATION.md)

## O que ele faz

- Varrer arquivos, diretórios ou diffs do Git com localizações e evidências de código.
- Separar os problemas já aceitos (linha de base) dos problemas novos, com gate de
  severidade por limiar.
- Usar opcionalmente o Betterleaks para segredos, o Semgrep CE para fluxo de dados e o OSV
  para avisos de dependências.
- Exportar SARIF 2.1.0 ou Markdown, manter linhas de base e auditar o diff do Git com o
  Git endurecido.
- Escrever somente com aprovação do usuário: política do projeto, linha de base e
  exportação com arquivo de destino.

## Instalação no MiniMax Code

O plugin é um pacote local do MiniMax Code: o Desktop lê a pasta de plugins do usuário e sobe
o servidor MCP `mcode-code-security` (stdio).

O código-fonte fica em `D:\Projetos\mcode-suite\packages\code-security`. Na raiz do
`mcode-suite`:

```bash
npm run build            # empacota os plugins em plugins/<pacote>/
npm run install:plugins  # copia para C:\Users\ECUNHA\.minimax\plugins
```

O destino é `C:\Users\ECUNHA\.minimax\plugins\mcode-code-security` (o nome vem do
manifesto do plugin). Depois da instalação, as ferramentas do servidor MCP entram no
catálogo da sessão seguinte.

## Começando a usar

1. Na sessão do repositório-alvo, escolha o projeto inteiro ou as alterações Git atuais.
2. Peça ao assistente, por exemplo: "Revise estas alterações em busca de problemas de
   segurança; reporte gatilhos concretos e evidências de código."
3. O assistente chama `secure_scan` (código local), `secure_diff` (alterações) ou
   `secure_deps` (dependências), conforme o pedido.
4. Reverifique o mesmo escopo depois de corrigi-lo, com `secure_fix_verify`, mantendo os
   motivos de falso positivo e as decisões humanas ainda em aberto.

## Ferramentas

| Ferramenta | Parâmetros | Devolve |
| :-- | :-- | :-- |
| `secure_scan` | `target`, `engines`, `remote` | Contagens por severidade, achados, `newFindings`, `acceptedFindings`, `passed`, `failOn` |
| `secure_diff` | `base`, `staged`, `target`, `includeUntracked`, `engines` | O mesmo formato do `secure_scan`, restrito às linhas adicionadas |
| `secure_fix_verify` | `target`, `engines` | `closed`, `remaining`, `fresh`, `passed` |
| `secure_report` | — | Estado da última varredura, política, cobertura, `byRule`, `byFile`, histórico |
| `secure_export` | `format`, `path` | Texto SARIF ou Markdown e o caminho gravado |
| `secure_baseline` | `reason` (obrigatório) | Arquivo de estado, `acceptedCount` e a linha de base |
| `secure_deps` | `target`, `audit` | Inventário de dependências, riscos e avisos do OSV |
| `secure_policy_show` | — | Arquivo da política e o conteúdo vigente |
| `secure_policy_set` | `policy` (JSON completo) | Arquivo gravado e a política normalizada |
| `secure_health` | — | Limites, gate de severidade, diretório de estado, motores e cache do OSV |

## Configuração

Arquivo JSON do usuário, fora do pacote instalado:

- `~/.mcode-suite/code-security.json` (padrão);
- `MCODESUITE_CODE_SECURITY_CONFIG` — caminho alternativo;
- `MCODESUITE_HOME` — troca a pasta base de `~/.mcode-suite`.

| Campo | Tipo | Padrão | Faixa / observação |
| :-- | :-- | :-- | :-- |
| `engines` | `string[]` | `["builtin"]` | `builtin`, `betterleaks`, `semgrep`; ao menos um |
| `enginePaths` | objeto | `{}` | Chaves `betterleaks`, `semgrep`, `osv` → caminho do executável |
| `engineTimeoutMs` | número | `60000` | 1000 a 180000 |
| `osvDatabaseDir` | string | — | Diretório do cache offline do OSV |
| `maxFiles` | número | `5000` | Limitado a 10 a 100000 |
| `maxFileBytes` | número | `2097152` | Limitado a 65536 a 20971520 bytes |
| `failOn` | string | `medium` | `critical`, `high`, `medium`, `low` |
| `stateDir` | string | `~/.mcode-suite/code-security-state/<workspace>` | Relativo resolve no workspace da sessão |
| `stateDirRelative` | — | — | Derivado; indica que o `stateDir` é relativo |
| `remoteHost` | string | — | `usuario@host`; habilita o modo remoto |
| `remoteUser` | string | — | Usado quando `remoteHost` não traz `@` |
| `remoteKeyPath` | string | — | Chave SSH; aceita `~` |
| `remotePort` | número | `22` | 1 a 65535 |
| `remoteCommand` | `string[]` | `["sudo","-n","stackctl","shell","--"]` | Prefixo do comando remoto |
| `remoteSshPath` | string | — | Cliente SSH; padrão é o OpenSSH do sistema |
| `remoteSshOptions` | `string[]` | `[]` | Opções extras do `ssh -o` |
| `remoteContainer` | string | — | Obrigatório quando `remoteHost` está definido |
| `remotePath` | string | `/app` | Caminho absoluto dentro do contêiner |

O estado (linha de base, cobertura, histórico) fica por padrão em
`~/.mcode-suite/code-security-state/<workspace>` — na pasta do usuário, nunca dentro do
pacote instalado.

## Política do projeto

Arquivo `.code-security.json` na raiz do workspace, com `version`, `exclude`, `ignore`
e `failOn`. É lido por `secure_policy_show` e gravado por `secure_policy_set`, que
substitui a política inteira e exige aprovação. Limites: arquivo comum dentro do workspace,
até 256 KiB, 256 padrões de exclusão, 512 regras de ignore, 1.024 caracteres por glob e
32 KiB no total.

## Escopo da varredura

O alvo precisa estar dentro do workspace da sessão. O workspace vem do diretório de trabalho
do servidor MCP ou da variável `MCODESUITE_WORKSPACE`; um alvo fora dele é recusado, e
links simbólicos ou junções não são atravessados.

## Aprovação

`secure_policy_set`, `secure_baseline` e `secure_export` com `path` passam pelo gate.
A primeira chamada devolve `CONFIRMACAO NECESSARIA` e o motivo; a operação só executa
quando a mesma ferramenta é chamada de novo com `confirm: true`, depois da confirmação do
usuário. `secure_baseline` exige `reason`.

## Motores

`builtin` está sempre disponível (mais de 40 regras, local, sem rede). `betterleaks` e
`semgrep` são binários externos opcionais, instalados pelo usuário e nunca pelo plugin.
Um motor ausente, que falhe ou atinja o tempo limite não produz aprovação: a cobertura fica
marcada como não concluída. O OSV é usado pelo `secure_deps` no modo `offline` (cache
local) ou `online` (consulta ao OSV com nome e versão do pacote).

## Saídas

- **SARIF 2.1.0** — `version`, `$schema`, `runs`, driver do plugin, regras e resultados
  com `file:line` e `partialFingerprints`.
- **Markdown** — tabela com severidade, regra, CWE, arquivo:linha e descrição.

## Licença

[MIT](../LICENSE)
