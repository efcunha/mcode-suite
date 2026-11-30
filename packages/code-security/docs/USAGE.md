# Guia de segurança de código
**Português (Brasil)** · [English](docs/USAGE.en.md)


[Visão geral](../README.md) · [Referência completa](REFERENCE.pt-BR.md) · [Registro de alterações](../CHANGELOG.md)

## Instalação no MiniMax Code

O plugin é um pacote local do MiniMax Code: o Desktop lê a pasta de plugins do usuário e sobe
o servidor MCP `mcode-code-security` (stdio). As ferramentas entram no catálogo de
ferramentas da sessão seguinte.

O código-fonte fica em `D:\Projetos\mcode-suite\packages\code-security`. Na raiz do
`mcode-suite`:

```bash
npm run build            # empacota os plugins em plugins/<pacote>/
npm run install:plugins  # copia para C:\Users\ECUNHA\.minimax\plugins
```

O destino da instalação é `C:\Users\ECUNHA\.minimax\plugins\mcode-code-security` — o
nome vem do `name` do manifesto do plugin. O `npm run install:plugins` substitui o
conteúdo da pasta pelo pacote recém-empacotado, então rode `npm run build` antes de
reinstalar.

## Configuração do plugin

A configuração é um arquivo JSON do usuário, fora do pacote instalado e do repositório.
A ordem de resolução é:

1. `MCODESUITE_CODE_SECURITY_CONFIG` — caminho de um arquivo JSON;
2. `MCODESUITE_HOME/code-security.json`;
3. `~/.mcode-suite/code-security.json` (padrão).

Um arquivo de configuração inválido não derruba o servidor: o erro aparece no `stderr` e o
plugin sobe sem configuração — nesse estado, as ferramentas de varredura recusam trabalhar e
`secure_health` reporta `configurationError`.

### Campos aceitos

| Campo | Tipo | Padrão | O que faz |
| :-- | :-- | :-- | :-- |
| `engines` | `string[]` | `["builtin"]` | Motores usados: `builtin`, `betterleaks`, `semgrep`. Ao menos um é obrigatório. |
| `enginePaths` | objeto | `{}` | Caminho do executável por motor: chaves `betterleaks`, `semgrep` e `osv`. |
| `engineTimeoutMs` | número | `60000` | Tempo limite dos motores externos, em ms (1000 a 180000). |
| `osvDatabaseDir` | string | — | Diretório do cache local do OSV (modo offline). Sem o campo, são usados `OSV_SCALIBR_LOCAL_DB_CACHE_DIRECTORY`, `OSV_SCANNER_LOCAL_DB_CACHE_DIRECTORY` ou a pasta de cache do sistema. |
| `maxFiles` | número | `5000` | Limite de arquivos da varredura completa (limitado a 10–100000). |
| `maxFileBytes` | número | `2097152` | Limite de tamanho por arquivo, em bytes (limitado a 65536–20971520, ou seja, 64 KiB a 20 MiB). |
| `failOn` | string | `medium` | Limiar do gate de severidade: `critical`, `high`, `medium` ou `low`. |
| `stateDir` | string | `~/.mcode-suite/code-security-state/<workspace>` | Diretório do estado (linha de base, cobertura, histórico). Caminho relativo é resolvido a partir do workspace da sessão. |
| `stateDirRelative` | — | — | Não é editável: é o valor derivado que indica que o `stateDir` é relativo, gravado junto do projeto. |

Exemplo completo:

```json
{
  "engines": ["builtin", "semgrep"],
  "enginePaths": {
    "betterleaks": "C:\\tools\\betterleaks.exe",
    "semgrep": "C:\\tools\\semgrep.exe",
    "osv": "C:\\tools\\osv-scanner.exe"
  },
  "engineTimeoutMs": 60000,
  "osvDatabaseDir": "C:\\cache\\osv",
  "maxFiles": 5000,
  "maxFileBytes": 2097152,
  "failOn": "medium",
  "stateDir": ".code-security"
}
```

### Varredura remota (opcional)

Quando o código de produção só existe dentro de contêineres em um servidor remoto, a
varredura pode ser feita por SSH, sem trazer o código para a máquina local. O bloco
remoto aceita:

| Campo | O que faz |
| :-- | :-- |
| `remoteHost` | Host remoto, no formato `usuario@host`. Obrigatório para ligar o modo remoto. |
| `remoteUser` | Usuário remoto, usado quando `remoteHost` não traz `@`. |
| `remoteKeyPath` | Caminho da chave privada SSH (aceita `~`). |
| `remotePort` | Porta SSH (padrão 22). |
| `remoteCommand` | Prefixo do comando remoto (padrão `["sudo", "-n", "stackctl", "shell", "--"]`). |
| `remoteSshPath` | Caminho do cliente SSH (padrão: o OpenSSH do sistema). |
| `remoteSshOptions` | Opções extras do `ssh -o`. |
| `remoteContainer` | Nome do contêiner a varrer. Obrigatório quando `remoteHost` está definido. |
| `remotePath` | Caminho dentro do contêiner (padrão `/app`). |

