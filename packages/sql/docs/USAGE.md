# Guia de uso do plugin SQL
**Português (Brasil)** · [English](docs/USAGE.en.md)


[Visão geral](../README.md) · [Referência completa](REFERENCE.pt-BR.md) · [Skill do plugin](../plugin/skills/sql/SKILL.md) · [Notas de versão](../CHANGELOG.md) · [English](USAGE.en.md)

Este guia cobre a instalação do plugin no **MiniMax Code**, o arquivo de configuração do usuário, o túnel até bancos remotos, o fluxo de aprovação das escritas e a referência das seis ferramentas.

## 1. Instalação no MiniMax Code

O plugin é um **plugin local**: um servidor MCP stdio (`mcode-sql`) e a Skill `sql`. Não existe publicação em registro; o pacote sai do build da suíte.

| | Caminho |
| :--- | :--- |
| Código-fonte | `D:\Projetos\mcode-suite\packages\sql` |
| Pacote instalado | `C:\Users\ECUNHA\.minimax\plugins\mcode-sql` |

Na raiz da suíte (`D:\Projetos\mcode-suite`):

```bash
npm install               # dependências da raiz (só na primeira vez)
npm run build             # empacota plugins/<pacote>/ (manifesto + server.mjs)
npm run install:plugins   # copia para C:\Users\ECUNHA\.minimax\plugins
```

**Para reinstalar depois de mexer no código:** rode `npm run build` e depois `npm run install:plugins`, na raiz da suíte. O build usa esbuild e gera um `server.mjs` autocontido, sem `node_modules` externo; o `install:plugins` reconstrói a pasta do plugin a partir de `plugins/mcode-sql`.

Depois de instalar, **inicie uma nova sessão do MiniMax Code**: os servidores MCP entram no catálogo de ferramentas da sessão seguinte.

### Verificação

```bash
node scripts/smoke-mcp.mjs sql         # empacota, sobe o servidor e faz initialize + tools/list
node scripts/verify-install.mjs sql     # sobe o pacote instalado como o Desktop faz
node scripts/validate-plugin.mjs sql    # confere o formato MiniMax Plugin V1
npm run typecheck                       # tsc do runtime e dos quatro pacotes
npm test                                # suíte herdada dos quatro plugins
```

## 2. Configuração

### 2.1 Onde fica o arquivo

A configuração é um JSON **do usuário, fora do repositório**. A ordem de resolução é:

| Ordem | Origem | Caminho |
| :-- | :--- | :--- |
| 1 | Variável de ambiente | `MCODESUITE_SQL_CONFIG=<caminho do JSON>` |
| 2 | Pasta de configuração | `~/.mcode-suite/sql.json` (ou `<MCODESUITE_HOME>/sql.json`, se `MCODESUITE_HOME` estiver definido) |

O arquivo é lido quando o servidor MCP sobe. **Alterar a configuração exige reiniciar o MiniMax Code.**

Se o arquivo não existir — ou for um JSON inválido — o servidor **sobe mesmo assim**, com uma conexão SQLite temporária em memória chamada `default` (`:memory:`). `sql_list` e `sql_health` avisam que você está no banco em memória; não tire conclusões de negócio de um resultado que venha dessa conexão.

### 2.2 Exemplo completo

```json
{
  "connections": [
    {
      "name": "local",
      "engine": "sqlite",
      "file": "C:/dados/app.db"
    },
    {
      "name": "prod",
      "engine": "postgres",
      "url": "postgres://readonly@db.internal:5432/app?sslmode=require",
      "readOnly": true
    },
    {
      "name": "legacy",
      "engine": "mysql",
      "host": "127.0.0.1",
      "port": 3306,
      "user": "root",
      "database": "legacy"
    }
  ],
  "maxRows": 1000,
  "queryTimeoutMs": 60000,
  "execTimeoutMs": 120000,
  "readOnly": false,
  "writeApproval": true,
  "redactColumns": false
}
```

