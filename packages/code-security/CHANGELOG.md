# Registro de alterações

## 0.10.5 (2026-11-28)

- A página de detalhes das atualizações agora preserva o resultado mais recente da verificação: um polling lento que retorna depois não reverte mais a versão ou o status da tarefa para valores antigos.
- Keep newer update-check results and job status when an older background request finishes later.

## 0.10.4 (2026-11-25)

- Limita a leitura da política e o tamanho dos globs, corrige o falso casamento de caracteres literais, impõe limites à análise de diff/caminhos e confere a identidade dos arquivos dos registros de varredura abertos.
- Bound policy loading, compile literal-safe policy globs, cap diff/path parsing, and verify opened scan-state identity.


## 0.10.3 (2026-11-25)

- Ao varrer código-fonte, manifestos de dependências e revisões incrementais, verifica a identidade dos arquivos antes e depois da leitura e os limites do workspace, recusa links externos substituídos durante a varredura e reporta explicitamente a cobertura incompleta.
- A travessia de diretórios passa a ser feita item a item, com limite de itens acessados em diretórios muito grandes; a varredura de dependências continua retornando cobertura incompleta para alvos inexistentes.
- A compilação dos globs da política de segurança passa a usar cache LRU limitado, reduzindo o custo de casamentos repetidos e aplicando as novas regras assim que a política muda.
- Verify file identity and workspace boundaries before consuming source, dependency, and incremental-review documents; reject substituted external links and report incomplete coverage.
- Stream directory traversal with a visit budget, and retain incomplete results for missing dependency-scan targets.
- Cache compiled policy globs with a bounded LRU while applying policy edits immediately.

## 0.10.2 (2026-11-24)

- A barra superior da estação de trabalho ganhou a ação **"Remover da lista de projetos"** com diálogo de confirmação (`remove-workspace`): remove o registro do workspace em `workspaces.json`, interrompe varreduras em andamento e desliga as verificações automáticas, sem nunca apagar do disco os arquivos de código-fonte.
- Após a remoção ou movimentação externa de um diretório de workspace, a atualização da lista, o retorno da janela (`focus` / `visibilitychange`) e a sincronização silenciosa de 8 segundos ocultam o diretório inválido e trocam para um workspace existente; antes da varredura, um clique devolve o `404 workspace_missing` estruturado com a limpeza automática, e a remoção manual antes da varredura também funciona.
- Add a header **Remove from project list** action (`remove-workspace`) with confirmation dialog that removes the workbench catalog entry, stops active jobs, and disables auto-checks without deleting local source files.
- Auto-hide deleted or moved workspace folders on list refresh, window focus/visibility return, and lightweight 8s sync, returning structured `404 workspace_missing` on stale open and cleanly switching to remaining live workspaces.

## 0.10.1 (2026-11-23)

- Corrige a validação de origem da estação de trabalho no desktop: libera exatamente a origem do DSH Desktop `Origin: dsh-app://app` (com isenção de `Sec-Fetch-Site`), mantendo a exigência do cabeçalho dedicado e do formato JSON e devolvendo HTTP 403 para origens cruzadas ou inválidas.
- Unifica a construção dos caminhos de requisição no front-end da estação de trabalho (`new URL(..., document.baseURI)`) e o fallback de cópia para a área de transferência (`W.writeClipboardText`); corrige a contradição na descrição do comportamento fail-closed do `--attr-source` em Git antigo, lista as 8 chaves de configuração do plugin por completo na documentação e no `cordis.patch.yml` e atualiza os documentos de referência e da estação de trabalho.
- Fix DSH Desktop workbench compatibility by exempting exact `Origin: dsh-app://app` (both `Origin` and `Sec-Fetch-Site`) while keeping action-header/JSON checks and returning HTTP 403 for cross-origin or malformed origins.
- Standardize frontend fetch URL resolution via `new URL(..., document.baseURI)` and clipboard copy fallback via `W.writeClipboardText`; align `--attr-source` docs with fail-closed behavior, document all 8 `cordis.patch.yml` config keys, and update reference/workbench docs.

