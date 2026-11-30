# Changelog

Todas as mudanças relevantes desta suíte.

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e este
projeto usa [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [Não publicado]

## [0.1.2] - 2026-11-30

### Adicionado

- Versões dos pacotes alinhadas com a da suíte (`0.1.2`).
- Changelogs dos plugins traduzidos para o inglês, e o aviso de terceiros do code-security em pt-BR.

- Documentação completa em inglês, ao lado da versão em português: `README.en.md`,
  `docs/PORTING.en.md`, `examples/README.en.md` e uma Skill por plugin
  (`skills/<plugin>-en`).

## [0.1.1] - 2026-11-30

### Corrigido

- A porta de aprovação do Docker agora informa a verdade quando a sessão não define uma
  política: o gate pergunta e a confirmação acontece na conversa. O ❌ que sugeria falha
  saiu do `docker_health`, e o texto de próximo passo só aparece quando a política é
  realmente `never`.

## [0.1.0] - 2026-11-30

### Adicionado

- Primeira versão da suíte: quatro plugins locais do MiniMax Code — SQL, Redis, Docker e
  Code Security — cada um com servidor MCP stdio e Skill de uso.
- Runtime compartilhado: host simulado (`runtime/src/host.ts`) e servidor MCP
  (`runtime/src/mcp.ts`) com negociação de protocolo, `roots/list` e timeout por
  ferramenta.
- Empacotamento autocontido com esbuild, validador de conformidade MiniMax Plugin V1 e
  verificador do pacote instalado.
- Configuração em `~/.mcode-suite/<plugin>.json`, com importação a partir de um
  profile existente (`scripts/migrate-profile-config.mjs`).
- Imagens: marca da suíte, capas e banners por plugin e diagramas de fluxo em SVG
  (claro/escuro, desktop/mobile).