### 2.3 Campos globais

| Campo | Tipo | Padrão | Faixa / efeito |
| :--- | :--- | :--- | :--- |
| `connections` | array | uma conexão SQLite em memória (`default`, `:memory:`) | Lista de conexões; sem ela, o plugin usa o banco em memória |
| `maxRows` | inteiro | `1000` | Deve ser > 0; é limitado a `10000` no máximo. Limita toda consulta somente leitura |
| `queryTimeoutMs` | número (ms) | `60000` | Deve ser > 0; é ajustado para a faixa de 5 s a 600 s |
| `execTimeoutMs` | número (ms) | `120000` | Deve ser > 0; é ajustado para a faixa de 5 s a 600 s |
| `readOnly` | booleano | `false` | `true` desabilita o `sql_exec` em todo o plugin |
| `writeApproval` | booleano | `true` | `false` desliga a aprovação de escrita (use com cuidado) |
| `redactColumns` | booleano ou array de strings | `false` | `true` ativa as regras internas de mascaramento; um array define os padrões |

### 2.4 Campos de conexão

| Campo | Tipo | Padrão | Observações |
| :--- | :--- | :--- | :--- |
| `name` | string | — | **Obrigatório**. Único, sem diferenciar maiúsculas de minúsculas. É o valor usado em `connection` nas ferramentas |
| `engine` | string | — | **Obrigatório**: `sqlite`, `mysql` ou `postgres` |
| `url` | string | — | `postgres://`, `postgresql://`, `mysql://`, `sqlite:` ou `file:`. Aceita `?sslmode=` e `?ssl=` |
| `host` | string | `localhost` | Só para `mysql`/`postgres` |
| `port` | número | `5432` (PostgreSQL) · `3306` (MySQL) | De 1 a 65535 |
| `user` | string | `` | Só para `mysql`/`postgres` |
| `password` | string | `` | Prefira a variável de ambiente (ver abaixo) |
| `database` | string | — | **Obrigatório** para `mysql`/`postgres`; o plugin recusa a conexão sem ele |
| `file` | string | `:memory:` | Só para `sqlite`; caminho do arquivo do banco |
| `readOnly` | booleano | `false` | `true` bloqueia o `sql_exec` **apenas nesta conexão** |
| `ssl` | boolean, string ou objeto | — | Só para `mysql`/`postgres`; ver `TLS e SSL` |

Quando o mesmo campo aparece na `url` e explicitamente, **o campo explícito prevalece** — exceto a senha, que segue a precedência da seção 2.6.

### 2.5 Exemplos

**Ambiente CloudPilot** (PostgreSQL no VPS, alcançado pelo túnel SSH em `127.0.0.1:15432`):

```json
{
  "connections": [
    {
      "name": "cloudpilot",
      "engine": "postgres",
      "host": "127.0.0.1",
      "port": 15432,
      "user": "cloudpilot",
      "database": "cloudpilot",
      "readOnly": true
    }
  ],
  "maxRows": 1000,
  "readOnly": true,
  "writeApproval": true
}
```

**SQLite local:**

```json
{
  "connections": [
    { "name": "local", "engine": "sqlite", "file": "D:/Projetos/app/data/app.db" }
  ]
}
```

**MySQL com senha no ambiente:**

```json
{
  "connections": [
    {
      "name": "mysql-dev",
      "engine": "mysql",
      "host": "127.0.0.1",
      "port": 3306,
      "user": "app",
      "database": "app"
    }
  ]
}
```

### 2.6 Senha

A senha **não vai para o repositório**. Cada conexão lê a senha de uma variável de ambiente própria:

```powershell
$env:MCODESUITE_SQL_PASSWORD_CLOUDPILOT = '<senha>'
```

O nome da variável é o da conexão em maiúsculas, com tudo que não for letra ou número virado em `_`:

| Conexão | Variável |
| :--- | :--- |
| `cloudpilot` | `MCODESUITE_SQL_PASSWORD_CLOUDPILOT` |
| `prod` | `MCODESUITE_SQL_PASSWORD_PROD` |
| `mysql-dev` | `MCODESUITE_SQL_PASSWORD_MYSQL_DEV` |

Precedência, do maior para o menor:

1. campo `password` da conexão;
2. senha embutida na `url` (`postgres://user:senha@host/banco`);
3. variável de ambiente `MCODESUITE_SQL_PASSWORD_<NOME>`.

A senha nunca aparece no cartão de aprovação, na listagem de conexões nem nos logs de erro.

### 2.7 TLS e SSL

O campo `ssl` aceita:

| Valor | Significado |
| :--- | :--- |
| `true` / `false` | Liga ou desliga o TLS |
| `"disable"` | Sem TLS (só em rede local confiável) |
| `"allow"` | TLS opcional |
| `"prefer"` | TLS se o servidor oferecer |
| `"require"` | TLS obrigatório, sem validar o certificado |
| `"verify-ca"` | TLS com validação da cadeia |
| `"verify-full"` | TLS com validação da cadeia e do nome do host |
| `{ "rejectUnauthorized": false }` | Aceita certificado autoassinado |
| `{ "ca": "<caminho ou PEM>" }` | Confia na CA informada |

A `url` aceita o mesmo conjunto por `?sslmode=` ou `?ssl=` (com `true`/`false`/`1`/`0`). Quando os dois existem, o campo `ssl` explícito prevalece. Para certificado autoassinado, use `{ "rejectUnauthorized": false }` ou informe um `ca` válido: um caminho inexistente falha com erro explícito.

### 2.8 Validação da configuração

A configuração é validada quando o servidor sobe. Erros comuns:

| Mensagem | Causa |
| :--- | :--- |
| `Cada conexão em connections precisa do campo name.` | Conexão sem `name` |
| `Nome de conexão duplicado: ...` | Dois nomes iguais, ignorando maiúsculas/minúsculas |
| `O engine da conexão ... deve ser sqlite / mysql / postgres.` | `engine` ausente ou inválido |
| `A conexão ... não tem o campo database.` | `mysql`/`postgres` sem `database` |
| `maxRows deve ser um inteiro maior que 0.` | `maxRows` zerado ou negativo |
| `Configuração ssl inválida na conexão ...` | `ssl` fora dos modos aceitos, ou objeto com campo desconhecido |
| `redactColumns deve ser um booleano ou um array de strings não vazias.` | `redactColumns` com tipo inválido |

Uma configuração inválida **não derruba o servidor**: o erro é reportado e o plugin sobe sem configuração.

## 3. Bancos remotos por túnel SSH

O plugin fala TCP direto com o banco; ele **não abre túnel SSH sozinho**. Se o PostgreSQL ou o MySQL só é alcançável pelo servidor (firewall, container sem porta publicada, `pg_hba` restrito), abra um encaminhamento de porta local e aponte a conexão para `127.0.0.1`.

### 3.1 Ambiente CloudPilot

O PostgreSQL da CloudPilot roda no VPS, dentro do container `postgres`, sem porta publicada no host. O túnel é aberto pelo script `D:\Projetos\Login-Cloud-Services.ps1`, que escuta em `127.0.0.1:15432` e encaminha para o container.

```powershell
pwsh -File D:\Projetos\Login-Cloud-Services.ps1
```

A conexão correspondente:

```json
{
  "connections": [
    {
      "name": "cloudpilot",
      "engine": "postgres",
      "host": "127.0.0.1",
      "port": 15432,
      "user": "cloudpilot",
      "database": "cloudpilot",
      "readOnly": true
    }
  ]
}
```

**Se o túnel não estiver de pé, a conexão falha com `ECONNREFUSED`.** Rode o script antes de usar as ferramentas: ele é idempotente e, se a porta já estiver aberta, apenas informa que o túnel está ativo.