## 0.10.0 (2026-11-22)

- **Nova visão padrão da estação de trabalho "Instrumento de Radar de Precisão (OP-SEC Hardware Instrument Cockpit)"**:
  - O painel "Resultados da verificação" passa a exibir por padrão uma mesa de instrumentos inspirada em Braun / Teenage Engineering: moldura de cerâmica morna (que se adapta suavemente a metal ardósia escuro anodizado no host escuro), tela OLED recuada em verde-oliva escuro (medidor de postura de segurança à esquerda, contagem total/novos, telemetria de escopo e regras; à direita a **matriz de radar LED de 24 pontos clicáveis**, em que clicar em qualquer LED aceso leva direto à câmara de microscopia de código abaixo).
  - Nova linha de controle com teclas mecânicas 3D de acionamento físico (`Todos / Crítico / Alto / Médio / Baixo / Novos` com chaves de filtro com indicador por LED, `▶ Verificar código` em vermelho vivo, `Reverificar correções`, `◀ Anterior / Próxima ▶` para navegar) e **câmara de microscopia do código** (badge `arquivo:linha`, recortes de código com o defeito destacado, recomendações de correção CWE e teclas de ação mecânicas), com alternância de uma tecla para voltar à visão clássica de duas colunas no topo via **`Instrumento / Lista`**.
  - Corrige a sobreposição entre o seletor de projetos e as abas na barra superior em janelas médias estreitas de `1280×800`, preservando integralmente a adaptação de tela estreita e de diálogos da versão `0.9.7`.
  - Atualização completa do guia de 5 passos `? Guia` (`CoachmarkTour`), dos documentos de fluxo de uso em português e inglês, dos SVGs de fluxo e da arte do README.
- **New Default OP-SEC Hardware Instrument Cockpit View**:
  - **Findings** now defaults to a Braun / Teenage Engineering inspired hardware cockpit: warm ceramic bezel (auto-adapting to anodized dark slate in dark mode), recessed dark-olive OLED telemetry display (Security Posture gauge, live scope & active rule telemetry, plus an interactive **24-dot LED Scan Matrix** where clicking any lit LED selects that finding immediately), 3D mechanical severity filter & transport keycaps (`▶ Scan code`, `Recheck fixes`, `◀ Prev / Next ▶`), and a **Code Microscope Inspection Bay** with fault-highlighted code slices, CWE remediation guidance, and 1-click actions — with a compact **`Cockpit / List`** toggle to return to classic split view anytime.
  - Eliminated header tab / project-selector overlap at `1280×800` viewports while preserving `0.9.7` narrow-panel responsiveness.
  - Updated the 5-step `? Tour`, Portuguese/English usage flows, workflow SVGs, and README artwork.

## 0.9.7 (2026-11-21)

- Corrige o seletor de projetos espremendo os botões de ação na estação de trabalho estreita e cortando os controles de atualização/aparência da área visível; o botão de varredura quebra de linha em janelas pequenas e mantém uma largura utilizável.
- O diálogo de confirmação da estação de trabalho de segurança usa o layout na largura do viewport, evitando que os botões de dependências e as ações sejam cortados nas bordas.
- Fix the security workbench header overflowing narrow host panels: project selection, scan actions and appearance controls now wrap into visible rows.
- Size the unsaved-settings confirmation dialog to the narrow viewport so its actions remain visible.

## 0.9.6 (2026-11-20)

- Atualiza o componente compartilhado de atualizações para 0.2.10, removendo o lembrete flutuante no canto inferior direito entre plugins e mantendo o controle de atualização da estação de trabalho e da página de detalhes do plugin.

- Na leitura por blocos de código-fonte, dependências e diferenças, revalida o orçamento real de bytes e o cancelamento; evidências e diagnósticos externos são mascarados antes de serem truncados, preservando as impressões digitais de baseline já existentes.

## 0.9.5 (2026-11-20)

