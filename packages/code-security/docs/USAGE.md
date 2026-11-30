# Guia de segurança de código

[Visão geral](../README.en.md) · [Registro de alterações](../CHANGELOG.md) · [Validação](VALIDATION.md)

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

## Git não suportado

Se o Git não conseguir isolar atributos com segurança, a varredura de diff informa resultado incompleto em vez de recorrer a comandos que poderiam executar filtros do repositório. Atualize o Git ou use a varredura de arquivo completo; incompleto não é aprovação de segurança.

Atributos de worktree, globais e de sistema são excluídos da conversão do diff. As regras efetivas em `info/attributes`, incluindo o diretório Git comum de worktrees vinculados, interrompem a revisão do diff porque têm precedência sobre esse isolamento. Nenhum filtro é executado e o estado anterior da varredura é preservado. Use a varredura de arquivo completo ou remova as regras depois de entender a finalidade delas; o plugin nunca edita a configuração do Git. Arquivos vazios ou que contenham apenas comentários continuam sendo suportados.

## Comece por uma alteração

Pergunte no chat de um projeto: "Verifique as alterações atuais em busca de problemas de segurança, mostre as evidências e reavalie as correções." Ou abra **Configurações → Segurança de código**, selecione o projeto e escolha **Verificar código** ou **Verificar alterações**.

Os projetos vêm das sessões do host ou de ferramentas de segurança concluídas; o navegador não pode enviar raízes arbitrárias do sistema de arquivos. Se um projeto não aparecer, execute uma verificação no chat dele e atualize a lista. Os trabalhos continuam rodando quando o painel é fechado. O cancelamento espera o scanner e preserva o relatório anterior.

**Achados** tem como padrão a visão **Painel de Instrumentos Hardware (`Cockpit`)**, com um alternador de **1 clique `Cockpit / List`** para voltar a qualquer momento à lista dupla clássica:

- **Tela OLED de Telemetria e Matriz de Varredura LED de 24 Pontos**: o compartimento OLED à esquerda exibe o medidor de Postura de Segurança, as contagens total/novas, o escopo ativo e a telemetria da regra selecionada; a matriz LED de 24 pontos à direita acende cada acerto por severidade (carmesim/vermelhão para crítico/alto, âmbar para médio, azul-céu para baixo, verde-esmeralda suave para posições saudáveis) — clique em qualquer LED aceso para inspecioná-lo imediatamente abaixo.
- **Fileira de Teclas Mecânicas**: teclas de filtro com pressão física em 3D (`All / Crit / High / Med / Low / New`), a **▶ Verificar código** em vermelhão de assinatura, **Reverificar correções** e os controles de navegação `◀ Prev / Next ▶`.
- **Baia de Inspeção com Microscópio de Código**: exibe o selo `file:line`, uma fatia de código redigida com realce de falha, a explicação do gatilho, a orientação de correção do CWE e as teclas de ação destacadas para Copiar localização, Abrir arquivo (quando o chat do projeto está ativo), Copiar prompt de correção e downloads SARIF / Markdown.

Use **? Visita guiada** no cabeçalho para um passo a passo guiado e alterne entre 13 estilos sincronizados (que se adaptam automaticamente ao ardósia escuro anodizado no modo escuro) e 8 pares de fontes (fonte correspondente ao estilo por padrão).

O cabeçalho do relatório mostra o horário, o escopo e o modo da varredura salva. Atualizar o plugin não reexecuta relatórios antigos. "Novo" significa que o achado não está na linha de base aceita, e não que uma vulnerabilidade acabou de surgir.

Senhas de teste sintéticas, chaves de API simuladas e chaves TLS de fixture em localhost podem corresponder a regras de credencial. Revise cada uso antes de aceitar a evidência; não silencie todo diretório de teste nem aceite tudo sem verificar. Evidências alteradas são revisadas de novo. A versão 0.7.11 vincula as impressões digitais de chave privada ao material completo, então aceitações antigas baseadas apenas no cabeçalho precisam de uma nova revisão. Resumos públicos estruturados, identificadores de finalidade versionados e rotas reduzem avisos de entropia apenas em contextos não credenciais correspondentes.