### 3.2 Qualquer outro servidor

Exemplo com OpenSSH no Windows, encaminhando a porta 15432 local para o PostgreSQL do servidor:

```powershell
ssh -i $env:USERPROFILE\.ssh\id_ed25519_contabo -N `
  -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 `
  -L 127.0.0.1:15432:127.0.0.1:5432 admin@servidor.exemplo
```

E a conexão:

```json
{
  "connections": [
    {
      "name": "remoto",
      "engine": "postgres",
      "host": "127.0.0.1",
      "port": 15432,
      "user": "leitura",
      "database": "app",
      "readOnly": true,
      "ssl": "disable"
    }
  ]
}
```

O `"ssl": "disable"` é adequado aqui porque o tráfego já vai cifrado dentro do túnel SSH.

Recomendações:

- Use um usuário de banco dedicado e somente leitura (`GRANT pg_read_all_data`, `ALTER ROLE ... SET default_transaction_read_only = on`) em vez da credencial da aplicação.
- O túnel é um processo do usuário: ele cai ao reiniciar a máquina. Rode o script novamente (ou agende-o) antes de usar a conexão.
- Se o endpoint remoto mudar (container recriado), atualize o destino do encaminhamento e reinicie o túnel.

## 4. Escritas: sempre com confirmação

O `sql_exec` (gravação e DDL) passa pelo gate de aprovação. No MCP, o parâmetro booleano `confirm` aparece apenas nessa ferramenta.

1. Chame `sql_exec` normalmente.
2. A **primeira chamada não executa nada**: a resposta é o cartão de aprovação, com a conexão de destino, os parâmetros vinculados, as instruções separadas e os avisos de risco.
3. Mostre o cartão ao usuário e **peça a confirmação**.
4. Só depois da confirmação, repita a **mesma** chamada com `confirm: true`.
5. Se a mudança precisa de verificação, confira com um `sql_query`.

A resposta da primeira chamada começa assim:

```text
CONFIRMACAO NECESSARIA — a operacao exige aprovacao do usuario.
```

O cartão traz:

- a **conexão de destino** (nome, motor e endereço, nunca a senha);
- os **parâmetros vinculados** (`$1=...` no PostgreSQL, `[1]=...` no SQLite/MySQL);
- as **instruções separadas**, conforme o léxico do motor de destino, com a contagem por tipo;
- os **avisos de risco** (`⚠️`): `DROP`, `TRUNCATE` e `DELETE`/`UPDATE` sem `WHERE`.

### 4.1 Modo somente leitura

- `readOnly: true` **global** desabilita o `sql_exec` em todas as conexões.
- `readOnly: true` **na conexão** desabilita o `sql_exec` só nela.
- Nos dois casos a recusa é imediata e a confirmação não muda nada: é configuração, não aprovação.
- A leitura por `sql_query` continua liberada, e o `sql_health` sinaliza o estado.

Para um fluxo só de consulta, prefira `readOnly: true` global a depender do gate de aprovação.

## 5. Limite de linhas, tempo limite e mascaramento

### 5.1 Limite de linhas

- `maxRows` limita toda consulta somente leitura: **padrão 1000**, **máximo 10000**.
- `limit` restringe ainda mais uma consulta e nunca pode passar de `maxRows`.
- O resultado traz `rowCount` e `truncated` (`true` quando o limite foi atingido).
- Se `truncated` vier `true`, refine o filtro (`WHERE`) ou peça um `limit` maior antes de concluir.

### 5.2 Tempo limite

- `queryTimeoutMs` (padrão 60 s) vale para o `sql_query`.
- `execTimeoutMs` (padrão 120 s) vale para o `sql_exec`.
- No PostgreSQL e no MySQL o tempo limite também é enviado ao servidor; no SQLite a consulta roda em processo separado, então uma consulta longa não trava o agente.

### 5.3 Mascaramento de colunas sensíveis