- Atualiza o componente compartilhado de atualizações para 0.2.9: um cancelamento que chega durante a verificação ociosa final deixa de iniciar a atualização do plugin; a limpeza do cancelamento antecipado e do fluxo de respostas com falha foi completada. As regras de varredura, permissões e o formato dos dados permanecem compatíveis.


- Corrige o caso em que um alvo explícito de varredura/dependência lia arquivos fora do workspace por junções de diretório pai ou caminhos fora dos limites; a leitura do arquivo ou a escrita do estado é recusada antes de acontecer, preservando caminhos absolutos dentro do workspace e o colapso normal de caminhos.

## 0.9.4 (2026-11-20)

- Atualiza o componente compartilhado de atualizações para `a biblioteca compartilhada de atualizacoes@0.2.7`: o cartão flutuante de aviso "nova versão" na página de conversa se recolhe sozinho após 15s sem interação (com pausa automática ao passar o mouse, focar, abrir o histórico ou exibir o diálogo de confirmação; o aviso de instalação bem-sucedida se recolhe em 6s, enquanto instalação em andamento, falha ou necessidade de reinício continuam visíveis).
- Upgrade `a biblioteca compartilhada de atualizacoes` to `0.2.7`: auto-dismiss idle update reminder cards after 15s and silent complete cards after 6s while pausing on hover/focus/notes/dialogs and keeping active, failed, or restart-required cards pinned.

## 0.9.3 (2026-11-20)

- Atualiza o componente compartilhado de atualizações para `a biblioteca compartilhada de atualizacoes@0.2.6`: correções verificadas ponta a ponta para a sobreposição entre o cartão flutuante e o botão de calendário, o deslocamento imediato na montagem da página de detalhes/estação de trabalho e o texto de diagnóstico de erros de `package-moved` / gerenciador de pacotes, mantendo a atualização automática de verificações expiradas e a orientação de `bundle-in-use`.
- Upgrade `a biblioteca compartilhada de atualizacoes` to `0.2.6`: E2E-verified fixes for floating Calendar FAB clearance, immediate reminder yield on native detail/workbench mount, and clearer `package-moved` / package-manager error messages, alongside auto-refresh and `bundle-in-use` guidance.

## 0.9.2 (2026-11-20)

- Em diálogos de fallback, os submenus consomem a tecla Escape antes, evitando fechar o formulário externo por engano.
- Let nested controls consume Escape before closing a fallback dialog.

## 0.9.1 (2026-11-19)

- Corrige a perda de foco causada pela remontagem de diálogos e controles de fallback da estação de trabalho; o cenário de oclusão relatado na issue #2 ainda precisa de dados válidos de reprodução, e esta versão não é declarada como a correção confirmada desse problema.
- Preserve modal/control identity and focus. The separately reported occlusion scenario still needs reproduction details.

## 0.9.0 (2026-11-18)

- **Workbench UI v3 + 13 temas claros para a estação de trabalho + 8 pares de fontes de duas camadas (latina + CJK)**:
  - Cabeçalho unificado de 48px em linha única, indicador de aba deslizante, divisórias com largura ajustável e memorizada, esqueletos com brilho na cor do tema e ações rápidas ao passar o mouse nas linhas da lista (copiar localização / abrir arquivo).
  - Expansão para **13 temas claros** (`harness`, `cream`, `claude`, `pixel8bit`, `mint`, `glass`, `eink`, `blueprint`, `risograph`, `win98`, `songhui`, `frutiger`, `gazette`) e **8 pares de fontes de duas camadas validados no Windows**, com `arcade` (YouYuan Mono) como padrão e um seletor `[data-dsh-font]` independente, sincronizado nos menus e diálogos em camadas flutuantes.
  - Corrige o escape seguro de seletores com dois-pontos gerados por `React.useId()` no `CoachmarkTour`.
