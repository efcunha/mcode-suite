# Guia de uso do dsh-sql

[Voltar à visão geral](../README.md) · [Referência detalhada](REFERENCE.pt-BR.md) · [Histórico de alterações](../CHANGELOG.md) · [Registro de validação](VALIDATION.md) · [English](USAGE.en.md)

## Comece em 3 passos

### Etapa 1: adicione a conexão do banco de dados (aplica ao salvar)

**Opção A (recomendada): painel visual de banco de dados do DSH**

Abra **DSH → Configurações → Banco de dados** (também acessível em **Configurações → Plugins integrados → Banco de dados** ou **Plugins → Banco de dados**):
- Adicione, edite e remova visualmente uma ou mais conexões (com suporte a `sqlite`, `mysql` e `postgres`), preenchendo campos individualmente ou colando a URI de conexão em `url` (`postgres://` / `postgresql://` / `mysql://` / `sqlite:` / `file:`, com suporte a `?sslmode=` / `?ssl=`; campos explícitos têm prioridade);
- Use os botões **Testar conexão** / **Testar rascunho** para validar em tempo real a conectividade, o tempo de resposta e a quantidade de tabelas; o campo `password` é mascarado automaticamente (ao editar, deixar em branco mantém a senha salva, e há a opção de limpar), e **as alterações entram em vigor imediatamente ao salvar, sem reiniciar**;
- Para bancos em nuvem, configure `ssl` por conexão (tanto nas configurações nativas quanto no `cordis.patch.yml` há suporte a `disable` / `allow` / `prefer` / `require` / `verify-ca` / `verify-full`, a valores booleanos e a `{ rejectUnauthorized, ca }`; `ca` aceita o conteúdo PEM ou o caminho de um arquivo de certificado local e falha com um erro explícito quando o caminho não existe);
- Se algumas conexões forem réplicas somente leitura de produção, ative o `readOnly` global ou marque `readOnly` apenas em uma conexão, desativando a escrita em várias camadas: plugin, porta de aprovação e driver;
- Para evitar que o resultado de uma consulta exponha campos sensíveis ao modelo, ative a configuração de aplicação imediata `redactColumns` (por padrão `false`, desativada; `true` habilita as regras internas de mascaramento de senha, chave e token, ou informe um array de substrings de nomes de coluna e `/regex/`, e as células não nulas correspondentes são substituídas por `[REDACTED]`).

**Opção B: variáveis de ambiente com `cordis.patch.yml`**

```yaml
- id: sql
  name: 'dsh-sql'
  config:
    connections:
      - name: local
        engine: sqlite
        file: E:\data\app.db          # ou :memory:; também aceita url: sqlite:///path/to/app.db
      - name: prod
        engine: postgres
        host: db.internal             # ou url: postgres://readonly_user@db.internal:5432/app?sslmode=verify-full
        port: 5432
        user: readonly_user
        database: app
        readOnly: true                # bloqueio somente leitura por conexão (proíbe a escrita apenas nesta conexão)
        ssl: require                  # disable / allow / prefer / require / verify-ca / verify-full / { rejectUnauthorized, ca }
        # Recomendado: senha pela variável de ambiente DSH_SQL_PASSWORD_PROD, ou no campo mascarado das configurações
      - name: legacy
        engine: mysql
        url: mysql://root@127.0.0.1:3306/legacy
        ssl: disable                  # em rede local confiável pode ser desativado; para bancos em nuvem prefira require / verify-ca / verify-full
    maxRows: 1000                     # limite de linhas retornadas por consulta somente leitura (1–10000)
    queryTimeoutMs: 60000             # tempo limite por consulta (padrão 60 s)
    execTimeoutMs: 120000             # tempo limite por operação de escrita (padrão 120 s; no PostgreSQL/MySQL também é enviado ao servidor)
    readOnly: false                   # true desativa o sql_exec globalmente (também é possível definir readOnly por conexão)
    writeApproval: true               # pede aprovação antes de escrever (padrão true, aplica imediatamente)
    redactColumns: false              # true ativa o mascaramento interno de colunas sensíveis, ou passe ["phone", "/^card_/i"] -> [REDACTED] (aplica imediatamente)
```