- `redactColumns: true` ativa 12 regras internas de correspondência por substring, sem diferenciar maiúsculas de minúsculas: `password`, `passwd`, `pwd`, `secret`, `token`, `api_key`, `apikey`, `access_key`, `private_key`, `credential`, `auth_key`, `session_key`.
- `redactColumns: ["phone", "/^card_/i"]` define os seus padrões: substring sem diferenciar maiúsculas/minúsculas, ou expressão regular `/padrão/` ou `/padrão/flags` (só as flags `i` e `u`).
- As células **não nulas** que casam são substituídas por `[REDACTED]` antes da renderização, em todos os formatos (`table`, `markdown`, `csv`, `json`). `NULL` é preservado.
- O resultado traz `redactedColumns` com as colunas atingidas, e o `sql_health` informa se o mascaramento está ativo.

## 6. Referência das ferramentas

### 6.1 Quadro geral

| Ferramenta | O que faz | Confirmação | Tempo limite |
| :--- | :--- | :--- | :--- |
| `sql_list` | Lista as conexões e testa cada uma com `SELECT 1`, em paralelo | não | 30 s |
| `sql_health` | Testa as conexões e resume a configuração de segurança | não | 30 s |
| `sql_schema` | Lista tabelas ou inspeciona colunas, índices e chaves estrangeiras | não | 30 s |
| `sql_stats` | Quantidade de tabelas, de linhas e espaço ocupado | não | 30 s |
| `sql_query` | Consulta somente leitura com limite, parâmetros e formato | não | `queryTimeoutMs` |
| `sql_exec` | Gravação e DDL | **sim** | `execTimeoutMs` |

### 6.2 `sql_list`

Sem parâmetros. Devolve, por conexão: `name`, `engine`, destino (`file` ou `host:port/database`), `readOnly`, `ssl` e o resultado do teste (`ok` ou `error`). Quando não há configuração, acrescenta `implicitMemoryDefault: true`.

```json
{ "name": "sql_list", "arguments": {} }
```

### 6.3 `sql_health`

Sem parâmetros. Devolve `ok`, o estado de cada conexão e o resumo da política: `readOnly`, `writeApproval` (e `writeApprovalDetail`), `maxRows`, `queryTimeoutMs`, `execTimeoutMs`, `redactColumns` e `redactPatternCount`.

```json
{ "name": "sql_health", "arguments": {} }
```

É a primeira chamada a fazer quando algo falha: cada erro vem com uma orientação de próximo passo.

### 6.4 `sql_schema`

| Parâmetro | Tipo | Opcional | O que faz |
| :--- | :--- | :--- | :--- |
| `table` | string | sim | Uma tabela; aceita `schema.table`. Sem ele, lista as tabelas |
| `tables` | array de strings | sim | Até 20 tabelas em paralelo; `table` tem prioridade |
| `connection` | string | sim | Nome da conexão; padrão: a primeira configurada |
| `schema` | string | sim | Filtra a lista por esquema (PostgreSQL) |
| `pattern` | string | sim | Filtro por nome: substring sem diferenciar maiúsculas/minúsculas ou curinga `*` |

Com `table`, a resposta traz as colunas (nome, tipo, nulo/não nulo, chave primária, valor padrão, valores de `enum` do PostgreSQL e comentário), os índices e as chaves estrangeiras. Com `tables`, o mesmo para até 20 tabelas.

```json
{ "name": "sql_schema", "arguments": { "connection": "cloudpilot", "pattern": "order*" } }
```

```json
{
  "name": "sql_schema",
  "arguments": { "connection": "cloudpilot", "tables": ["orders", "users"] }
}
```

### 6.5 `sql_stats`

| Parâmetro | Tipo | Opcional | O que faz |
| :--- | :--- | :--- | :--- |
| `connection` | string | sim | Nome da conexão; padrão: a primeira configurada |

