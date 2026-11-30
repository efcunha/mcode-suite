# Registro de validação do dsh-sql

[English](VALIDATION.en.md)

## Instalação no DSH

O plugin é distribuído como pacote npm e pode ser instalado no perfil **desktop** (aplicativo local) ou no
perfil **web** (DSH web) do DSH.

**Perfil desktop:**

```bash
dsh plugin --profile desktop add dsh-sql
```

**Perfil web:**

```bash
dsh plugin --profile web add dsh-sql
```

Pelo painel, o caminho equivalente é **Plugins → Adicionar plugin**, informando o nome do pacote. Depois de
instalar, **reinicie o DSH**: a composição do perfil é montada no boot.

Requisito do host: DSH `>=0.2.2-rc.3`.

### Versão do npm × versão deste repositório

O comando acima instala a **última versão publicada no npm**, que pode ser **anterior** ao código deste
repositório — confira `npm view dsh-sql version` e compare com a `version` do `package.json` deste pacote.
Para rodar exatamente o código daqui, instale a pasta local por `link:`, que cria um link simbólico para a
pasta e carrega o código de lá, sem recompilar e sem publicar:

```bash
dsh plugin --profile desktop add link:/caminho/absoluto/dsh-suite/packages/sql
dsh plugin --profile web    add link:/caminho/absoluto/dsh-suite/packages/sql
```

O guia completo da suíte (matriz de pacotes, instalação local, remoção, atualização e verificação) está em
[`docs/INSTALL.md`](https://github.com/efcunha/dsh-suite/blob/main/docs/INSTALL.md).

### Instalação do bundle e verificação da validação

As rodadas de validação registradas abaixo rodaram com o plugin instalado a partir desta suíte. Para
reproduzi-las, instale a pasta local por `link:` no perfil em que a validação roda (desktop ou web) e
execute a suíte de testes:

```bash
pnpm install
pnpm test
```

A regressão opcional de PostgreSQL continua exigindo `DSH_SQL_TEST_POSTGRES` (ver a rodada 0.5.4 abaixo).

## 2026-10-28: 0.5.5

[Correções e limites de aceitação desta rodada](validation-0.5.5.md) · [English](validation-0.5.5.en.md).

Esta página reúne o histórico de validação do README original, preservando as versões, datas e escopos da época. Testes automatizados, verificações de inicialização, operações no navegador e aceitação em serviços reais são registrados separadamente e não se substituem. Os arquivos mais detalhados de aceitação por versão continuam no repositório.

## 0.5.4 (2026-10-28)

- Windows / Node 24.16.0: 71 verificações aprovadas, incluindo uma regressão de integração opcional com PostgreSQL 17.10 real. Banco de testes, tabelas, funções e conta são fixtures isoladas.
- Reproduzido na 0.5.3: depois que uma consulta alterava `default_transaction_read_only`, um SELECT seguinte conseguia gravar por meio de uma função. A 0.5.4 rejeita essa escrita no mesmo banco real, e a consulta permanece sempre em transação somente leitura.
- Cobertura em PostgreSQL real: os dois estados do interruptor readOnly, consultas limitadas e ilimitadas, alteração de configurações da transação atual, rejeição de múltiplos comandos, rejeição de funções de escrita, recuperação após erro, limitação de linhas, cancelamento e escrita legítima via exec. No MySQL foram validados apenas os eventos de stream e o ciclo de vida da conexão com fixtures do mysql2 real, sem conexão a um serviço MySQL real.
- DSH 0.2.1-rc.3 oficial, versão nativa web: a entrada das ferramentas rejeitou as múltiplas instruções e a escrita via PRAGMA do Issue #3 original; o cartão de aprovação no navegador exibiu o DROP que ficava depois dos 200 caracteres e, ao recusar, os dados reais do SQLite permaneceram intactos. O navegador usado foi o Chrome em segundo plano; a janela nativa do Electron não foi validada.
- Para rodar a regressão opcional de PostgreSQL: grave o JSON do objeto de conexão na variável de ambiente `DSH_SQL_TEST_POSTGRES` em um ambiente de teste dedicado e execute `pnpm test`; quando ela não está definida, o item de integração é explicitamente ignorado, sem iniciar nem baixar banco algum.

## Registro original em inglês

Validation host: Harness `0.2.0-rc.1` built from official sources (commit `407e65c8`) with Node `24.16.0` on 2026-09-28. All 53 plugin tests pass in an isolated environment; all 18 plugins mount together in one host registering 6 tools, with tool schemas and health-check contracts passing. No live ports or external services were exercised in this round.