> Sem nenhuma conexão adicionada, o plugin oferece por padrão uma conexão SQLite temporária em memória chamada `default`, com `:memory:`, para facilitar o teste imediato; a autoverificação e a listagem avisam claramente que você está no banco em memória temporário.
> A `url` da conexão também aceita os parâmetros de consulta `sslmode` / `ssl` (com suporte aos mesmos 6 modos de banco em nuvem); quando o mesmo campo existe nos dois lugares, o campo explícito prevalece, e a prioridade da senha é «`password` explícito → senha dentro da `url` → `DSH_SQL_PASSWORD_<NOME_DA_CONEXAO_EM_MAIUSCULO>`».

### Etapa 2: peça ao assistente para primeiro mapear o esquema e o volume de dados

Com as conexões configuradas, você não precisa escrever SQL complexo à mão: peça ao assistente para verificar as conexões e listar as tabelas por `schema` / `pattern` (no PostgreSQL, tabelas comuns, particionadas, views, views materializadas e tabelas externas são incluídas automaticamente); use `table` para uma tabela ou `tables` em lote (até 20 tabelas em paralelo) para obter as definições de colunas (incluindo valores padrão, `enumValues` de enumeração do PostgreSQL e comentários), índices, chaves estrangeiras e o volume de cada tabela; em seguida, faça perguntas sobre tabelas específicas.

### Etapa 3: consultas somente leitura com segurança, escritas revisadas uma a uma

- As consultas do dia a dia passam por uma lista de permissões léxica por dialeto do motor + proteção somente leitura no nível do motor (SQLite recebe `PRAGMA query_only = ON` automaticamente; MySQL / PostgreSQL usam uma transação somente leitura independente com rollback, e o PostgreSQL reutiliza a conexão em consultas limitadas sem parâmetros via `NO SCROLL CURSOR`) + tempo limite e cancelamento no servidor + limitação de linhas em streaming, com suporte a `limit`, `params` parametrizados, mascaramento de colunas sensíveis com `redactColumns` (`[REDACTED]`), tempo de execução `durationMs` e formatos `table` / `markdown` / `csv` / `json` (o padrão `table` renderiza como tabela Markdown GFM); nada é alterado por engano e a memória não estoura;
- Quando for preciso criar tabelas, importar ou corrigir dados, o `sql_exec` aceita `params` parametrizados (instrução única), scripts com múltiplas instruções nos três motores SQLite / MySQL / PostgreSQL e tempo limite de escrita no servidor; o cartão de aprovação de `writeApproval` identifica a **conexão de destino** (nome, motor e endereço de destino, nunca exibindo a senha), os `params` vinculados (no PostgreSQL `$1=...`, no SQLite/MySQL `[1]=...`), separa cada instrução conforme o léxico do motor de destino, mostra a contagem por tipo de instrução e `⚠️ avisos de alto risco` (marcando automaticamente `DROP`, `TRUNCATE` e `DELETE` / `UPDATE` sem `WHERE` de nível superior), recusa rapidamente nomes de conexão desconhecidos sem incomodar você, e só grava no banco depois da sua confirmação.

---

## Como falar com o assistente no dia a dia (exemplos em linguagem natural, prontos para copiar)

- **Explorar um banco desconhecido**
  > Verifique a saúde de todas as conexões de banco de dados e depois veja quais tabelas existem na conexão `prod` e quantas linhas cada uma tem, aproximadamente.
- **Consulta em linguagem natural (para não adivinhar nomes de coluna)**
  > Primeiro leia a estrutura das tabelas `users` e `subscriptions` para confirmar os nomes das colunas; depois descubra quantos usuários de assinatura pagante entraram nos últimos 30 dias, agrupados por plano.
