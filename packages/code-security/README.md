**Português (Brasil)** · [English](README.en.md)

<p align="center">
  <img src="assets/cover.png" alt="Capa do plugin Code Security" width="720">
</p>


# Code Security

> **Enxergue os problemas de segurança nas alterações, mostre a evidência e feche o ciclo revalidando a correção.**

Plugin de segurança de código para o **MiniMax Code**: expõe dez ferramentas MCP que
varreram o workspace da sessão em busca de injeção, segredos e criptografia fraca, revisam
o diff do Git, auditam dependências, mantêm uma linha de base e exportam o resultado em
SARIF ou Markdown.

**[Recursos](#recursos) · [Instalação no MiniMax Code](#instalação-no-minimax-code) · [Como usar](#como-usar) · [Configuração](#configuração) · [Referência completa](docs/REFERENCE.pt-BR.md)**
<p align="center">
  <picture>
    <source media="(max-width: 700px) and (prefers-color-scheme: dark)" srcset="docs/assets/intro/workflow-ptbr-mobile-dark.svg">
    <source media="(max-width: 700px)" srcset="docs/assets/intro/workflow-ptbr-mobile-light.svg">
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/intro/workflow-ptbr-dark.svg">
    <img alt="Fluxo de uso do plugin Code Security" src="docs/assets/intro/workflow-ptbr-light.svg" width="1200">
  </picture>
</p>



## Recursos

| Módulo | Principais capacidades |
| :--- | :--- |
| **Varredura estática local** | Mais de 40 regras prontas para usar (injeção, desserialização, criptografia, segredos, configuração perigosa), sobre o workspace inteiro, um arquivo ou um diretório |
| **Revisão do diff do Git** | Só entram no relatório as linhas adicionadas; o Git é chamado sem filtros externos e sem o `.gitattributes` do worktree — quando não dá para isolar isso com segurança, a revisão é marcada como incompleta em vez de entregar um diff não endurecido |
| **Auditoria de dependências** | Inventário offline dos manifestos e lockfiles ou consulta ao OSV (`audit: offline` ou `online`), sem executar gerenciador de pacotes nem script de instalação |
| **Linha de base e gate de severidade** | Os problemas aceitos ficam registrados; o gate `passed` considera apenas os achados novos, e o limiar `failOn` decide o resultado |
| **Exportação SARIF / Markdown** | SARIF 2.1.0 para o pipeline e Markdown para leitura rápida |
| **Escrita sob aprovação** | `secure_policy_set`, `secure_baseline` e `secure_export` com `path` só executam depois da confirmação do usuário |

## Instalação no MiniMax Code

O plugin é um **pacote local do MiniMax Code**. O Desktop lê a pasta de plugins do usuário
e sobe o servidor MCP `mcode-code-security` (stdio), cujas ferramentas entram no catálogo
de ferramentas da **sessão seguinte**.

O código-fonte fica em `D:\Projetos\mcode-suite\packages\code-security`. Para instalar
— ou reinstalar depois de mexer no código —, na raiz do `mcode-suite`:

```bash
npm run build            # empacota os plugins em plugins/<pacote>/
npm run install:plugins  # copia para C:\Users\ECUNHA\.minimax\plugins
```

O `npm run install:plugins` substitui o conteúdo de
`C:\Users\ECUNHA\.minimax\plugins\mcode-code-security` pelo pacote recém-empacotado:
a pasta de destino tem o nome declarado no manifesto do plugin.

## Como usar

A Skill `code-security` do próprio plugin descreve o procedimento; na prática, a conversa
com o assistente é o ponto de entrada:

1. **Diagnóstico**: peça para rodar `secure_health` — ele confirma o diretório de estado, o
   gate de severidade, os limites de varredura e se os motores opcionais estão instalados.
   Não faz requisição de rede.
2. **Escolha a rota** pelo que você pediu:
   - código local — `secure_scan { "target": "src" }` (ou `{}` para o workspace inteiro);
   - alterações do Git — `secure_diff { "base": "HEAD" }`, `{ "staged": true }` para a área
     de stage ou `{ "includeUntracked": true }` para incluir arquivos novos;
   - dependências — `secure_deps { "audit": "none" }` faz o inventário offline dos
     manifestos e lockfiles.
3. **Leia a evidência**: a resposta traz contagem por severidade, achados com
   `arquivo:linha` e a lista de problemas novos fora da linha de base.
4. **Corrija e revalide**: depois da correção, rode `secure_fix_verify` **no mesmo escopo e
   com os mesmos motores** — somente uma reverificação completa encerra achados.
5. **Arquive**: `secure_export` grava a última varredura em SARIF ou Markdown.

### Exemplos de conversa

- **Revisar as alterações atuais**: `Revise os problemas de segurança nas alterações Git atuais, listando a condição de disparo, o local do arquivo e a evidência anonimizada`
- **Varrer o repositório inteiro**: `Verifique os problemas de segurança de código deste projeto, ordenando por risco alto e dando sugestões de correção`
- **Corrigir e revalidar**: `Corrija os problemas de alto risco da última checagem de segurança e depois revalide no mesmo escopo para confirmar que zerou`

## Configuração

A configuração do plugin fica em um arquivo JSON do usuário, fora do pacote instalado:

- `~/.mcode-suite/code-security.json` (padrão);
- ou o caminho apontado por `MCODESUITE_CODE_SECURITY_CONFIG`;
- a pasta base pode ser trocada com `MCODESUITE_HOME`.

Campos aceitos: `engines`, `enginePaths`, `engineTimeoutMs`, `osvDatabaseDir`,
`maxFiles`, `maxFileBytes`, `failOn`, `stateDir` e o bloco de varredura remota
(`remoteHost`, `remoteUser`, `remoteKeyPath`, `remotePort`, `remoteCommand`,
`remoteSshPath`, `remoteSshOptions`, `remoteContainer`, `remotePath`).

O estado (linha de base, cobertura, histórico) fica por padrão em
`~/.mcode-suite/code-security-state/<workspace>`, na pasta do usuário — nunca dentro do
pacote instalado. Um `stateDir` relativo (por exemplo `.code-security`) grava o estado
junto do projeto.

A **política do projeto** é o arquivo `.code-security.json` na raiz do workspace
(`exclude`, `ignore` e `failOn`), lido por `secure_policy_show` e gravado por
`secure_policy_set`.

O alvo da varredura precisa estar dentro do workspace da sessão — o workspace vem do
diretório de trabalho do servidor MCP ou da variável `MCODESUITE_WORKSPACE`, e um alvo
fora dele é recusado.

Detalhe de cada campo, limites e diagnóstico de erros: [referência completa](docs/REFERENCE.pt-BR.md).

## O que saber antes de começar

- `builtin` está sempre disponível; `betterleaks` e `semgrep` são binários externos
  opcionais, **instalados por conta própria** — o plugin nunca instala scanner.
- Um motor ausente, que falhe ou atinja o tempo limite **não** produz aprovação: a
  cobertura fica marcada como não concluída.
- A varredura nunca escreve no código: ela apenas lê, registra o estado e produz relatórios.
- Resultado incompleto não é aprovação de segurança. Diga o que a ferramenta devolveu —
  contagem por severidade, arquivos varridos e cobertura — em vez de afirmar que o código
  está seguro.

## Documentação

- [Guia de uso](docs/USAGE.md) · [Referência completa](docs/REFERENCE.pt-BR.md)
- [Usage guide (English)](docs/USAGE.en.md) · [Full reference (English)](docs/REFERENCE.en.md)
- [Registro de mudanças](CHANGELOG.md) · [Histórico de validação](docs/VALIDATION.md)

## Licença

[MIT](LICENSE)