- **Workbench UI v3 + 13 Bright Themes + 8 Dual-Layer Latin/CJK Font Pairings**:
  - Unified 48px single-row header, sliding tab indicator, persistent resizable split panes, theme-tinted shimmer skeletons, and row hover quick actions (Copy location / Open file).
  - Expanded to **13 bright presets** (`harness`, `cream`, `claude`, `pixel8bit`, `mint`, `glass`, `eink`, `blueprint`, `risograph`, `win98`, `songhui`, `frutiger`, `gazette`) and **8 Windows-verified dual-layer font pairings** with `arcade` (YouYuan Mono) as default and independent `[data-dsh-font]` switcher synced across portaled menus and dialogs.
  - Safely escape colon-containing `React.useId()` selectors in `CoachmarkTour`.

## 0.8.7 (2026-11-18)

- Atualiza o componente compartilhado de atualizações para `a biblioteca compartilhada de atualizacoes@0.2.5`: remove duplicatas no rodapé da página de detalhes de plugins instalados isoladamente (mantendo a delegação de componentes do conjunto e os cartões de hot update na conversa), completa a orientação de `bundle-in-use` para o conjunto já em uso e atualiza automaticamente os metadados quando a verificação expira ou a versão remota muda, eliminando de vez os travamentos de `check-first`.
- Upgrade `a biblioteca compartilhada de atualizacoes` to `0.2.5`: deduplicate standalone native plugin detail footers while keeping Suite delegation and in-chat reminder cards, surface clear `bundle-in-use` guidance, and automatically refresh expired update checks without `check-first` stalls.

## 0.8.6 (2026-11-18)

- Atualiza o componente compartilhado de atualizações para `a biblioteca compartilhada de atualizacoes@0.2.4`: novo cartão de lembrete de hot update com um clique na página de conversa, verificação automática a cada 6 horas e, após um hot update manual, opção de ativar as atualizações automáticas ociosas que incluem versões menores compatíveis.
- Upgrade `a biblioteca compartilhada de atualizacoes` to `0.2.4`: add an actionable in-chat hot-update reminder card, 6-hour background update checks, compatible minor+patch idle auto-updates, and a post-update opt-in prompt.

## 0.8.5 (2026-11-18)

- **Tour de coachmarks com holofote interativo + seta que se orienta sozinha**: novo botão `? Guia` na barra superior, com uma visita guiada discreta na primeira entrada na estação de trabalho (gravada em `localStorage` ao pular ou concluir, para não incomodar de novo), holofote real sobre o botão, seta que se vira automaticamente nas bordas da viewport, navegação por `←`/`→`/`Esc` e cópia do comando de conversa com um clique dentro do balão; o bloco estático de fluxo, que ocupava altura, foi removido.
- **Interactive Spotlight + Directional Arrow Coachmark Tour**: add a header **? Tour** trigger with one-time non-intrusive first-visit onboarding (`localStorage` persisted), live target spotlighting, auto-flipping directional arrows, keyboard `←`/`→`/`Esc` navigation, and inline 1-click prompt copy, replacing the static collapsible workflow box.

## 0.8.4 (2026-11-18)

- Sincroniza `a biblioteca compartilhada de atualizacoes` 0.2.3: a barra de atualizações no rodapé da estação de trabalho da barra lateral fica oculta por padrão (ocupação de altura zero) e só exibe uma faixa compacta de uma linha quando há nova versão compatível ou uma atualização em andamento; as configurações completas de atualização e o ponto de verificação permanecem no rodapé da página de detalhes "Plugins" do DSH.
- Sync `a biblioteca compartilhada de atualizacoes` 0.2.3: keep the sidebar workbench update footer hidden by default when up-to-date, surfacing a single-line compact strip only for actionable updates or active jobs while retaining full controls in native Plugin Details.

## 0.8.3 (2026-11-18)

- O estado vazio de projeto não verificado passa a ter os botões principais "Verificar código" / "Verificar alterações", os cartões de achado ganham a ação "Copiar prompt de correção" com um clique, e o guia recolhível de quatro passos do ciclo de inspeção de segurança foi completado com comandos de cenário.
- Add inline **Scan code** and **Check changes** primary CTAs inside unscanned project states, contextual **Copy fix prompt** actions on finding cards, and a collapsible 4-step security workflow guide.