- **Exportar o resultado da consulta em JSON ou CSV**
  > Use uma consulta somente leitura para buscar os 50 registros de falha mais recentes da tabela `failed_jobs` e me devolva no formato `csv` para eu colar na planilha e investigar.
- **Correção de dados segura, com verificação antes e depois**
  > Primeiro consulte o valor e o status atuais do pedido `ORD-2026-09` na tabela `orders` para eu conferir; se estiver tudo certo, envie a instrução de atualização para minha aprovação e, após executar, consulte de novo para validar.

---

## Autoverificação de problemas comuns

Em caso de erro, peça primeiro ao assistente para executar `sql_health` (testa cada conexão e verifica as políticas de segurança; cada erro traz automaticamente uma orientação de «próximo passo»):

| Sintoma | Causa comum | Correção em um passo |
| :--- | :--- | :--- |
| Só aparece `default (sqlite @ :memory:)` e nenhuma tabela | Você ainda não adicionou sua própria conexão de banco de dados | Abra **DSH «Configurações → Banco de dados»** (ou «Configurações → Plugins integrados → Banco de dados» / «Plugins → Banco de dados»), adicione a conexão, teste a conectividade e salve (aplica imediatamente) |
| `ECONNREFUSED` / `ETIMEDOUT` | Banco não iniciado, `host`/`port` errados ou bloqueio de firewall | Confira o serviço e a porta; para consultas lentas em rede interna, aumente `queryTimeoutMs` conforme necessário |
| Falha de handshake TLS/SSL ou de validação da criptografia (`self-signed` / `certificate` / `no encryption` / arquivo de certificado SSL CA não encontrado etc.) | O banco em nuvem exige criptografia TLS, o certificado autoassinado não passou na validação, ou o caminho do arquivo `ssl.ca` não existe | Configure `ssl` ou `?sslmode=` na `url` da conexão: há suporte a `"disable"` / `"allow"` / `"prefer"` / `"require"` / `"verify-ca"` / `"verify-full"` (bancos em nuvem costumam usar `require` / `verify-ca` / `verify-full`); para certificado autoassinado, use `{ rejectUnauthorized: false }` ou informe um caminho de arquivo `ca` existente / o conteúdo PEM do certificado; use `"disable"` só em rede local confiável |
| `Access denied` / `password authentication failed` | Usuário ou senha incorretos | Em «**Configurações → Banco de dados**», confira `user`/`password` e clique em «Testar conexão», ou verifique a variável de ambiente `DSH_SQL_PASSWORD_<NOME_DA_CONEXAO_EM_MAIUSCULO>` |
| `Unknown database` / `database "…" does not exist` | Nome do banco `database` digitado errado ou ainda não criado | Confira o campo `database` na configuração da conexão |
| `SQLITE_CANTOPEN` | O caminho do SQLite não existe ou o processo não tem permissão de leitura/escrita | Confira o caminho do arquivo e as permissões do diretório |
| `no such table` / `relation "…" does not exist` | Maiúsculas/minúsculas no nome da tabela ou Schema incompatível | Peça ao assistente para chamar `sql_schema` sem `table`/`tables` (pode combinar com filtros `schema` / `pattern`; no PostgreSQL inclui views materializadas) e obter os nomes reais das tabelas |
| O `sql_exec` informa que a política atual `never` não permite perguntar | A sessão está em modo sem janelas de confirmação (por exemplo, modo totalmente automático), e a aprovação de escrita é recusada em silêncio | Volte ao modo com confirmação (`ask`), ou ative `readOnly` global/em todas as conexões quando só for consultar (o `sql_health` reconhece como configuração somente leitura e libera), ou desative `writeApproval` explicitamente nas configurações |
| A operação de escrita informa «0 linhas afetadas» | A condição `WHERE` não encontrou registros, ou a execução foi DDL / script com múltiplas instruções | Peça ao assistente para reconferir os registros de destino com `sql_query` |

---

## Referência de ferramentas e mecanismos de segurança

### Ferramentas registradas