## Motores opcionais

| Motor | Cobertura | Padrão |
| :-- | :-- | :-- |
| Regras embutidas | Mais de 40 padrões de injeção, desserialização, criptografia, segredos, configuração e caminho/rede | Habilitado; local |
| Betterleaks 1.9.0 | Padrões de segredos específicos de plataforma e genéricos | Opcional; validação de credenciais ao vivo desabilitada |
| Semgrep CE 1.181.0 | Regras originais de taint de comando, HTML e SQL em JS/TS; taint de comando em Python | Opcional; local; verificações de métricas/versão desabilitadas |
| OSV-Scanner 2.7.0 | Versões de dependências resolvidas e avisos conhecidos | Escolhido separadamente nas verificações de dependências |

Instale os programas opcionais por conta própria e depois defina o caminho dos executáveis ou adicione-os ao PATH. Salve as configurações e clique em **Verificar ferramentas**. As configurações de motor se aplicam ao profile DSH atual; as verificações automáticas são habilitadas por projeto. O plugin nunca instala scanners automaticamente.

Um motor selecionado que esteja ausente, falhe, atinja o tempo limite ou retorne saída incompleta não pode produzir uma aprovação. A ausência de arquivos elegíveis é explicitamente mostrada como não executada. Achados na mesma posição com o mesmo CWE são mesclados, mantendo os motores de origem.

Os achados HTML das regras embutidas são padrões de sink de baixa confiança. Somente um import de dompurify verificado lexicalmente e uma chamada de sanitização padrão os suprimem. Parâmetros sombreados, métodos alterados, configuração customizada ou falha de parsing não são silenciosamente tratados como seguros. O Semgrep CE fornece evidência de fluxo de dados em arquivo único, não análise entre arquivos nem prova de explorabilidade.

## Modos de dependências

- **Inventário (offline)** faz o parsing das declarações de npm, PEP 621, Poetry, grupos de dependências do Python, Cargo, Go e outras. Erros de parsing e declarações dinâmicas são explícitos. As flags de risco de versão não constituem uma auditoria de CVE.
- **Banco de dados local** usa o modo totalmente offline do OSV. Bancos de dados ausentes e lockfiles malformados são verificações incompletas.
- **Online** permite explicitamente consultar o OSV com nomes de pacotes, versões resolvidas e metadados de dependências. O código-fonte não é enviado. Nenhum gerenciador de pacotes, script de instalação ou build do projeto é executado.

Use package-lock.json, pnpm-lock.yaml, uv.lock ou outro lockfile resolvido suportado. Um intervalo de versão declarado não substitui uma versão instalada. Pacotes de fonte local não são contados como verificados contra avisos públicos. Os IDs de aviso e as versões corrigidas upstream são retornados; a compatibilidade ainda precisa ser testada.

A implementação atual do OSV 2.7.0 usa `cache/osv-scalibr/npm/all.zip` (PyPI para Python). Digite **cache** no painel. Baixe o arquivo do ecossistema no bucket de exportação oficial do OSV ou use antes o comando de download de banco de dados do próprio OSV. A implementação/teste do 2.7.0 no Windows difere da sua documentação mais antiga, que ainda cita osv-scanner. Caminhos customizados de cache são repassados usando os nomes antigo e novo de variável de ambiente; 2.7.0 é a versão testada aqui.