## 0.8.2 (2026-11-18)

- A área de atualizações ganhou no rodapé links discretos de avaliação no GitHub e de feedback de problemas, sem atrapalhar, e as palavras-chave de busca em português e inglês foram ampliadas.
- Add subtle, non-intrusive GitHub Star and issue feedback links in the update footer, and expand search keywords.

## 0.8.1 (2026-11-18)

- Sincroniza `a biblioteca compartilhada de atualizacoes` 0.2.1: restaura a atualização unificada do pacote Suite (removendo a migração para pacotes separados), mantendo o hot reload no lugar e o rollback automático em caso de falha tanto para o conjunto quanto para os plugins isolados.
- Sync `a biblioteca compartilhada de atualizacoes` 0.2.1: restore unified Suite bundle updates (removing standalone conversion) while retaining in-place hot reload and automatic rollback.

## 0.8.0 (2026-11-18)

- Upgrade para o Workbench UI v2 com adaptação profunda ao o host original `>=0.2.2-rc.3`: conecta sob demanda os componentes do host (`Button`, `Input`, `Checkbox`, `Menu`, `Modal`) mantendo fallbacks independentes para os testes, respeita as variáveis de respiro do topo da janela e da barra lateral e as áreas de exclusão de arrasto das camadas flutuantes, e suporta a limpeza de descarregamento em hot reload via `ctx.effect` do Cordis 4.
- Novo seletor com cinco estilos de interface compartilhados (nativo translúcido, papel marfim, Claude em tom de livro quente, pixel 8-Bit, menta de céu limpo), com padrão claro e translúcido, adaptação para uma base em ardósia suave no modo escuro do host e sincronização em tempo real com os menus flutuantes; microanimações de botões pequenos e suporte a `prefers-reduced-motion`.
- Upgrade to Workbench UI v2 for o host original `>=0.2.2-rc.3`: integrate lazy host UI primitives with standalone fallbacks, window-chrome clearances, overlay drag exclusions, and Cordis 4 `ctx.effect` unload cleanup.
- Add 5 synced `[data-dsh-style]` theme presets (`harness`, `cream`, `claude`, `pixel8bit`, `mint`) with airy daylight defaults, soft-slate dark mode adaptation, tactile button/icon micro-animations, and `prefers-reduced-motion` support.

## 0.7.14 (2026-11-17)

- A versão e as atualizações rolam junto com o conteúdo ativo da estação de trabalho, de modo que as opções expandidas deixem espaço para as configurações das ferramentas e os resultados da verificação.
- Scroll the update controls with the active workbench tab so expanded options leave room for settings and findings.

## 0.7.13 (2026-11-17)

- Verificar e instalar versões compatíveis separadamente na estação de trabalho. A instalação automática fica desligada por padrão e pode ser habilitada para este plugin para aplicar correções estáveis enquanto ocioso.
- Check and install compatible versions separately from the workbench. Automatic installation is off by default. Enable it for this plugin to apply stable patches while idle.

## 0.7.12 (2026-11-14)

- Compatibilidade com DSH 0.2.2-rc.3: a declaração de versão mínima do host sobe para 0.2.2-rc.3; o código de execução não muda.
- Support DSH 0.2.2-rc.3: raise the minimum host declaration to 0.2.2-rc.3; runtime code is unchanged.

## 0.7.11 (2026-11-06)

- O topo dos resultados mostra a hora, o escopo e o modo da última verificação, explica o significado dos registros salvos e das ocorrências "novas" e evita que relatórios antigos sejam lidos como vulnerabilidades recém-descobertas após uma atualização.
- A detecção de alta entropia distingue resumos SHA com nome de campo de digest, identificadores de uso versionados e caminhos de URL; o mesmo conteúdo colocado em campos de credencial ou em contexto desconhecido ainda precisa ser conferido, e diretórios de teste não são automaticamente isentos.
- A impressão digital da baseline de chave privada é vinculada ao material completo; substituir ou adicionar uma chave privada dispara um novo aviso e o relatório continua mascarado do início ao fim. As baselines de chave privada da versão antiga, salvas apenas pela linha BEGIN, precisam ser conferidas uma vez.
- Show saved scan time and scope, reduce structured public-metadata false positives, and bind private-key acceptance to full material without exposing it.