| Ferramenta | Função e principais parâmetros | Proteções de segurança |
| :--- | :--- | :--- |
| `sql_list` | Lista todas as conexões em paralelo e testa cada uma (`SELECT 1`), exibindo as etiquetas de somente leitura e SSL | Mascara a senha sem exibi-la; avisa se você está no banco em memória interno |
| `sql_schema` | Sem `table`/`tables`, lista as tabelas filtradas pelos opcionais `schema` / `pattern` (substring ou curinga `*`) (no PostgreSQL inclui tabelas comuns, particionadas, views, views materializadas e tabelas externas); com `table` (aceita `schema.table`) ou `tables` em lote (até 20 tabelas em paralelo, com prioridade menor que `table`), retorna colunas (tipo/não nulo/chave primária/valor padrão/`enumValues` do PostgreSQL/comentário), comentário da tabela, índices e chaves estrangeiras | Validação estrita de nomes de tabela e esquema, retorno antecipado quando não há colunas, busca concorrente de metadados no MySQL/PG e isolamento de erro por tabela no modo em lote |
| `sql_stats` | Estatísticas de quantidade de tabelas, linhas e tamanho de cada tabela (PostgreSQL com múltiplos Schemas e `pg_total_relation_size`; MySQL `BASE TABLE`; SQLite com contagem exata e fallback para `sqlite_stat1` acima de 200 tabelas) e volume total do banco | Escapa identificadores, isola erros por tabela e cede o event loop |
| `sql_query` | Consulta somente leitura: aceita `sql`, `connection`, `limit` opcional (limitado a `maxRows`), `params` parametrizados (`?` no SQLite/MySQL, `$1`/`$2` no PostgreSQL) e `format` (`table` / `markdown` / `csv` / `json`, padrão `table` renderizado como tabela Markdown GFM); retorna `durationMs` e as `redactedColumns` atingidas | Bloqueio léxico por dialeto do motor + recusa de múltiplas instruções, CTE de escrita e bloqueio de linha + `PRAGMA query_only = ON` a cada consulta no SQLite + transação somente leitura independente com rollback no MySQL/PG (consultas limitadas sem parâmetros no PG usam `NO SCROLL CURSOR` com reúso de conexão) + tempo limite e cancelamento no servidor + limitação de linhas em streaming + mascaramento `redactColumns` |
| `sql_exec` | Operações de escrita e DDL: aceita `sql`, `connection`, `params` opcionais (parametrização de instrução única) e scripts com múltiplas instruções no SQLite / MySQL / PostgreSQL; retorna `changes` e `durationMs` | Bloqueio rígido de `readOnly` global e por conexão + recusa rápida de nomes de conexão desconhecidos + cartão de aprovação com a conexão de destino, `params` vinculados (`$1=...` / `[1]=...`), `⚠️ avisos de alto risco` automáticos (`DROP` / `TRUNCATE` / `DELETE` / `UPDATE` sem `WHERE`) e a lista de instruções separadas por motor (no MySQL, execução sequencial mantendo `multipleStatements: false`) + tempo limite de escrita no servidor |
| `sql_health` | Testa todas as conexões em paralelo e resume a configuração de segurança (incluindo `redactColumns` e `redactPatternCount`) | Teste por conexão + estado `readOnly`/`SSL` + verificação de disponibilidade da porta de aprovação (reconhece automaticamente a configuração somente leitura global e a de «todas as conexões somente leitura») |

### Detalhes de dados, segurança e execução

