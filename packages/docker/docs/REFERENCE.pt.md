> Referência completa de uso. A página inicial foca em resultados, instalação e fluxos de trabalho; parâmetros detalhados, limites, regras de atualização e links históricos de validação permanecem aqui.

# dsh-docker

![Capa do plugin dsh-docker (marca CloudPilot)](https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/docker/assets/cover-cloudpilot.png)

Inspecione e gerencie contêineres e imagens Docker locais a partir do DSH, leia logs e execute operações sob os controles configurados. As verificações de saúde distinguem a conectividade do motor da disponibilidade da aprovação.

[![npm](https://img.shields.io/npm/v/@stardustlc/dsh-docker)](https://www.npmjs.com/package/@stardustlc/dsh-docker) [![downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-docker-downloads.svg)](https://www.npmjs.com/package/@stardustlc/dsh-docker) [![total downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-docker-total-downloads.svg)](https://www.npmjs.com/package/@stardustlc/dsh-docker)

[Estatísticas de download](https://github.com/STARDUSTLC666/dsh-suite/blob/npm-downloads/README.md)

Feedback e contribuições são bem-vindos: reporte [issues](https://github.com/efcunha/dsh-suite/issues) ou envie [pull requests](https://github.com/efcunha/dsh-suite/pulls).

## O que ele faz

- Inspecionar contêineres, imagens, logs e status de recursos.
- Executar comandos em contêineres e operações comuns de gerenciamento.
- Manter a execução e as operações destrutivas sob aprovação do host.

## Instalação no DSH

O plugin é distribuído como pacote npm e pode ser instalado no perfil **desktop** (aplicativo local) ou no
perfil **web** (DSH web) do DSH.

**Perfil desktop:**

```bash
dsh plugin --profile desktop add @stardustlc/dsh-docker
```

**Perfil web:**

```bash
dsh plugin --profile web add @stardustlc/dsh-docker
```

Pelo painel, o caminho equivalente é **Plugins → Adicionar plugin**, informando o nome do pacote. Depois de
instalar, **reinicie o DSH**: a composição do perfil é montada no boot.

Requisito do host: DSH `>=0.2.2-rc.3`.

### Versão do npm × versão deste repositório

O comando acima instala a **última versão publicada no npm**, que pode ser **anterior** ao código deste
repositório — confira `npm view @stardustlc/dsh-docker version` e compare com a `version` do `package.json` deste pacote.
Para rodar exatamente o código daqui, instale a pasta local por `link:`, que cria um link simbólico para a
pasta e carrega o código de lá, sem recompilar e sem publicar:

```bash
dsh plugin --profile desktop add link:/caminho/absoluto/dsh-suite/packages/docker
dsh plugin --profile web    add link:/caminho/absoluto/dsh-suite/packages/docker
```

O guia completo da suíte (matriz de pacotes, instalação local, remoção, atualização e verificação) está em
[`docs/INSTALL.md`](https://github.com/efcunha/dsh-suite/blob/main/docs/INSTALL.md).

## Começando a usar

1. Inicie o Docker Engine e confirme que o seu usuário consegue acessá-lo por comandos do Docker.
2. Liste contêineres e imagens no DSH; escolha um alvo e inspecione o estado e os logs dele.
3. Antes de parar, reiniciar ou remover um contêiner, verifique o alvo e as consequências e então confirme o prompt de aprovação (`start` roda sem aprovação adicional).
4. Verifique o resultado de novo. Investigue erros reais de permissão ou conexão em vez de tratar uma ação não executada como sucesso.

## Requisitos e configuração

Requer uma CLI do Docker acessível e o daemon do Docker.

A configuração detalhada, os argumentos das ferramentas e a solução de problemas estão no [guia de uso](USAGE.en.md). Para desenvolvimento independente, siga o requisito de Node em [package.json](../package.json).

## Documentação

- [Uso e solução de problemas](USAGE.en.md)
- [Registro de alterações](../CHANGELOG.md)
- [Escopo e histórico de validação](VALIDATION.md)
- [Reporte um problema ou sugira um recurso](https://github.com/efcunha/dsh-suite/issues)

## Atualizações do plugin

Requer DSH 0.2.2-rc.3 ou mais recente. Os controles de atualização ficam na parte inferior do workbench existente, ou nos detalhes nativos do plugin para plugins sem workbench. Verificações, notas de versão e preferências expandem no lugar, sem uma página de atualização separada nem menu de configurações. As verificações automáticas são ativadas por padrão; **a instalação automática fica desativada por padrão**. Somente a adesão explícita permite atualizações compatíveis (versões minor e patch compatíveis por padrão, ou apenas patch) enquanto a ferramenta estiver ociosa e sem alterações não salvas. As preferências são independentes, com controles por plugin para desativar, adiar e ignorar. Nenhuma reinicialização ou upgrade do DSH é forçado, e instalações a partir de fonte local permanecem inalteradas. Os componentes do Suite explicam e operam sobre o Suite inteiro no mesmo rodapé.

Versões mais antigas precisam de uma atualização manual no gerenciamento nativo de plugins para obter esses controles. Publicar no npm não substitui uma instalação existente do usuário.

## Licença

[MIT](../LICENSE)