## 0.7.10 (2026-11-04)

- Sincroniza a interface compartilhada: as superfícies embutidas herdam a cor de fundo do host, os campos de entrada seguem o tema, os estados vazios mantêm uma largura legível e as versões mais novas do DSH podem exibir o ícone de configurações do plugin.
- Align embedded surfaces, themed inputs, readable empty states and optional native settings icons.


## 0.7.9 (2026-11-03)

- A estação de trabalho exibe os itens de verificação do `secure_health`; trocar de projeto mostra um feedback de carregamento; e as instruções de uso recebem a seção de diagnóstico de problemas.
- The workbench shows secure_health checks, switching projects shows loading feedback, and troubleshooting docs are added.
- Sincroniza o workbench-ui v1.1 compartilhado: Empty / Dialog / Status passam a ter estilos próprios e o escopo de tema `.dshw` fora de Page, e Status ganha um tom de aviso.
- Sync workbench-ui v1.1: Empty / Dialog / Status now carry their own styles and `.dshw` theme scope outside Page, and Status gains a warn tone.

## 0.7.8 (2026-10-30)

- Reorganiza as páginas iniciais em português e inglês: finalidade, diagrama de fluxo em três passos, entrada de instalação e exemplos de operação; a configuração detalhada e os limites ficam na referência completa.
- Mantém as estatísticas de download, a escolha de atualização independente, o feedback de problemas e a entrada de contribuição; a capa original e as funções de execução são preservadas.
- Refresh bilingual landing pages, workflow artwork, quick starts and reference navigation.


## 0.7.7 (2026-10-30)

- A lista nativa de plugins e a página de detalhes ganharam um ícone de marca gerado especialmente para o CloudPilot: avatar grande, símbolo de função distinto, margem transparente e legibilidade em 30 / 36 px; a capa original foi mantida.
- Add purpose-made CloudPilot artwork with a distinct function emblem, transparent padding and small-size readability; preserve the original cover.


[Voltar à introdução](README.md) · [Instruções de uso](docs/USAGE.md) · [Registro de validação](docs/VALIDATION.md)

[Histórico em inglês](docs/CHANGELOG.en.md)

## 0.7.6 (2026-10-29)

- Completa os fluxos de uso em português e inglês: preparação, entrada, operação concreta e conferência do resultado; adiciona o selo de downloads acumulados do npm e mantém a contagem mensal.
- Add practical getting-started workflows and lifetime npm download badges alongside monthly counts.

## 0.7.5 (2026-10-29)

- Sincroniza as descrições resumidas do repositório e do npm, os READMEs em português e inglês e as entradas de feedback; esta versão é apenas de documentação e metadados do pacote.
- Sync npm descriptions and both README guides with the repository, including issue and pull-request links.

## 0.7.4 (2026-10-28)

- Completa o isolamento de atributos do Git: bloqueia o arquivo global de atributos e os atributos de sistema; quando o `info/attributes` contém regras válidas, o diff é interrompido com aviso de verificação incompleta, e a varredura completa do arquivo pode ser usada no lugar.
- Impede que filtros `clean` ou atributos `binary` ocultem textos perigosos; linked worktrees também verificam o diretório `common` do Git; em caso de falha, o registro de varredura anterior é preservado.

## 0.7.3 (2026-10-27)

- Corrige a mistura entre os controles de atualização antigos e novos durante atualizações em lote: a página original, os rascunhos e a proteção de instalação são preservados, e o controlador antigo é assumido quando o sistema fica ocioso, mantendo a compatibilidade com as entradas antigas.

## 0.7.2 (2026-10-27)