- **Defesa em profundidade somente leitura no nível do motor e reúso de cursor no PostgreSQL**: além da lista de permissões léxica, a conexão SQLite força `PRAGMA query_only = ON` durante cada `sql_query` (conexões `readOnly` o mantêm ativo de forma persistente e habilitam o modo defensivo); MySQL e PostgreSQL executam cada consulta em uma transação `READ ONLY` independente, com rollback em seguida (o PostgreSQL usa o protocolo estendido para recusar múltiplos comandos; para consultas `SELECT` / `WITH` / `VALUES` / `TABLE` limitadas e sem parâmetros, declara `NO SCROLL CURSOR` dentro da transação e faz `FETCH`, devolvendo a conexão ao pool com segurança após o rollback; nos demais casos, cai automaticamente para leitura em streaming).
- **Tempo limite e cancelamento**: respeitam o `exec.signal` do host e `queryTimeoutMs` / `execTimeoutMs`. O SQLite executa em um processo separado, então consultas longas não bloqueiam o host; em caso de tempo limite ou cancelamento durante a execução, o processo do banco é encerrado e o erro é retornado após a saída. Requisições de uma mesma conexão são executadas em série, e cancelar uma requisição na fila não afeta a que está em execução. Consultas no PostgreSQL usam `SET LOCAL statement_timeout` dentro da transação, e operações de escrita usam `SET/RESET statement_timeout`; o MySQL usa o `timeout` do driver. Ao abortar uma requisição MySQL/PostgreSQL, o plugin ainda tenta enviar o comando de cancelamento ao servidor (`KILL QUERY ?` / `pg_cancel_backend`) e descarta a conexão dedicada.
- **Estado da conexão SQLite após interrupção**: bancos em arquivo podem ser reabertos na próxima requisição, e os dados já confirmados são preservados; a interrupção perde as transações não confirmadas, as tabelas temporárias e estados como `ATTACH` daquela conexão, de modo que as requisições já enfileiradas também falham, e o plugin nunca reexecuta operações de escrita automaticamente. O banco em memória `:memory:` não pode ser recuperado, e a conexão é marcada explicitamente como inválida; recarregar o plugin cria um novo banco em memória vazio, então use um banco em arquivo para dados que precisam ser mantidos. Se uma operação de escrita for interrompida antes de retornar o resultado, o erro avisa que ela pode ter sido confirmada: consulte para verificar antes de decidir se repete.
- **Mascaramento de colunas sensíveis (`redactColumns`)**: padrão `false` (desativado), com aplicação imediata no painel de configurações nativo; `true` ativa 12 regras internas de substring sem distinção de maiúsculas/minúsculas (`password`, `passwd`, `pwd`, `secret`, `token`, `api_key`, `apikey`, `access_key`, `private_key`, `credential`, `auth_key`, `session_key`), ou aceite um `string[]` personalizado (substrings comuns sem distinção de maiúsculas/minúsculas e regex `/pattern/` ou `/pattern/flags`, com apenas as flags `i` / `u`). As células não nulas correspondentes são substituídas por `[REDACTED]` antes da renderização em `table` / `markdown` / `csv` / `json` (`NULL` é preservado); o resultado traz `redactedColumns` e o estado é reportado em `sql_health`.
- **Renderização amigável de inteiros grandes, binários e JSON**: inteiros dentro da faixa segura permanecem `number`; `bigint` acima de `MAX_SAFE_INTEGER` vira string decimal automaticamente; `Uint8Array` / `Buffer` são exibidos como `0x...` até 64 bytes e, acima disso, recolhidos como `<BLOB N bytes, hex: 0x...>`; objetos/arrays (como `jsonb` do PostgreSQL) são formatados como JSON, sem `[object Object]`.
- **Tabelas Markdown, nomes de coluna duplicados e tempo de execução**: o `sql_query` agora aceita `format: "markdown"` e gera tabelas Markdown GFM padrão; a renderização padrão `table` também é unificada como tabela Markdown GFM (protegida por limites de visualização de 20 linhas e 8000 caracteres); `sql_query` e `sql_exec` retornam e exibem o tempo de execução `durationMs`; `format: "json"` passa a emitir `{ columns, rows }` quando há colunas de mesmo nome, sem sobrescrever valores silenciosamente; os quatro formatos retornam corretamente `rowCount` e o aviso de truncamento ao atingir o limite de linhas.

## Bancos remotos por túnel SSH

