# Registro de alterações

## 0.5.25 (2026-11-28)

- A página de detalhes das atualizações agora preserva o resultado mais recente da verificação: um polling lento que retorna depois não reverte mais a versão ou o status da tarefa para valores antigos.
- Keep newer update-check results and job status when an older background request finishes later.

## 0.5.24 (2026-11-25)

- Detecta stdout/stderr truncados pelo host e recusa explicitamente resultados incompletos de comandos Docker; linhas de JSON malformadas em `docker ps` e `docker images` passam a reportar o número da linha, sem omitir contêineres ou imagens em silêncio.
- Reject Docker command results when the host reports truncated stdout/stderr; report malformed `docker ps` / `docker images` JSON lines instead of silently omitting containers or images.

## 0.5.23 (2026-11-23)

- O listener de aprovação `tools/pre-execute` passa a fazer parte da limpeza de desinstalação do plugin (`disposers`), garantindo que o `dispose` e o `ctx.effect` não deixem resíduos, com os testes unitários correspondentes.
- Corrige a redação dos READMEs em português e inglês sobre os campos de inspeção somente leitura (remove a alegação de variáveis de ambiente não implementadas) e sobre o escopo de aprovação (só `exec` e `stop`/`restart`/`rm` exigem confirmação, `start` é liberado direto); acrescenta o exemplo de configuração `graceMs`, atualiza a contagem de testes em `docs/USAGE.en.md` e corrige os links de troca de idioma e as notas de atualização em `docs/REFERENCE.{pt,en}.md`.
- Track the `tools/pre-execute` approval listener disposer in `disposers` for clean `dispose`/`ctx.effect` teardown (with regression tests); align README claims with actual read-only inspect fields and `stop`/`restart`/`rm` approval scope; document `graceMs` and refresh `docs/USAGE.en.md` and `docs/REFERENCE.{pt,en}.md`.

## 0.5.22 (2026-11-20)

- Atualiza o componente compartilhado de atualizações para 0.2.10, removendo o lembrete flutuante no canto inferior direito entre plugins e mantendo o controle de atualização da estação de trabalho e da página de detalhes do plugin.

- Passa a interpretar corretamente o objeto `NetworkSettings.Ports` do `docker inspect`, exibindo IPv4/IPv6 e múltiplos mapeamentos de porta, com compatibilidade com a entrada em array já existente.

## 0.5.21 (2026-11-20)

- Corrige o `docker_logs` que descartava o stderr do contêiner e reportava logs vazios; mantém stdout e stderr e acrescenta cobertura de regressão para os dois fluxos.
- Preserve container stderr in `docker_logs` alongside stdout so application errors are no longer silently omitted or reported as empty logs.
- Sincroniza o componente compartilhado de atualizações 0.2.9, corrigindo a limpeza da janela de cancelamento e das respostas com falha e garantindo que o coordenador antigo em execução assuma a correção quando o sistema fica ocioso.

## 0.5.20 (2026-11-20)

- Atualiza o componente compartilhado de atualizações para `a biblioteca compartilhada de atualizacoes@0.2.7`: o cartão flutuante de aviso "nova versão" na página de conversa se recolhe sozinho após 15s sem interação (com pausa automática ao passar o mouse, focar, abrir o histórico ou exibir o diálogo de confirmação; o aviso de instalação bem-sucedida se recolhe em 6s, enquanto instalação em andamento, falha ou necessidade de reinício continuam visíveis).
- Upgrade `a biblioteca compartilhada de atualizacoes` to `0.2.7`: auto-dismiss idle update reminder cards after 15s and silent complete cards after 6s while pausing on hover/focus/notes/dialogs and keeping active, failed, or restart-required cards pinned.

## 0.5.19 (2026-11-20)

- Atualiza o componente compartilhado de atualizações para `a biblioteca compartilhada de atualizacoes@0.2.6`: correções verificadas ponta a ponta para a sobreposição entre o cartão flutuante e o botão de calendário, o deslocamento imediato na montagem da página de detalhes/estação de trabalho e o texto de diagnóstico de erros de `package-moved` / gerenciador de pacotes, mantendo a atualização automática de verificações expiradas e a orientação de `bundle-in-use`.
- Upgrade `a biblioteca compartilhada de atualizacoes` to `0.2.6`: E2E-verified fixes for floating Calendar FAB clearance, immediate reminder yield on native detail/workbench mount, and clearer `package-moved` / package-manager error messages, alongside auto-refresh and `bundle-in-use` guidance.

## 0.5.18 (2026-11-18)

