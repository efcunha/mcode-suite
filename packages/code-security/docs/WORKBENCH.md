# Estação de trabalho do dsh-code-security / Workbench

Estação de trabalho principal de segurança de código, por padrão o «Instrumento de Radar de Precisão (OP-SEC Hardware Instrument Cockpit)»: corpo de cerâmica morna + visor OLED de situação + matriz de radar LED de 24 pontos clicáveis + linha de teclas mecânicas + câmara de microscopia do código (com 1 tecla para voltar ao «Lista» clássico de duas colunas), 13 estilos + 8 fontes, guia passo a passo `? Guia`, barra superior adaptativa em tela estreita, proteção das configurações não salvas e abertura de arquivos pela sessão nativa.

Security workbench featuring a default Braun/TE-inspired Hardware Instrument Cockpit (ceramic bezel, recessed dark-olive OLED posture display, interactive 24-dot LED scan matrix, mechanical filter/transport keycaps, and Code Microscope inspection bay, plus 1-click classic List split view), 13 themes + 8 fonts, interactive `? Tour`, narrow-panel header adaptation, unsaved-settings protection, and native session file opening.

## Instalar no DSH / Installing on DSH

Este plugin é distribuído como pacote npm e pode ser instalado no perfil **desktop** (aplicativo local) ou no perfil **web** (DSH web) do DSH.

**Perfil desktop:**

```bash
dsh plugin --profile desktop add dsh-code-security
```

**Perfil web:**

```bash
dsh plugin --profile web add dsh-code-security
```

Pelo painel, o caminho equivalente é **Plugins → Add plugin** e informar o nome do pacote. Depois de instalar, é preciso **reiniciar o DSH**: a composição do perfil é remontada no boot.

Requisito do host: DSH `>=0.2.2-rc.3`.

### Versão do npm × versão deste repositório / npm version vs this repository

O comando acima instala a **última versão publicada no npm**, que pode ser **anterior** ao código deste repositório — confira `npm view dsh-code-security version`
e compare com a `version` do `package.json` deste pacote. Para rodar exatamente o código daqui, instale a pasta local por `link:`:
ele cria um link simbólico, e o plugin carrega o código direto daquele diretório — sem recompilar e sem publicar:

```bash
dsh plugin --profile desktop add link:/absolute/path/dsh-suite/packages/code-security
dsh plugin --profile web    add link:/absolute/path/dsh-suite/packages/code-security
```

O guia completo da suíte (matriz de pacotes, instalação local, remoção, atualização e verificação) está em
[`docs/INSTALL.md`](https://github.com/efcunha/dsh-suite/blob/main/docs/INSTALL.md).

This plugin ships as an npm package and can be installed in the DSH **desktop** profile (local app) or the
**web** profile (DSH web).

**Desktop profile:**

```bash
dsh plugin --profile desktop add dsh-code-security
```

**Web profile:**

```bash
dsh plugin --profile web add dsh-code-security
```

From the UI, the equivalent is **Plugins → Add plugin** with the package name. **Restart the DSH** after
installing: the profile composition is rebuilt on boot.

Host requirement: DSH `>=0.2.2-rc.3`.

The command above installs the **latest version published on npm**, which may be **older** than the code in
this repository — check `npm view dsh-code-security version` and compare it with the `version` in this package's
`package.json`. To run exactly the code here, install the local folder with `link:`, which creates a
symbolic link to the folder and loads the code from there, with no rebuild and nothing published:

```bash
dsh plugin --profile desktop add link:/absolute/path/dsh-suite/packages/code-security
dsh plugin --profile web    add link:/absolute/path/dsh-suite/packages/code-security
```

The suite's complete guide (package matrix, local install, removal, update and verification) is in
[`docs/INSTALL.md`](https://github.com/efcunha/dsh-suite/blob/main/docs/INSTALL.md).

## Uso / Use

Atualize o plugin e reinicie o DSH para abrir a estação de trabalho na barra lateral nativa (ou em “Mais”, quando não estiver fixado). A entrada de “Configurações” continua disponível. A ordenação e a fixação da barra lateral são geridas pelo DSH.

Update the plugin, restart DSH and open its native sidebar panel (or More if it is not pinned). The existing Settings entry remains available. DSH owns sidebar order and pinning.

A interface acompanha o idioma e o tema do host, preservando o conteúdo do usuário no idioma original. Em janelas estreitas a lista aparece primeiro, com uma ação de voltar depois de abrir um detalhe; os editores distribuem as colunas ou os itens conforme a largura disponível. As ações destrutivas exigem confirmação explícita e nada do que não foi salvo se perde silenciosamente ao trocar de tela.

The UI follows host language and theme without translating user content. Narrow master/detail views have a Back action; editors adapt their columns to available space. Destructive actions require confirmation and edits are protected.

## Código-fonte / Source

Edite `templates/client.js`, `templates/panels/*.js` e `templates/workbench-ui.js` e execute `pnpm run build`. O `lib/client.js` é um artefato determinístico e deve ser versionado junto com o código-fonte. A fonte canônica dos componentes compartilhados fica em `dsh-suite/ui/workbench-ui.js`, e o script de sincronização da Suite distribui explicitamente as cópias; um repositório isolado pode ser compilado e instalado sozinho.

Edit the template sources and run pnpm run build. Commit generated lib/client.js with source changes. The vendored UI has no Suite runtime dependency.

## Escopo de aceitação / Validation boundary

A versão atual exige o host DSH `>=0.2.2-rc.3`. Linha de base histórica de regressão (2026-10-25): Windows, DSH 0.2.1-rc.3 Web oficial, com cliques e digitação reais em Chrome/Playwright em segundo plano; cobertura de português e inglês, tema claro e escuro, 1536px e 390px, leitura de estado e console. O plugin de navegador não estava disponível, por isso foi usado o Playwright local.

O e-mail usa um serviço HTTP AgentMail controlado e o calendário usa a transferência via protocolo CalDAV controlado; os handlers dos plugins, o armazenamento, a validação e o host nativo realmente executaram. Nenhuma caixa de correio real, conta de calendário real ou modelo pago foi usada. O RSS acessa as fontes públicas oficiais do Node.js. O PPT realmente gera e renderiza PPTX e baixa ZIP; os dois plugins de vídeo realmente executaram os motores oficiais e reproduziram MP4.

Estes são os resultados de aceitação da interface web compartilhada e não significam aceitação dos menus exclusivos do Electron, das permissões do sistema, de contas reais, de todas as fontes externas ou de todos os modelos/motores opcionais. Docker, Slack e DingTalk continuam suspensos conforme combinado com o usuário.