O plugin fala TCP direto com o banco; ele não abre túnel SSH sozinho. Se o PostgreSQL/MySQL só é alcançável pelo servidor (firewall, container sem porta publicada, `pg_hba` restrito), abra um encaminhamento de porta local e aponte a conexão para `127.0.0.1`.

Exemplo (Windows + OpenSSH), encaminhando a porta 15432 local direto para o PostgreSQL do servidor:

```powershell
ssh -i $env:USERPROFILE\.ssh\id_ed25519_contabo -N `
  -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 `
  -L 127.0.0.1:15432:127.0.0.1:5432 admin@servidor.exemplo
```

No VPS da CloudPilot, onde o PostgreSQL roda em container rootless e não publica porta no host, o destino do túnel é o container `pg-tunnel` (`alpine/socat` publicado em `127.0.0.1:15432`), e o encaminhamento vai para `127.0.0.1:15432` do próprio VPS. O helper `scripts/ssh-tunnel-postgres.ps1` sobe/valida o túnel de forma idempotente e usa exatamente esse destino por padrão (`-RemotePort 15432`); rode-o com `pwsh -File scripts/ssh-tunnel-postgres.ps1`.

Depois configure a conexão (`cordis.patch.yml` do profile ou painel **Configurações → Plugins integrados → Banco de dados**):

```yaml
connections:
  - name: remoto
    engine: postgres
    host: 127.0.0.1
    port: 15432
    user: leitura
    password: '...'          # ou DSH_SQL_PASSWORD_REMOTO no ambiente do DSH
    database: app
    readOnly: true
    ssl: disable             # o tráfego já vai cifrado dentro do túnel SSH
```

Recomendações:

- Use um usuário de banco dedicado e somente leitura (`GRANT pg_read_all_data`, `ALTER ROLE ... SET default_transaction_read_only = on`) em vez da credencial da aplicação.
- O túnel é um processo do usuário: ele cai ao reiniciar a máquina. Rode o helper novamente (ou agende-o) antes de usar a conexão; se a porta estiver fechada, `sql_health` acusa a conexão como indisponível.
- Se o endpoint remoto mudar (container recriado), atualize o destino do encaminhamento e reinicie o túnel.

## Instalação no DSH

O plugin é distribuído como pacote npm e pode ser instalado no perfil **desktop** (aplicativo local) ou no
perfil **web** (DSH web) do DSH.

**Perfil desktop:**

```bash
dsh plugin --profile desktop add dsh-sql
```

**Perfil web:**

```bash
dsh plugin --profile web add dsh-sql
```

Pelo painel, o caminho equivalente é **Plugins → Adicionar plugin**, informando o nome do pacote. Depois de
instalar, **reinicie o DSH**: a composição do perfil é montada no boot.

Requisito do host: DSH `>=0.2.2-rc.3`.

### Versão do npm × versão deste repositório

O comando acima instala a **última versão publicada no npm**, que pode ser **anterior** ao código deste
repositório — confira `npm view dsh-sql version` e compare com a `version` do `package.json` deste pacote.
Para rodar exatamente o código daqui, instale a pasta local por `link:`, que cria um link simbólico para a
pasta e carrega o código de lá, sem recompilar e sem publicar:

```bash
dsh plugin --profile desktop add link:/caminho/absoluto/dsh-suite/packages/sql
dsh plugin --profile web    add link:/caminho/absoluto/dsh-suite/packages/sql
```

O guia completo da suíte (matriz de pacotes, instalação local, remoção, atualização e verificação) está em
[`docs/INSTALL.md`](https://github.com/efcunha/dsh-suite/blob/main/docs/INSTALL.md).

### Remoção

```bash
# Remover no perfil desktop
dsh plugin --profile desktop remove dsh-sql

# Remover no perfil web
dsh plugin --profile web remove dsh-sql
```

### Desenvolvimento

```bash
# Verificação de tipos, build e suíte de testes completa (inclui testes de integração reais com SQLite)
pnpm install
pnpm typecheck
pnpm test
```

## License

MIT
