# Componentes de terceiros

English · [Português (Brasil)](THIRD_PARTY_NOTICES.pt-BR.md)

O plugin e as regras originais em `rules/semgrep.yml` tem licenca MIT.

As dependencias de runtime sao instaladas como pacotes npm separados e mantem os proprios avisos:

| Componente | Finalidade | Licenca |
| :-- | :-- | :-- |
| @babel/parser, @babel/traverse, @babel/types 7.29.x | Interpretar JavaScript/TypeScript e verificar as ligacoes do sanitizador | MIT |
| smol-toml 1.9.1 | Interpretar manifestos TOML de Python/Rust | BSD-3-Clause |
| proper-lockfile 4.1.2 | Serializar as atualizacoes de estado e do indice de workspaces | MIT |

Os executaveis dos scanners opcionais nao vem no pacote, nao sao copiados, baixados nem
instalados pelo plugin. Quem opera o plugin e quem instala, por conta propria:

| Programa testado | Licenca do upstream |
| :-- | :-- |
| [Betterleaks 1.9.0](https://github.com/betterleaks/betterleaks/tree/v1.9.0) | MIT |
| [OSV-Scanner 2.7.0](https://github.com/google/osv-scanner/tree/v2.7.0) | Apache-2.0 |
| [Semgrep CE 1.181.0](https://github.com/semgrep/semgrep) | LGPL-2.1 para o motor CE; outros componentes podem ter avisos proprios |