```json
{
  "remoteHost": "admin@86.48.21.112",
  "remoteKeyPath": "C:\\Users\\ECUNHA\\.ssh\\id_ed25519_contabo",
  "remoteContainer": "cip-api",
  "remotePath": "/app/src"
}
```

Depois é só pedir a varredura com o escopo remoto:

```json
{ "remote": { "container": "cip-api", "path": "/app/src" } }
```

O prefixo `remoteCommand` precisa apontar para o comando real do daemon: em stacks
rootless de Podman o runtime fica dentro do `stackctl` e o usuário padrão não enxerga
contêiner nenhum, por isso o padrão é `sudo -n stackctl shell --`. O `secure_health`
verifica a conexão e mostra se o caminho dentro do contêiner está legível.

## Escopo e estado

O **workspace da sessão** vem do diretório de trabalho do servidor MCP ou da variável
`MCODESUITE_WORKSPACE`; um alvo de varredura fora desse workspace é recusado com a
mensagem `O alvo da varredura deve permanecer dentro do workspace da sessão`. Links
simbólicos e junções de diretório não são atravessados.

O estado fica, por padrão, em `~/.mcode-suite/code-security-state/<workspace>` — na pasta
do usuário, nunca dentro do pacote instalado. Cada workspace recebe uma pasta própria,
derivada do diretório de trabalho. Dentro dela ficam o `state.json` (última varredura,
histórico — no máximo 50 registros — e a linha de base). Um `stateDir` relativo grava o
estado junto do projeto.

Padrões: 5.000 arquivos, 2 MiB por arquivo, no máximo 64 MiB por snapshot completo.
Diretórios de build, `node_modules`, `.git` e `.code-security` são excluídos. Arquivos
ilegíveis, grandes demais e limites de parsing ou saída são marcados como incompletos. As
varreduras cobrem um workspace ou o diff do Git, não cada commit histórico.

Locks e substituição atômica protegem as escritas concorrentes de histórico e linha de base.
Registros corrompidos são preservados e reportados. Credenciais detectadas por completo
são redigidas antes do retorno, da persistência e da exportação.

## Política do projeto

Arquivo de política: `.code-security.json` na raiz do workspace.

```json
{"version":1,"exclude":["vendor/**","generated/**"],"ignore":[{"ruleId":"SEC-206","file":"test/**","reason":"Não é sensível"}],"failOn":"high"}
```

- `exclude` — padrões de caminho que a varredura não visits (até 256 padrões);
- `ignore` — regras aceitas em um caminho, com `ruleId`, `file` e `reason` (até 512 regras);
- `failOn` — limiar do gate, que sobrepõe o `failOn` da configuração do plugin.

Limites: arquivo comum dentro do workspace, no máximo 256 KiB; cada glob com até 1.024
caracteres e 32 KiB no total. `secure_policy_show` lê a política vigente;
`secure_policy_set` substitui a política inteira e **exige aprovação**.

## Motores

| Motor | Cobertura | Padrão |
| :-- | :-- | :-- |
| `builtin` | Mais de 40 padrões de injeção, desserialização, criptografia, segredos, configuração e caminho/rede | Habilitado; local; sem rede |
| `betterleaks` | Padrões de segredos específicos de plataforma e genéricos | Opcional; binário externo |
| `semgrep` | Regras de taint de comando, HTML e SQL em JS/TS; taint de comando em Python | Opcional; binário externo |
| OSV (`osv-scanner`) | Versões de dependências resolvidas e avisos conhecidos | Escolhido no `secure_deps` |

O `builtin` está sempre disponível e não faz rede. `betterleaks` e `semgrep` são
binários externos **opcionais**: instale por conta própria, aponte o caminho em
`enginePaths` (ou coloque no PATH) e selecione `engines: ["builtin","semgrep"]`. O plugin
nunca instala scanner. O Semgrep é chamado com métricas e verificação de versão desligadas.

Um motor selecionado que esteja ausente, falhe, atinja o tempo limite ou retorne saída
incompleta **não pode produzir uma aprovação**: a cobertura fica marcada como não concluída.
A ausência de arquivos elegíveis aparece explicitamente como não executada. Achados na mesma
posição com o mesmo CWE são mesclados, mantendo os motores de origem.

Os achados HTML das regras embutidas são padrões de sink de baixa confiança: somente um
import de `dompurify` verificado lexicalmente e uma chamada de sanitização padrão os
suprimem. O Semgrep fornece evidência de fluxo de dados em arquivo único, não análise entre
arquivos nem prova de explorabilidade.