O health mostra os tempos de modificação dos arquivos de cache, não garantias de atualização dos avisos. Consulte o [guia offline](https://google.github.io/osv-scanner/usage/offline-mode/) e a [implementação atual do cache](https://github.com/google/osv-scalibr/blob/5be78a00e3c2/enricher/vulnmatch/osvlocal/matcher.go).

## Verificações automáticas silenciosas

Desabilitadas por padrão. Habilite **Verificar alterações após cada turno** nas configurações avançadas do projeto:

1. Depois de um turno da sessão principal, aplique um atraso de cerca de 1,8 segundo; cancele quando um novo turno começar.
2. Execute apenas as regras embutidas locais sobre as alterações do Git e os arquivos não rastreados.
3. Forneça padrões novos e ainda não aceitos de alto risco como evidência não confiável para um lembrete em uma conversa posterior. Nenhum popup, nenhum novo turno de modelo, nenhuma edição automática e nenhuma aceitação de linha de base.
4. Salve os resultados automáticos separadamente, preservando as varreduras avançadas manuais e as reverificações. Projetos sem Git e falhas são mostrados como incompletos.

Isto não é monitoramento agendado e não roda depois que o DSH é encerrado.

## Ferramentas

| Ferramenta | Principais argumentos e finalidade | Escritas |
| :-- | :-- | :-- |
| secure_scan | target opcional e array de engines | Estado |
| secure_diff | base (HEAD), staged, target, includeUntracked (false), engines | Estado |
| secure_fix_verify | Reutiliza o escopo/engines anterior; estreitar é rejeitado | Estado apenas após uma reverificação completa |
| secure_report | Achados mais recentes, divisão da linha de base e cobertura | Nenhuma |
| secure_export | format: sarif/markdown; path opcional | Aprovação ao gravar um path |
| secure_baseline | Motivo obrigatório; aceita todos os achados atuais | Aprovação |
| secure_deps | target; audit: none/offline/online | Snapshot temporário |
| secure_policy_show | Mostra a política do projeto | Nenhuma |
| secure_policy_set | JSON de política completo | Aprovação |
| secure_health | Versões dos motores, configurações e metadados do cache | Nenhuma |

Exemplo de argumentos para secure_scan:

```json
{"target":"src","engines":["builtin","betterleaks","semgrep"]}
```

As reverificações mantêm o target anterior, a base do Git, o modo de stage e a seleção de motores. Uma verificação incompleta não encerra nenhum achado anterior. Uma regra que deixa de corresponder é algo diferente de os testes da aplicação passarem.

Os registros de diff legados não têm os metadados completos de escopo. Rode o secure_diff uma vez após a atualização, antes de reverificar um registro desses.

## Configuração do plugin (`cordis.patch.yml`)

Sobrescreva qualquer uma das 8 chaves de configuração de nível de plugin na linha `code-security` do `cordis.patch.yml` do seu profile (todas as chaves são opcionais):

```yaml
- id: code-security
  name: 'dsh-code-security'
  config:
    engines: ['builtin']          # motores ativos: builtin / betterleaks / semgrep
    # enginePaths:                # caminhos opcionais dos executáveis dos scanners externos
    #   betterleaks: '/path/to/betterleaks'
    #   semgrep: '/path/to/semgrep'
    #   osv: '/path/to/osv-scanner'
    engineTimeoutMs: 60000        # timeout dos motores externos em ms (1000–180000, padrão 60000)
    # osvDatabaseDir: ''          # diretório opcional do cache local de vulnerabilidades offline do OSV
    maxFiles: 5000                # limite de arquivos da varredura completa (10–100000, padrão 5000)
    maxFileBytes: 2097152         # limite de tamanho por arquivo em bytes (65536–20971520, padrão 2 MiB)
    failOn: medium                # limiar do gate de severidade: critical / high / medium / low (padrão medium)
    stateDir: .code-security      # diretório de estado (caminhos relativos resolvem por workspace da sessão)
```

## Escopo e estado

Padrões: 5.000 arquivos, 2 MiB por arquivo, no máximo 64 MiB por snapshot avançado. Diretórios de build, node_modules, .git e .code-security são excluídos; links simbólicos/junctions não são seguidos. Arquivos ilegíveis/grandes demais e limites de parsing/saída são explicitamente incompletos. As varreduras atuais cobrem um workspace ou diff do Git, não cada commit histórico.

A política deve ser um arquivo comum dentro do workspace e não maior que 256 KiB. Ela permite até 256 padrões de exclusão e 512 regras de ignore; cada glob é limitado a 1.024 caracteres e 32 KiB no total. Uma varredura de diff faz o parsing de no máximo 100.000 linhas, 2.000 arquivos e 50.000 linhas adicionadas; os inventários de arquivos não rastreados são limitados a 10.000 caminhos. Exceder um limite reprova a verificação e preserva o resultado anterior.

O stateDir relativo tem como padrão o .code-security do projeto da sessão. Locks e substituição atômica protegem as escritas concorrentes de histórico/linha de base. Registros corrompidos são preservados e reportados. Achados, histórico e linhas de base legados são migrados para evidência redigida, mantendo as impressões digitais computadas a partir da evidência original. Credenciais detectadas por completo não são retornadas ao modelo nem aos relatórios.

Arquivo de política: `.code-security.json`.

```json
{"version":1,"exclude":["vendor/**","generated/**"],"ignore":[{"ruleId":"SEC-206","file":"test/**","reason":"Not security-sensitive"}],"failOn":"high"}
```

O Git roda com diff/textconv externos desabilitados, e a configuração executável do próprio repositório revisado também é neutralizada: toda chamada do git passa `-c core.fsmonitor=false`, e as execuções de diff usam `--attr-source=<empty tree>` para que o `.gitattributes` do worktree deixe de valer (um `filter.<driver>.clean` nem é executado nem consegue reescrever o diff). `--attr-source` exige Git 2.40+; em versões mais antigas ou incompatíveis, a varredura de diff falha fechada e informa resultado incompleto, em vez de recorrer a um diff não endurecido (atualize o Git ou use a varredura de arquivo completo). Os caminhos são relativos ao workspace da sessão. As varreduras com staged leem o índice e apenas os achados em linhas adicionadas são reportados. Argumentos inválidos, refs do Git e hunks incompletos preservam o estado anterior.

## Solução de problemas

Execute `secure_health`, ou clique em Verificar ferramentas em Ferramentas e configurações no workbench. Ele não faz requisições de rede e reporta o status e a versão de cada motor, os limites de tamanho embutidos e o gate de severidade, o diretório de estado, o diretório de trabalho atual e quais motores estão de fato selecionados.

- **Um motor mostra Não instalado**: as regras embutidas continuam funcionando. Se você instalou a ferramenta opcional, defina o caminho do executável ou adicione-a ao PATH, clique em Verificar ferramentas de novo e confirme que ele mostra Concluído.
- **Uma verificação está incompleta ou parcial**: isso não é uma aprovação e não encerra nenhum achado anterior. Estreite o escopo e rode a mesma verificação de novo.
- **A reverificação não marcou nada como corrigido**: somente uma reverificação completa encerra achados; uma regra que deixou de corresponder é diferente de os testes do projeto revisado passarem.
- **Nenhum projeto listado**: peça uma verificação dentro do chat desse projeto primeiro (por exemplo "verifique o diff atual em busca de problemas de segurança") e ele aparece no seletor. Um índice de workspace corrompido é preservado em disco e reportado explicitamente.
- **A auditoria de dependências diz que o banco de dados offline está indisponível**: o OSV 2.7 lê `osv-scalibr/npm/all.zip` sob o diretório de cache e espera que você o baixe antes; alternativamente escolha a auditoria online, que envia apenas nomes de pacotes, versões e metadados de dependências.
- **Abrir arquivo falha**: ele precisa da sessão de chat correspondente. Use Copiar localização para obter `file:line`, ou baixe o relatório SARIF / Markdown.
- **Uma exportação contém apenas o resultado mais recente**: `secure_export` exporta a verificação atualmente guardada no estado; rode de novo antes de exportar, depois de mudar o target.

## Desenvolvimento e licenças

Rode `pnpm test`. Sem os caminhos dos executáveis nativos, os três testes de integração nativos são explicitamente ignorados. Trabalhos separados de CI instalam motores fixados e verificados por checksum em Windows/Linux e usam um banco de dados OSV offline sintético.

O plugin e suas regras originais são [MIT](../LICENSE). Os programas opcionais não são redistribuídos. Consulte os [avisos de terceiros](../THIRD_PARTY_NOTICES.md). As checagens estáticas fornecem evidência revisável e não substituem os testes da aplicação nem uma auditoria de segurança completa.