Devolve, por tabela, o nome, a contagem de linhas (aproximada quando o banco só permite estimar) e o espaço ocupado, além do volume total do banco.

```json
{ "name": "sql_stats", "arguments": { "connection": "cloudpilot" } }
```

### 6.6 `sql_query`

| Parâmetro | Tipo | Opcional | O que faz |
| :--- | :--- | :--- | :--- |
| `sql` | string | **não** | Instrução SQL somente leitura |
| `connection` | string | sim | Nome da conexão; padrão: a primeira configurada |
| `limit` | inteiro | sim | Máximo de linhas desta consulta (>= 1, nunca acima de `maxRows`) |
| `params` | array | sim | Valores de vínculo (`?` no SQLite/MySQL, `$1`/`$2` no PostgreSQL) |
| `format` | string | sim | `table` (padrão), `markdown`, `csv` ou `json` |

Instruções aceitas: `SELECT`, `WITH`, `PRAGMA`, `SHOW`, `DESCRIBE` e `EXPLAIN`. A validação recusa múltiplas instruções, `CTE` que modifica dados, `SELECT INTO`, `FOR UPDATE`/`FOR SHARE` e `PRAGMA` fora da lista permitida. No MySQL e no PostgreSQL, cada consulta roda em uma transação somente leitura independente com rollback.

A resposta traz `columns`, `rows`, `rowCount`, `truncated`, `maxRows`, `durationMs` e `redactedColumns`. Nos formatos `markdown`, `csv` e `json`, o texto também vem em `formatted`.

```json
{
  "name": "sql_query",
  "arguments": {
    "connection": "cloudpilot",
    "sql": "SELECT id, status, total FROM orders WHERE status = $1 ORDER BY created_at DESC",
    "params": ["paid"],
    "limit": 200,
    "format": "markdown"
  }
}
```

### 6.7 `sql_exec`

| Parâmetro | Tipo | Opcional | O que faz |
| :--- | :--- | :--- | :--- |
| `sql` | string | **não** | Instrução de escrita ou DDL (aceita script de várias instruções) |
| `connection` | string | sim | Nome da conexão; padrão: a primeira configurada |
| `params` | array | sim | Valores de vínculo da instrução parametrizada |
| `confirm` | boolean | sim | `true` executa a escrita; sem ele, o plugin devolve o cartão de aprovação |

Aceita `INSERT`, `UPDATE`, `DELETE`, `CREATE`, `ALTER`, `DROP` e afins. Devolve `changes` (linhas afetadas), `connection` e `durationMs`.

Primeira chamada, que **não executa**:

```json
{
  "name": "sql_exec",
  "arguments": {
    "connection": "cloudpilot",
    "sql": "UPDATE orders SET status = $1 WHERE id = $2",
    "params": ["paid", 42]
  }
}
```

Depois da confirmação do usuário, a mesma chamada com `confirm`:

```json
{
  "name": "sql_exec",
  "arguments": {
    "connection": "cloudpilot",
    "sql": "UPDATE orders SET status = $1 WHERE id = $2",
    "params": ["paid", 42],
    "confirm": true
  }
}
```

## 7. Como falar com o agente

- **Explorar um banco desconhecido**
  > Verifique a saúde de todas as conexões de banco de dados e depois veja quais tabelas existem na conexão `cloudpilot` e quantas linhas cada uma tem, aproximadamente.
- **Consulta em linguagem natural (para não adivinhar nomes de coluna)**
  > Primeiro leia a estrutura das tabelas `users` e `subscriptions` para confirmar os nomes das colunas; depois descubra quantos usuários entraram nos últimos 30 dias, agrupados por plano.
- **Exportar em CSV ou JSON**
  > Use uma consulta somente leitura para buscar os 50 registros de falha mais recentes da tabela `failed_jobs` e me devolva no formato `csv`.
- **Correção de dados segura, com verificação antes e depois**
  > Primeiro consulte o valor e o status atuais do pedido `ORD-2026-09` na tabela `orders` para eu conferir; se estiver tudo certo, envie a instrução de atualização para minha aprovação e, após executar, consulte de novo para validar.