## As três rotas de varredura

- **Código local** — `secure_scan { "target": "src" }`, ou `{}` para o workspace inteiro.
  Devolve contagens por severidade, achados com arquivo/linha e a lista de problemas novos
  fora da linha de base.
- **Diff do Git** — `secure_diff { "base": "HEAD" }`; `{ "staged": true }` revisa a área
  de stage; `{ "includeUntracked": true }` inclui arquivos novos não rastreados. Reporta
  somente problemas que envolvem linhas adicionadas.
- **Dependências** — `secure_deps { "audit": "none" }` faz o inventário offline dos
  manifestos e lockfiles; `"offline"` exige um banco local do OSV e `"online"` consulta o
  OSV explicitamente (envia nome e versão do pacote, nunca o código-fonte). Inventário não
  equivale a auditoria de vulnerabilidades conhecidas.

Depois de corrigir o código, rode `secure_fix_verify` no mesmo escopo e com os mesmos
motores: somente uma reverificação completa encerra achados.

### Modos de dependência

- **Inventário (offline)** faz o parsing das declarações de npm, PEP 621, Poetry, grupos de
  dependências do Python, Cargo, Go e outras. Erros de parsing e declarações dinâmicas são
  explícitos. As flags de risco de versão não constituem uma auditoria de CVE.
- **Banco de dados local** usa o modo totalmente offline do OSV. Bancos de dados ausentes e
  lockfiles malformados são verificações incompletas. O cache fica em
  `<osvDatabaseDir>/osv-scalibr/<ecossistema>/all.zip`.
- **Online** permite explicitamente consultar o OSV com nomes de pacotes, versões resolvidas e
  metadados de dependências. O código-fonte não é enviado. Nenhum gerenciador de pacotes,
  script de instalação ou build do projeto é executado.

Use `package-lock.json`, `pnpm-lock.yaml`, `uv.lock` ou outro lockfile resolvido
suportado: um intervalo de versão declarado não substitui uma versão instalada. Pacotes de
fonte local não são contados como verificados contra avisos públicos. Os IDs de aviso e as
versões corrigidas upstream são retornados; a compatibilidade ainda precisa ser testada.

## Ferramentas

| Ferramenta | Principais argumentos e finalidade | Escritas |
| :-- | :-- | :-- |
| `secure_scan` | `target` opcional, `engines`, `remote`; grava o estado | Estado |
| `secure_diff` | `base` (padrão `HEAD`), `staged`, `target`, `includeUntracked` (padrão `false`), `engines` | Estado |
| `secure_fix_verify` | Reutiliza o escopo e os motores anteriores; estreitar o escopo é rejeitado | Estado, apenas após uma reverificação completa |
| `secure_report` | Achados mais recentes, divisão da linha de base, cobertura e histórico | Nenhuma |
| `secure_export` | `format`: `sarif` ou `markdown`; `path` opcional | Aprovação ao gravar um `path` |
| `secure_baseline` | `reason` obrigatório; aceita todos os achados atuais | Aprovação |
| `secure_deps` | `target`; `audit`: `none`, `offline` ou `online` | Nenhuma |
| `secure_policy_show` | Mostra a política do projeto | Nenhuma |
| `secure_policy_set` | `policy`: JSON completo da política | Aprovação |
| `secure_health` | Limites, gate de severidade, diretório de estado, motores e cache do OSV | Nenhuma |

Exemplo de argumentos para `secure_scan`:

```json
{"target":"src","engines":["builtin","betterleaks","semgrep"]}
```

As reverificações mantêm o `target` anterior, a base do Git, o modo de stage e a seleção de
motores. Uma verificação incompleta não encerra nenhum achado anterior. Uma regra que deixa
de corresponder é algo diferente de os testes da aplicação passarem. Os registros de diff
legados não têm os metadados completos de escopo: rode o `secure_diff` uma vez após a
atualização, antes de reverificar um registro desses.

## Linha de base e gate de severidade

A linha de base é o conjunto de problemas aceitos. Depois que ela existe, o gate
(`passed`) considera apenas os achados **novos**; os aceitos aparecem como
`acceptedFindings`. `secure_baseline` exige um `reason` e **exige aprovação**: aceitar
tudo sem revisar antes esconde regressão real. O motivo fica gravado no estado (por
exemplo: legado histórico, com correção prevista na v1.2).

O gate reprova quando existe achado novo com severidade igual ou superior a `failOn`. A
política do projeto (`.code-security.json`) tem precedência sobre o `failOn` da
configuração do plugin. Uma varredura incompleta nunca resulta em aprovação.

## Aprovação

