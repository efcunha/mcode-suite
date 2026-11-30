> Referência completa de uso. A página inicial foi reorganizada por finalidade, instalação e fluxo de operação; aqui ficam os parâmetros detalhados, os limites, as regras de atualização e os links de validação histórica.

# dsh-sql

[English](./REFERENCE.en.md) · [Visão geral](../README.md)

![Capa do plugin dsh-sql (marca CloudPilot)](https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/sql/assets/cover-cloudpilot.png)

Conecte SQLite, MySQL ou PostgreSQL e, no DSH, gerencie conexões por um painel visual de configuração com aplicação imediata, consulte dados e inspecione esquemas e estatísticas em lote. Oferece proteção somente leitura no nível do motor, mascaramento de colunas sensíveis (`redactColumns`), limites de resultado e de tempo limite, porta de aprovação configurável para operações de escrita de alto risco e relatórios separados de estado da conexão e das permissões.

[![npm](https://img.shields.io/npm/v/dsh-sql)](https://www.npmjs.com/package/dsh-sql) [![downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-sql-downloads.svg)](https://www.npmjs.com/package/dsh-sql) [![total downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-sql-total-downloads.svg)](https://www.npmjs.com/package/dsh-sql)

[Explicação das estatísticas de download](https://github.com/STARDUSTLC666/dsh-suite/blob/npm-downloads/README.md)

Seja bem-vindo: se encontrar problemas ou tiver sugestões de melhoria, envie [issues](https://github.com/efcunha/dsh-suite/issues) e [PRs](https://github.com/efcunha/dsh-suite/pulls).

## Recursos

- Painel visual nativo de configuração com aplicação imediata (**Configurações → Banco de dados** / **Configurações → Plugins integrados → Banco de dados** / **Plugins → Banco de dados**), com gerenciamento de múltiplas conexões, `url` de conexão, 6 modos de TLS/`ssl` para bancos em nuvem, teste de conectividade em um clique e mascaramento de senha.
- Inspeção de esquema em lote (campos, valores padrão, valores de enumeração do PostgreSQL, comentários, índices e chaves estrangeiras de uma tabela ou de até 20 tabelas em paralelo) e estatísticas de volume das tabelas do banco.
- Consultas somente leitura no nível do motor, com limites de linhas e de tempo limite (SQLite `PRAGMA query_only`, transações somente leitura independentes no MySQL / PostgreSQL), mascaramento de colunas sensíveis com `redactColumns` (`[REDACTED]`) e saída Markdown / CSV / JSON.
- Bloqueio rígido de escrita com `readOnly` global e por conexão, além de porta de aprovação para operações de escrita de alto risco confirmada pelo host e autoverificação de conexão.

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

## Comece a usar

1. Abra **DSH «Configurações → Banco de dados»** (ou **Configurações → Plugins integrados → Banco de dados** / **Plugins → Banco de dados**, para abrir o painel visual de configuração), adicione suas conexões SQLite, MySQL ou PostgreSQL (com campos individuais ou colando `url` e a configuração `ssl`), teste a conectividade em um clique e salve (aplica imediatamente ao salvar); ative `readOnly` global ou por conexão e o mascaramento de colunas sensíveis com `redactColumns` conforme a necessidade.
2. Peça primeiro ao assistente para ler o esquema das tabelas e depois use consultas somente leitura para conferir alguns registros.
3. Defina com clareza as condições da consulta e o limite de resultados, e confira as colunas retornadas, o estado de mascaramento, a contagem de linhas e se houve truncamento.
4. Só habilite a permissão de escrita quando for realmente necessário: confira a instrução SQL, os parâmetros vinculados e a conexão de destino antes de confirmar; ao terminar, consulte de novo para validar.

## Dependências e configuração

O SQLite precisa de um arquivo de banco acessível; MySQL / PostgreSQL precisam do serviço correspondente e das informações de login (a senha pode ser armazenada de forma mascarada no painel visual de configuração ou fornecida pela variável de ambiente `DSH_SQL_PASSWORD_<NOME_DA_CONEXAO_EM_MAIUSCULO>`).

Para a configuração detalhada (incluindo `url`, `ssl`, `readOnly` por conexão e `redactColumns`), os parâmetros das ferramentas e a solução de problemas, veja o [guia de uso](USAGE.md). Para desenvolver a partir do código-fonte de forma independente, siga o requisito de Node indicado no [package.json](../package.json).

## Documentação

- [Visão geral](../README.md)
- [Uso e solução de problemas](USAGE.md)
- [Histórico de alterações](../CHANGELOG.md)
- [Escopo e histórico de validação](VALIDATION.md)
- [Relatar problemas e sugerir recursos](https://github.com/efcunha/dsh-suite/issues)

## Atualização do plugin

Requer DSH 0.2.2-rc.3 ou mais recente. Os controles de atualização ficam no fim do conteúdo do painel visual de configuração e no rodapé da página nativa de detalhes do plugin. Verificações, histórico de versões e preferências são expandidos no próprio local, sem criar uma página de atualização ou um menu de configurações separado. A verificação automática vem ativada por padrão; **a instalação automática vem desativada por padrão** e só instala uma versão estável compatível após autorização explícita, quando o sistema está ocioso e sem alterações não salvas (por padrão, cobre atualizações compatíveis de versão menor e de correção, podendo ser restrita a apenas correções). As opções são salvas por plugin, com controles para desativar, adiar ou ignorar avisos; nada força a reinicialização do DSH, a atualização do próprio DSH ou a substituição de instalações locais a partir do código-fonte. Os componentes do Suite são explicados e operados como pacote completo no rodapé da mesma página.

Usuários de versões antigas precisam fazer uma atualização manual no gerenciador oficial de plugins antes de obter este controle. Publicar no npm não substitui a versão já instalada pelo usuário.

## License

[MIT](../LICENSE)
