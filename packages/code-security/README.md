**Português (BR)** · [English](README.en.md)

# Code Security

> **Enxergue os problemas de segurança nas alterações, localize a fatia de evidência e feche o ciclo revalidando a correção.**

DeepSeek Harness (`>=0.2.2-rc.3`) estação de trabalho de segurança de código: por padrão o **OP-SEC, radar de precisão** (corpo de cerâmica morna + visor OLED de situação + matriz de 24 LEDs + câmara de microscopia do código, com 1 tecla para voltar à lista clássica), com 13 temas × 8 fontes de duas camadas embutidos.

[![npm](https://img.shields.io/npm/v/dsh-code-security)](https://www.npmjs.com/package/dsh-code-security) [![downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-code-security-downloads.svg)](https://www.npmjs.com/package/dsh-code-security) [![total downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-code-security-total-downloads.svg)](https://www.npmjs.com/package/dsh-code-security)

**[Principais recursos](#principais-recursos) · [Instalação no DSH](#instalação-no-dsh) · [Como usar](#como-usar) · [Referência completa](https://github.com/efcunha/dsh-suite/blob/main/packages/code-security/docs/REFERENCE.pt.md)**

<picture>
  <source media="(prefers-color-scheme: dark) and (max-width: 640px)" srcset="https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/code-security/docs/assets/intro/workflow-ptbr-mobile-dark.svg">
  <source media="(max-width: 640px)" srcset="https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/code-security/docs/assets/intro/workflow-ptbr-mobile-light.svg">
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/code-security/docs/assets/intro/workflow-ptbr-dark.svg">
  <img src="https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/code-security/docs/assets/intro/workflow-ptbr-light.svg" alt="Enxergue os problemas de segurança nas alterações e confira o resultado da correção. · Fluxo ilustrado" width="100%">
</picture>

## Principais recursos

| Módulo | Principais características |
| :--- | :--- |
| **OP-SEC, radar de precisão** | O visor OLED à esquerda mostra a nota de segurança e a telemetria; a matriz de 24 LEDs clicáveis à direita acende por severidade; a câmara de microscopia abaixo exibe o código com problema e a sugestão de correção CWE; 1 tecla para voltar à lista clássica |
| **Varredura estática local e revisão de alterações** | Mais de 40 regras de segurança prontas para usar, com varredura de arquivo único, repositório inteiro ou alterações incrementais do Git, e integração opcional com Betterleaks / Semgrep CE |
| **Auditoria de dependências e arquivo de relatórios** | Verificação offline do manifesto de dependências ou consulta de vulnerabilidades no OSV, com exportação em Markdown ou SARIF |
| **Ciclo de revalidação da correção e aparência** | A câmara de microscopia copia o prompt de correção em um clique para o assistente aplicar, e um segundo clique em "revalidar correção" confirma que o problema fechou sem regressão; `? guia` embutido, 13 temas × 8 fontes |

<details>
<summary>Ver a marca CloudPilot do dsh-code-security</summary>

![marca CloudPilot do dsh-code-security](https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/code-security/docs/assets/intro/brand-cloudpilot.webp)

Ilustração de marca do dsh-code-security, com o elemento visual CloudPilot.

</details>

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

## Como usar

1. **Inicie a varredura**: abra **Segurança de código** na barra lateral e escolha o workspace; clique na tecla coral **"▶ Verificar código"** ou em **"Verificar alterações"** (as regras embutidas funcionam sem nenhuma dependência externa).
2. **Localize no radar e inspecione**: veja a nota de situação no visor OLED, clique na **matriz de 24 LEDs** ou filtre por severidade nas teclas mecânicas, e confira na câmara de microscopia o `arquivo:linha`, a fatia de código e a sugestão de CWE.
3. **Entregue a correção ao assistente em 1 clique**: clique em "copiar prompt de correção", cole no chat do projeto e deixe o assistente aplicar a correção com o contexto do projeto.
4. **Revalide e archive**: depois da correção, clique em **"Revalidar correção"** no mesmo escopo, confirme que o problema fechou e que não apareceu risco novo, e exporte o relatório SARIF ou Markdown se precisar.

### Exemplos de conversa

- **Revisar as alterações atuais**: `Revise os problemas de segurança nas alterações Git atuais, listando a condição de disparo, o local do arquivo e a evidência anonimizada`
- **Varrer o repositório inteiro**: `Verifique os problemas de segurança de código deste projeto, ordenando por risco alto e dando sugestões de correção`
- **Corrigir e revalidar**: `Corrija os problemas de alto risco da última checagem de segurança e depois revalide no mesmo escopo para confirmar que zerou`

## Varredura de código remoto

Quando o código de produção só existe **dentro de contêineres** em um servidor remoto, a varredura pode ser feita por SSH, sem trazer o código para a máquina local. Configure no `cordis.patch.yml` do perfil:

```yaml
- id: code-security
  name: 'dsh-code-security'
  config:
    maxFiles: 5000
    failOn: medium
    remoteHost: admin@86.48.21.112
    remoteKeyPath: 'C:\Users\ECUNHA\.ssh\id_ed25519_contabo'
    remoteContainer: cip-api
    remotePath: /app/src
```

Depois é só pedir a varredura com o escopo remoto:

```json
{ "remote": { "container": "cip-api", "path": "/app/src" } }
```

- O plugin coleta os arquivos de dentro do contêiner por `podman exec` e aplica **as mesmas regras** da varredura local; o resultado sai com o prefixo `contêiner:caminho/`.
- O prefixo `remoteCommand` precisa apontar para o comando real do daemon. Em stacks rootless de Podman, o runtime fica dentro do `stackctl` e o usuário padrão não enxerga contêiner nenhum: chame `sudo -n stackctl shell -- podman …`.
- `secure_health` verifica a conexão e mostra se o caminho dentro do contêiner está legível.

## O que saber antes de começar

- Betterleaks, Semgrep CE e OSV são melhorias opcionais; a varredura estática, sozinha, não prova que o código está livre de vulnerabilidades.
- A varredura local e a remota nunca escrevem no código: elas apenas leem, registram o estado e produzem relatórios.
- Configuração completa, ferramentas e diagnóstico de erros em [Referência completa](https://github.com/efcunha/dsh-suite/blob/main/packages/code-security/docs/REFERENCE.pt.md).

## Atualização do plugin

Confira atualizações na estação de trabalho ou na parte de baixo da página nativa do plugin. A verificação é automática por padrão, **a instalação automática não é**; componentes gerenciados pela Suite acompanham a atualização do pacote inteiro.

## Documentação e feedback

- [Uso, configuração e limites completos](https://github.com/efcunha/dsh-suite/blob/main/packages/code-security/docs/REFERENCE.pt.md) · [Registro de mudanças](https://github.com/efcunha/dsh-suite/blob/main/packages/code-security/CHANGELOG.md) · [Histórico de validação](https://github.com/efcunha/dsh-suite/blob/main/packages/code-security/docs/VALIDATION.md)
- Contribua com Star, [Issues](https://github.com/efcunha/dsh-suite/issues) e [PRs](https://github.com/efcunha/dsh-suite/pulls) (no feedback, informe a versão e os passos de reprodução e remova credenciais).

## License

[MIT](https://github.com/efcunha/dsh-suite/blob/main/packages/code-security/LICENSE)

<a id="dependencias-e-configuracao"></a>
