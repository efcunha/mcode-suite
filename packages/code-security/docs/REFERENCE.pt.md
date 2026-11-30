> Referência completa de uso. A página inicial foca em resultados, instalação e fluxos de trabalho; parâmetros detalhados, limites, regras de atualização e links históricos de validação permanecem aqui.

# dsh-code-security

![Capa do plugin dsh-code-security (marca CloudPilot)](https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/code-security/assets/cover-cloudpilot.png)

Inspecione código e alterações do Git a partir do DSH, revise as evidências dos achados e verifique as correções. As regras locais embutidas podem ser complementadas por Semgrep, Betterleaks e OSV, com achados, skips e verificações incompletas reportados separadamente.

[![npm](https://img.shields.io/npm/v/dsh-code-security)](https://www.npmjs.com/package/dsh-code-security) [![downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-code-security-downloads.svg)](https://www.npmjs.com/package/dsh-code-security) [![total downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-code-security-total-downloads.svg)](https://www.npmjs.com/package/dsh-code-security)

[Estatísticas de download](https://github.com/STARDUSTLC666/dsh-suite/blob/npm-downloads/README.md)

Feedback e contribuições são bem-vindos: reporte [issues](https://github.com/efcunha/dsh-suite/issues) ou envie [pull requests](https://github.com/efcunha/dsh-suite/pulls).

Abra o workbench pela barra lateral nativa do DSH. Consulte o [guia do workbench](WORKBENCH.md) para a configuração e os limites de operação.

## O que ele faz

- Varrer arquivos, diretórios ou diffs do Git com localizações e evidências de código.
- Inspecionar novos achados, cobertura e evidência redigida nas Configurações do DSH e depois reverificar as correções.
- Usar opcionalmente o Betterleaks para segredos, o Semgrep CE para fluxo de dados e o OSV para avisos de dependências.
- Exportar Markdown/SARIF, manter linhas de base e aderir a verificações silenciosas de alterações por projeto.

## Instalação no DSH

O plugin é distribuído como pacote npm e pode ser instalado no perfil **desktop** (aplicativo local) ou no
perfil **web** (DSH web) do DSH.

**Perfil desktop:**

```bash
dsh plugin --profile desktop add dsh-code-security
```

**Perfil web:**

```bash
dsh plugin --profile web add dsh-code-security
```

Pelo painel, o caminho equivalente é **Plugins → Adicionar plugin**, informando o nome do pacote. Depois de
instalar, **reinicie o DSH**: a composição do perfil é montada no boot.

Requisito do host: DSH `>=0.2.2-rc.3`.

### Versão do npm × versão deste repositório

O comando acima instala a **última versão publicada no npm**, que pode ser **anterior** ao código deste
repositório — confira `npm view dsh-code-security version` e compare com a `version` do `package.json` deste pacote.
Para rodar exatamente o código daqui, instale a pasta local por `link:`, que cria um link simbólico para a
pasta e carrega o código de lá, sem recompilar e sem publicar:

```bash
dsh plugin --profile desktop add link:/caminho/absoluto/dsh-suite/packages/code-security
dsh plugin --profile web    add link:/caminho/absoluto/dsh-suite/packages/code-security
```

O guia completo da suíte (matriz de pacotes, instalação local, remoção, atualização e verificação) está em
[`docs/INSTALL.md`](https://github.com/efcunha/dsh-suite/blob/main/docs/INSTALL.md).

## Começando a usar

1. Na sessão do repositório-alvo, escolha o projeto inteiro ou as alterações Git atuais.
2. Por exemplo: "Revise estas alterações em busca de problemas de segurança; reporte gatilhos concretos e evidências de código."
3. Abra Segurança de código na barra lateral e inspecione as localizações dos arquivos, as regras e as evidências; prepare separadamente os scanners opcionais.
4. Reverifique o mesmo escopo depois de corrigi-lo, mantendo os motivos de falso positivo e as decisões humanas ainda em aberto.

## Requisitos e configuração

As regras embutidas rodam localmente por padrão. Os programas opcionais são instalados pelo usuário; as verificações básicas funcionam sem eles. As auditorias de dependências online exigem uma escolha explícita de modo, e as verificações automáticas ficam desativadas por padrão. Credenciais detectadas por completo são redigidas antes do retorno, da persistência e da exportação.

A configuração detalhada, os argumentos das ferramentas e a solução de problemas estão no [guia de uso](USAGE.en.md). Para desenvolvimento independente, siga o requisito de Node em [package.json](../package.json).

## Documentação

- [Uso e solução de problemas](USAGE.en.md)
- [Registro de alterações](../CHANGELOG.md)
- [Escopo e histórico de validação](VALIDATION.md)
- [Reporte um problema ou sugira um recurso](https://github.com/efcunha/dsh-suite/issues)

## Atualizações do plugin

Requer DSH 0.2.2-rc.3 ou mais recente. Os controles de atualização ficam na parte inferior do workbench existente, ou nos detalhes nativos do plugin para plugins sem workbench. Verificações, notas de versão e preferências expandem no lugar, sem uma página de atualização separada nem menu de configurações. As verificações automáticas são ativadas por padrão; **a instalação automática fica desativada por padrão**. Somente a adesão explícita permite atualizações compatíveis (versões minor e patch compatíveis por padrão, ou apenas patch se configurado) enquanto a ferramenta estiver ociosa e sem alterações não salvas. As preferências são independentes, com controles por plugin para desativar, adiar e ignorar. Nenhuma reinicialização ou upgrade do DSH é forçado, e instalações a partir de fonte local permanecem inalteradas. Os componentes do Suite explicam e operam sobre o Suite inteiro no mesmo rodapé.

Versões mais antigas precisam de uma atualização manual no gerenciamento nativo de plugins para obter esses controles. Publicar no npm não substitui uma instalação existente do usuário.

## Licença

[MIT](../LICENSE)