- Os controles de atualização vão para o rodapé da estação de trabalho existente ou da página nativa de detalhes do plugin; o histórico e as opções de atualização são expandidos no próprio lugar, e o menu e a página de atualização independentes são removidos.
- Mantém as operações e os rascunhos da página original, com a instalação automática desligada por padrão; confirma antes de instalar e pausa quando há modificações não salvas ou tarefas em execução.

## 0.7.1 (2026-10-27)

- Keep this component's own update entry visible when installed transitively through Suite. Confirm whole-Suite update scope before opening its controls.
- Keep automatic installation off by default and preserve independent installation behavior.

## 0.7.0 (2026-10-26)

- Add this plugin’s own update controls and independent preferences. Automatic installation stays off until explicitly enabled.
- Confirm manual installs, preserve local sources and disabled state, pause for tasks or unsaved changes, and use native DSH recovery without forced restarts.
- Require the public DSH 0.2.1-rc.3 update APIs; Suite components remain managed through Suite.

## 0.6.1（2026-10-26）

- Remove a retentativa sem proteção quando o Git antigo não suporta o isolamento de atributos; retorna explicitamente "verificação incompleta" e recomenda atualizar o Git ou usar a varredura completa do arquivo, evitando que a execução dos filtros do repositório ainda resulte em um falso "aprovado".
- Regressão no Windows: 82 testes aprovados e 3 ignorados; o host e o que ficou sem verificação estão em [registro desta rodada](docs/validation-0.6.1.md).

## 0.6.0（2026-10-25）

- A estação de trabalho principal da verificação de segurança separa problemas, evidências, cobertura e configuração das ferramentas; trocar de projeto preserva as configurações não salvas e a abertura de arquivos passa pelo sessão nativo.
- Oferece uma entrada na barra lateral nativa do DSH e mantém a página de configurações; unifica os idiomas, os temas claro e escuro, a tela estreita, o foco por teclado e os estados reais de vazio/erro.
- O código do navegador passa para `templates/client.js`, `templates/panels/` e os componentes compartilhados, com build independente gerando `lib/client.js`; o onboarding de primeira visita duplicado foi removido.
- Verificação operação por operação no DSH 0.2.1-rc.3 Web oficial; as simulações de conta e o que ficou sem verificação estão na [documentação da estação de trabalho](docs/WORKBENCH.md).

## 0.5.1（2026-10-20）

- Corrige o risco de executar comandos do `.git/config` de outro repositório durante a revisão: todas as chamadas git recebem `-c core.fsmonitor=false`, e o `includeUntracked` de `secure_diff` e `secure_scan` não dispara mais o comando de fsmonitor do repositório varrido
- Corrige o caso em que `filter.<driver>.clean` apagava do diff as linhas novas perigosas e levava a verificação a marcar "aprovado": o diff passa a usar `--attr-source=<árvore vazia>` (Git 2.40+), o `.gitattributes` do workspace deixa de valer, e o filtro `clean` não é executado nem participa da comparação de conteúdo; em Git mais antigo, o fallback apenas desliga o fsmonitor
- 4 novos testes de regressão: o fsmonitor não é executado, o filtro `clean` não é executado e não consegue esconder `eval(input)`, o parâmetro `--attr-source` e o caminho `ls-files` de `includeUntracked`; as asserções de argv existentes foram atualizadas

## 0.5.0（2026-10-17）

- Novo guia passo a passo de "primeiro uso" no topo do painel de configurações: apresenta um passo por vez, com voltar/avançar/pular, e registra localmente ao final para não aparecer de novo.
- O conteúdo do guia corresponde ao uso real do plugin; para vê-lo de novo, basta limpar `dsh-first-run:mcode-code-security:v1` nas ferramentas de desenvolvimento.
## 0.4.1 (2026-10-15)

- Corrige o caso em que, na mesma linha, uma chave de alta entropia e outra regra de segurança são detectadas e a evidência da outra regra ainda expunha a string original; todas as evidências passam a usar o mesmo critério de mascaramento de alta entropia, inclusive para strings truncadas.
- A regressão verifica os retornos do modelo, o histórico, as baselines aceitas, o SARIF e o Markdown, preservando as impressões digitais da evidência original para rastreamento.