`secure_policy_set`, `secure_baseline` e `secure_export` com `path` passam pelo gate.
A primeira chamada devolve `CONFIRMACAO NECESSARIA` e o motivo da operação; nada é
executado. Depois da confirmação explícita do usuário, chame a mesma ferramenta de novo com
`confirm: true`. Se o usuário recusar, não repita a chamada. As ferramentas somente leitura
não recebem o parâmetro `confirm`.

## Exportação

`secure_export` usa o resultado guardado no estado:

- `format: "sarif"` (padrão) — SARIF 2.1.0, com `version`, `$schema`, `runs`, o driver
  do plugin, as regras e os resultados com `file:line`;
- `format: "markdown"` — tabela de severidade, regra, CWE, arquivo:linha e descrição.

Sem `path`, o texto é só devolvido na resposta. Com `path`, o arquivo é gravado (e a
gravação exige aprovação).

## Git não suportado

Se o Git não conseguir isolar atributos com segurança, a varredura de diff informa resultado
incompleto em vez de recorrer a comandos que poderiam executar filtros do repositório.
Atualize o Git ou use a varredura de arquivo completo; incompleto não é aprovação de
segurança.

Atributos de worktree, globais e de sistema são excluídos da conversão do diff. As regras
efetivas em `info/attributes`, incluindo o diretório Git comum de worktrees vinculados,
interrompem a revisão do diff porque têm precedência sobre esse isolamento. Nenhum filtro é
executado e o estado anterior da varredura é preservado. O plugin nunca edita a configuração
do Git. Arquivos vazios ou que contenham apenas comentários continuam sendo suportados.

O Git roda com diff/textconv externos desabilitados, e a configuração executável do próprio
repositório revisado também é neutralizada: toda chamada do Git passa
`-c core.fsmonitor=false`, e as execuções de diff usam `--attr-source=<empty tree>` para
que o `.gitattributes` do worktree deixe de valer (um `filter.<driver>.clean` nem é
executado nem consegue reescrever o diff). `--attr-source` exige Git 2.40+; em versões
mais antigas ou incompatíveis, a varredura de diff falha fechada e informa resultado
incompleto. Argumentos inválidos, refs do Git e hunks incompletos preservam o estado
anterior.

## O que não existe no MiniMax Code

Este plugin roda como servidor MCP: não há painel visual de segurança, nem índice de
workspaces, nem verificação automática após cada turno, nem tela de configurações. Tudo
acontece pelas dez ferramentas, mediadas pelo assistente. O estado é por workspace e a
configuração é um arquivo JSON do usuário.

## Solução de problemas

Execute `secure_health`: ele não faz requisições de rede e reporta o status e a versão de
cada motor, os limites de tamanho embutidos e o gate de severidade, o diretório de estado, o
diretório de trabalho atual e quais motores estão de fato selecionados.

- **Um motor mostra não instalado**: as regras embutidas continuam funcionando. Se você
  instalou a ferramenta opcional, defina o caminho do executável ou adicione-a ao PATH e
  rode `secure_health` de novo.
- **Uma verificação está incompleta ou parcial**: isso não é uma aprovação e não encerra
  nenhum achado anterior. Estreite o escopo e rode a mesma verificação de novo.
- **A reverificação não marcou nada como corrigido**: somente uma reverificação completa
  encerra achados; uma regra que deixou de corresponder é diferente de os testes do projeto
  revisado passarem.
- **O alvo foi recusado**: o alvo precisa estar dentro do workspace da sessão. Ajuste o
  `target` ou aponte o servidor MCP para a pasta do projeto.
- **A auditoria de dependências diz que o banco de dados offline está indisponível**: o
  cache do OSV é lido em `<osvDatabaseDir>/osv-scalibr/<ecossistema>/all.zip` e precisa
  ser baixado antes; alternativamente escolha a auditoria online, que envia apenas nomes de
  pacotes, versões e metadados de dependências.
- **A exportação contém apenas o resultado mais recente**: `secure_export` exporta a
  verificação guardada no estado; rode de novo antes de exportar, depois de mudar o alvo.
- **A configuração foi recusada**: o `secure_health` mostra o `configurationError` com o
  campo inválido e o valor aceito.

## Desenvolvimento e licenças

O pacote é compilado e empacotado pela raiz do `mcode-suite`
(`npm run build`, `npm run install:plugins`). Os testes do pacote rodam com
`node scripts/run-tests.mjs code-security` a partir da raiz.

O plugin e suas regras originais são [MIT](../LICENSE). Os programas opcionais não são
redistribuídos. Consulte os [avisos de terceiros](../THIRD_PARTY_NOTICES.md). As checagens
estáticas fornecem evidência revisável e não substituem os testes da aplicação nem uma
auditoria de segurança completa.