- Atualiza o componente compartilhado de atualizações para `a biblioteca compartilhada de atualizacoes@0.2.5`: remove duplicatas no rodapé da página de detalhes de plugins instalados isoladamente (mantendo a delegação de componentes do conjunto e os cartões de hot update na conversa), completa a orientação de `bundle-in-use` para o conjunto já em uso e atualiza automaticamente os metadados quando a verificação expira ou a versão remota muda, eliminando de vez os travamentos de `check-first`.
- Upgrade `a biblioteca compartilhada de atualizacoes` to `0.2.5`: deduplicate standalone native plugin detail footers while keeping Suite delegation and in-chat reminder cards, surface clear `bundle-in-use` guidance, and automatically refresh expired update checks without `check-first` stalls.

## 0.5.17 (2026-11-18)

- Atualiza o componente compartilhado de atualizações para `a biblioteca compartilhada de atualizacoes@0.2.4`: novo cartão de lembrete de hot update com um clique na página de conversa, verificação automática a cada 6 horas e, após um hot update manual, opção de ativar as atualizações automáticas ociosas que incluem versões menores compatíveis.
- Upgrade `a biblioteca compartilhada de atualizacoes` to `0.2.4`: add an actionable in-chat hot-update reminder card, 6-hour background update checks, compatible minor+patch idle auto-updates, and a post-update opt-in prompt.

## 0.5.16 (2026-11-18)

- Sincroniza `a biblioteca compartilhada de atualizacoes` 0.2.3: a barra de atualizações no rodapé da estação de trabalho da barra lateral fica oculta por padrão (ocupação de altura zero) e só exibe uma faixa compacta de uma linha quando há nova versão compatível ou uma atualização em andamento; as configurações completas de atualização e o ponto de verificação permanecem no rodapé da página de detalhes "Plugins" do DSH.
- Sync `a biblioteca compartilhada de atualizacoes` 0.2.3: keep the sidebar workbench update footer hidden by default when up-to-date, surfacing a single-line compact strip only for actionable updates or active jobs while retaining full controls in native Plugin Details.

## 0.5.15 (2026-11-18)

- Refina os fluxos de uso em português e inglês em torno de "inspeção somente leitura e coleta de logs → análise da causa raiz com o código → reinício com validação após a aprovação do host", com o ciclo de três passos e exemplos de linguagem natural prontos para copiar.
- Refine bilingual usage workflows around safe read-first container diagnosis, log root-cause analysis, and approval-gated lifecycle actions with copy-ready prompts.

## 0.5.14 (2026-11-18)

- A área de atualizações ganhou no rodapé links discretos de avaliação no GitHub e de feedback de problemas, sem atrapalhar, e as palavras-chave de busca em português e inglês foram ampliadas.
- Add subtle, non-intrusive GitHub Star and issue feedback links in the update footer, and expand search keywords.

## 0.5.13 (2026-11-18)

- Sincroniza `a biblioteca compartilhada de atualizacoes` 0.2.1: restaura a atualização unificada do pacote Suite (removendo a migração para pacotes separados), mantendo o hot reload no lugar e o rollback automático em caso de falha tanto para o conjunto quanto para os plugins isolados.
- Sync `a biblioteca compartilhada de atualizacoes` 0.2.1: restore unified Suite bundle updates (removing standalone conversion) while retaining in-place hot reload and automatic rollback.

## 0.5.12 (2026-11-18)

- Adaptação profunda ao DSH 0.2.2: acrescenta manifestVersion 1 e metadados bilíngues de locale; migra a limpeza para o `ctx.effect` do Cordis 4, respeita `effectivePolicy` nas verificações de aprovação, faz o fast-path dos hooks de ferramentas que não são Docker e marca as ferramentas somente leitura como seguras para concorrência.
- Deeply adapt to DSH 0.2.2: add manifestVersion 1 and bilingual locale metadata; migrate cleanup to Cordis 4 `ctx.effect`, honor `effectivePolicy` in approval checks, fast-path non-Docker tool hooks, and mark read-only tools concurrency-safe.

## 0.5.11 (2026-11-17)

- Verificar e instalar versões compatíveis separadamente na página nativa de detalhes do plugin. A instalação automática fica desligada por padrão e pode ser habilitada para este plugin para aplicar correções estáveis enquanto ocioso.
- Check and install compatible versions separately from the native plugin details. Automatic installation is off by default. Enable it for this plugin to apply stable patches while idle.

## 0.5.10 (2026-11-14)

- Compatibilidade com DSH 0.2.2-rc.3: a declaração de versão mínima do host sobe para 0.2.2-rc.3; o código de execução não muda.
- Support DSH 0.2.2-rc.3: raise the minimum host declaration to 0.2.2-rc.3; runtime code is unchanged.

## 0.5.9 (2026-11-04)

- Sincroniza a interface compartilhada: as superfícies embutidas herdam a cor de fundo do host, os campos de entrada seguem o tema, os estados vazios mantêm uma largura legível e as versões mais novas do DSH podem exibir o ícone de configurações do plugin.
- Align embedded surfaces, themed inputs, readable empty states and optional native settings icons.


## 0.5.8 (2026-11-03)