## 0.4.0 (2026-10-15)

- Nova estação de trabalho de configurações do DSH em português e inglês: seleção de projeto, varredura/incremental/reverificação, cobertura, filtro de problemas, evidências mascaradas, cópia de localização e download de relatórios.
- Integração opcional com Betterleaks 1.9.0, Semgrep CE 1.181.0 e OSV-Scanner 2.7.0. A varredura usa snapshots isolados e não executa scripts de instalação/build do projeto; a verificação online de chaves fica desligada e a consulta online ao OSV exige uma escolha explícita.
- Novas regras próprias de fluxo de dados sob licença MIT e detecção confiável de vínculo com DOMPurify, separando indícios de padrão de evidência de fluxo de dados. A varredura reforçada de diferenças lê o conteúdo real da área de stage/worktree e só reporta problemas que envolvem linhas novas.
- Unifica a saída mascarada, o histórico, as baselines e as exportações, preservando impressões digitais estáveis na migração de registros antigos. Corrige a resolução de dependências Python como PEP 621: declarações inválidas ou dinâmicas deixam de ser tratadas como um manifesto de segurança vazio.
- Permite, por projeto, uma verificação incremental silenciosa ao final de cada turno, incluindo arquivos não rastreados e cancelando tarefas vencidas, fornecendo apenas avisos de alto risco novos para as conversas seguintes; os resultados manuais são salvos separadamente.
- A reverificação mantém o escopo e os motores da rodada anterior, não considera um problema fechado quando a verificação fica incompleta e, quando bem-sucedida, atualiza o relatório atual. Acrescenta verificações de CI em Windows/Linux, Node 22/24 e com os motores nativos fixados.

## 0.3.8 (2026-10-12)

- Corrige a varredura incremental que deixava de fora nomes de arquivo com caracteres não ASCII ou escapados, chaves privadas, itens sensíveis em `.env` e manifestos de dependência com a auditoria desabilitada, reportando o número de linha real da evidência.
- Usa contexto limitado para reconhecer isenções já existentes e configurações que atravessam linhas, reportando apenas os problemas que envolvem linhas novas; valida a contagem de linhas dos blocos de diferenças e sinaliza claramente formatos inválidos ou incompletos.
- A varredura completa, de arquivo único e incremental passa a unificar a estratégia de exclusões e os caminhos relativos ao workspace, com compatibilidade com as impressões digitais de baseline que têm prefixo `./` nos registros antigos.
- Fixa o formato de saída do Git e o escopo do workspace atual, desabilita diff/textconv externos e recusa parâmetros de baseline que seriam confundidos com opções do Git, assim como o parâmetro `staged` com tipo incorreto.
- Acrescenta cenários de regressão com Git isolado; o escopo, as notas de compatibilidade e os próximos passos ficaram registrados no histórico de iterações do repositório.

## 0.3.7 (2026-10-05)

- A varredura, a política, os relatórios e o `git diff` usam o workspace da sessão atual; há suporte a cancelamento e a diretórios com junção ignorados. O histórico de merge e a escrita de baselines são bloqueados, e registros corrompidos ou políticas inválidas geram erro explícito sem sobrescrever o arquivo original.

## 0.3.6 (2026-09-28)

- Atualiza a declaração de compatibilidade com o host oficial 0.2.0-rc.1 e a verificação de carregamento conjunto; o código de execução não muda. O escopo da verificação está no [registro de validação](docs/VALIDATION.md).

## 0.3.5 (2026-09-28)

Erros de parâmetro de varredura são sinalizados de forma explícita, evitando que `paths`, `files` ou um alvo vazio sejam interpretados como varredura de todo o workspace. Corrige o cartão de resultados que, no modo padrão, mostrava "0 arquivos, reprovado"; a contagem de arquivos, a conclusão e a lista de problemas passam a usar o resultado real da varredura.

## Mudanças anteriores

O histórico completo está nos [registros de commit do GitHub](https://github.com/STARDUSTLC666/mcode-code-security/commits/master).
