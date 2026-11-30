# Registro de validação 0.7.4 (2026-10-28)

Regressão padrão no Windows: 88 testes, 85 aprovados e 3 ignorados porque os scanners reforçados não tinham executável configurado nesta rodada; ignorados não são contados como aprovados. O resultado independente dos motores reforçados nos demais sistemas segue o CI daquele commit.

O controle real com Git reproduziu a falha da versão antiga, que executava o filtro `clean` sob `info/attributes` e deixava de ler as alterações. A versão atual recusa essa regra válida antes de qualquer diff e preserva o estado da varredura anterior. O arquivo global de atributos é isolado; o diretório `common` de linked worktrees, os atributos `binary` e os pseudo-comentários não ASCII também têm regressão. O controle positivo com Git comum executa de fato o mesmo script de marcação inofensivo.

O `secure_diff` nativo do DSH 0.2.1-rc.4 oficial leu a linha `eval` adicionada e reportou SEC-001; o caminho `info/attributes` devolveu erro explícito sem executar o filtro. Nenhuma verificação incompleta foi reportada como aprovada.

O carregamento do plugin web e a aceitação da listagem passaram; os resultados específicos da estação de trabalho e do pacote publicado ficam registrados à parte. Não se afirma aceitação desktop real no Electron nem proteção contra uma corrida de sistema de arquivos em que outro processo altera continuamente os metadados do Git.