- As falhas distinguem daemon, permissão, CLI, contêiner inexistente, conflito de porta e timeout, cada uma com o próximo passo; contêineres e logs vazios ganham explicação.
- Failures distinguish daemon, permission, CLI, missing container, port conflict and timeout with next steps; empty containers and logs are explained.

## 0.5.7 (2026-10-30)

- Reorganiza as páginas iniciais em português e inglês: finalidade, diagrama de fluxo em três passos, entrada de instalação e exemplos de operação; a configuração detalhada e os limites ficam na referência completa.
- Mantém as estatísticas de download, a escolha de atualização independente, o feedback de problemas e a entrada de contribuição; a capa original e as funções de execução são preservadas.
- Refresh bilingual landing pages, workflow artwork, quick starts and reference navigation.


## 0.5.6 (2026-10-30)

- A lista nativa de plugins e a página de detalhes ganharam um ícone de marca gerado especialmente para o CloudPilot: avatar grande, símbolo de função distinto, margem transparente e legibilidade em 30 / 36 px; a capa original foi mantida.
- Add purpose-made CloudPilot artwork with a distinct function emblem, transparent padding and small-size readability; preserve the original cover.


[Voltar à introdução](README.md) · [Instruções de uso](docs/USAGE.md) · [Registro de validação](docs/VALIDATION.md)

## 0.5.5 (2026-10-29)

- Completa os fluxos de uso em português e inglês: preparação, entrada, operação concreta e conferência do resultado; adiciona o selo de downloads acumulados do npm e mantém a contagem mensal.
- Add practical getting-started workflows and lifetime npm download badges alongside monthly counts.

## 0.5.4 (2026-10-29)

- Sincroniza as descrições resumidas do repositório e do npm, os READMEs em português e inglês e as entradas de feedback; esta versão é apenas de documentação e metadados do pacote.
- Sync npm descriptions and both README guides with the repository, including issue and pull-request links.

## 0.5.3 (2026-10-27)

- Corrige a mistura entre os controles de atualização antigos e novos durante atualizações em lote: a página original, os rascunhos e a proteção de instalação são preservados, e o controlador antigo é assumido quando o sistema fica ocioso, mantendo a compatibilidade com as entradas antigas.

## 0.5.2 (2026-10-27)

- Os controles de atualização vão para o rodapé da estação de trabalho existente ou da página nativa de detalhes do plugin; o histórico e as opções de atualização são expandidos no próprio lugar, e o menu e a página de atualização independentes são removidos.
- Mantém as operações e os rascunhos da página original, com a instalação automática desligada por padrão; confirma antes de instalar e pausa quando há modificações não salvas ou tarefas em execução.

## 0.5.1 (2026-10-27)

- Keep this component's own update entry visible when installed transitively through Suite. Confirm whole-Suite update scope before opening its controls.
- Keep automatic installation off by default and preserve independent installation behavior.

## 0.5.0 (2026-10-26)

- Add this plugin’s own update controls and independent preferences. Automatic installation stays off until explicitly enabled.
- Confirm manual installs, preserve local sources and disabled state, pause for tasks or unsaved changes, and use native DSH recovery without forced restarts.
- Require the public DSH 0.2.1-rc.3 update APIs; Suite components remain managed through Suite.

## 0.4.3（2026-10-26）

- Os gates de confirmação leem a política de aprovação efetiva da sessão atual do host; no modo never a execução é negada com opções acionáveis em vez de ser reportada como rejeição do usuário, e o autoteste mostra o mesmo estado. Os gates padrão continuam habilitados.
- Regressão no Windows: 41 testes aprovados e 0 ignorados; o host e o que ficou sem verificação estão em [registro desta rodada](docs/validation-0.4.3.md).

## 0.4.2（2026-10-17）

- Acrescenta `publishConfig.access: "public"`: mantém a consistência com os demais pacotes scoped e evita a falha de publicação causada pelo nível de acesso `restricted` padrão (sem impacto no comportamento em execução).
## 0.4.1 (2026-10-05)

- Corrige a geração do PTC SDK em versões antigas do DSH, que não suportavam restrições de array; o argv continua limitado a 128 itens e ao comprimento total antes da execução, preservando os argumentos exatos e a aprovação.

## 0.4.0 (2026-10-05)

- O `docker_exec` ganha o array de argumentos exatos em argv, corrigindo argumentos vazios, aspas adjacentes e escapes; recusa comandos não fechados e trata o cancelamento antes de iniciar. O argv também exibe o conteúdo completo da aprovação.

## 0.3.4 (2026-09-28)

- Atualiza a declaração de compatibilidade com o host oficial 0.2.0-rc.1 e a verificação de carregamento conjunto; o código de execução não muda. O escopo da verificação está no [registro de validação](docs/VALIDATION.md).

## Mudanças anteriores

O histórico completo está nos [registros de commit do GitHub](https://github.com/STARDUSTLC666/mcode-docker/commits/master).