Procedimento recomendado para um banco desconhecido:
`sql_health` → `sql_list` → `sql_schema` → `sql_query`.

## 8. Diagnóstico

| Sintoma | Causa comum | Correção em um passo |
| :--- | :--- | :--- |
| Só aparece `default (sqlite @ :memory:)` e nenhuma tabela | Nenhum banco externo foi configurado | Crie `~/.mcode-suite/sql.json` com `connections`, reinicie o MiniMax Code e rode `sql_list` |
| `ECONNREFUSED` / `ETIMEDOUT` | Banco não iniciado, `host`/`port` errados, firewall ou túnel fechado | Confira host e porta; no CloudPilot, rode `D:\Projetos\Login-Cloud-Services.ps1` |
| Falha na negociação TLS/SSL (`self-signed`, `certificate`, `no encryption`) | O banco exige TLS, o certificado autoassinado não passou ou o caminho de `ssl.ca` não existe | Configure `ssl` ou `?sslmode=`; use `{ "rejectUnauthorized": false }` ou um `ca` existente; `"disable"` só em rede local confiável |
| `Access denied` / `password authentication failed` | Usuário ou senha incorretos | Confira `user` e a variável `MCODESUITE_SQL_PASSWORD_<NOME>` |
| `Unknown database` / `database "…" does not exist` | `database` digitado errado ou banco não criado | Confira o campo `database` da conexão |
| `SQLITE_CANTOPEN` | O caminho do SQLite não existe ou o processo não tem permissão | Confira o caminho e as permissões do diretório |
| `no such table` / `relation "…" does not exist` | Maiúsculas/minúsculas ou esquema incompatível | Rode `sql_schema` sem `table`/`tables` (combine com `schema`/`pattern`) para obter os nomes reais |
| `sql_exec` recusado por `readOnly` | `readOnly: true` global ou na conexão | Ajuste o arquivo de configuração e reinicie o servidor; é configuração, não aprovação |
| A escrita informa "0 linhas afetadas" | O `WHERE` não casou, ou é DDL / script | Reconfirme os registros de destino com `sql_query` |
| O `sql_exec` devolve "CONFIRMACAO NECESSARIA" e nada acontece | A confirmação do usuário não chegou ao agente | Mostre o cartão ao usuário e, se ele confirmar, repita a mesma chamada com `confirm: true` |

## 9. Regras de segurança na prática

- Nenhuma credencial vai para o repositório: a configuração fica em `~/.mcode-suite/sql.json` e a senha, na variável de ambiente.
- Use `readOnly: true` para réplicas e um usuário de banco dedicado somente leitura, em vez da credencial da aplicação.
- Ative `redactColumns` quando o resultado puder conter segredos.
- Mantenha `maxRows` baixo por padrão: ele é o que impede uma consulta de arrastar o banco inteiro para a conversa.
- Escreva sempre por `sql_exec`, com parâmetros vinculados (`params`) em vez de concatenar valores na instrução.
- Peça a confirmação do usuário **antes** de repetir a chamada com `confirm: true`.

## 10. Desenvolvimento

O pacote herda o código e os testes da suíte. Para mexer no plugin:

```bash
# na raiz da suíte
npm run typecheck          # tsc do runtime e dos quatro pacotes
npm test                   # suíte dos quatro plugins
npm run build              # empacota os plugins
npm run install:plugins    # reinstala em C:\Users\ECUNHA\.minimax\plugins
```

Dentro de `packages/sql`:

```bash
npm run build           # tsc do pacote
npm test                # build + node --test
```

Depois de qualquer mudança no código, **reinstale** (`npm run build` + `npm run install:plugins`) e inicie uma nova sessão do MiniMax Code, para que o servidor MCP suba com o código novo.

## License

[MIT](../LICENSE)
