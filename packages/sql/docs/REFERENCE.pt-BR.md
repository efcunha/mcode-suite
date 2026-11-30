> Referência completa do plugin SQL do MiniMax Code: parâmetros das ferramentas, campos de configuração, limites, mecânicas de segurança e catálogo de erros.

# SQL — referência
**Português (Brasil)** · [English](docs/REFERENCE.en.md)


[Português (Brasil)](./REFERENCE.pt-BR.md) · [English](./REFERENCE.en.md) · [Visão geral](../README.md) · [Guia de uso](USAGE.md)

## 1. Identificação do plugin

| Item | Valor |
| :--- | :--- |
| Nome do pacote | `mcode-sql` |
| Nome exibido | SQL |
| Manifesto | `.minimax-plugin/plugin.json` |
| Servidor MCP | `servers.mcp.json` → `mcode-sql`, tipo `stdio`, comando `node ./server.mjs` |
| Skill | `skills/sql/SKILL.md` |
| Código-fonte | `D:\Projetos\mcode-suite\packages\sql` |
| Instalado em | `C:\Users\ECUNHA\.minimax\plugins\mcode-sql` |

O servidor MCP expõe seis ferramentas. Somente a `sql_exec` recebe o parâmetro extra `confirm`, porque é a única sujeita ao gate de aprovação.

## 2. Variáveis de ambiente

| Variável | Efeito |
| :--- | :--- |
| `MCODESUITE_SQL_CONFIG` | Caminho do arquivo JSON de configuração; tem precedência sobre o caminho padrão |
| `MCODESUITE_HOME` | Pasta da configuração; o arquivo continua sendo `<MCODESUITE_HOME>/sql.json` (padrão: `~/.mcode-suite`) |
| `MCODESUITE_SQL_PASSWORD_<NOME>` | Senha da conexão <NOME> em maiúsculas, com tudo que não for letra ou número virado em `_` |

## 3. Campos de configuração

### 3.1 Globais

| Campo | Tipo | Padrão | Válido | Efeito |
| :--- | :--- | :--- | :--- | :--- |
| `connections` | array de objetos | uma conexão SQLite em memória (`default`, `:memory:`) | cada item precisa de `name` e `engine` | Define as conexões do plugin |
| `maxRows` | inteiro | `1000` | > 0; limitado a 10000 | Limite de linhas de toda consulta somente leitura |
| `queryTimeoutMs` | número | `60000` | > 0; ajustado para 5000–600000 | Tempo limite de cada `sql_query` |
| `execTimeoutMs` | número | `120000` | > 0; ajustado para 5000–600000 | Tempo limite de cada `sql_exec` |
| `readOnly` | booleano | `false` | true/false | `true` desabilita o `sql_exec` em todas as conexões |
| `writeApproval` | booleano | `true` | true/false | `false` desliga a aprovação de escrita |
| `redactColumns` | booleano ou array de strings | `false` | true/false ou array não vazio | Mascaramento de colunas sensíveis |

### 3.2 Conexão

| Campo | Tipo | Padrão | Válido | Efeito |
| :--- | :--- | :--- | :--- | :--- |
| `name` | string | — | não vazio, único sem diferenciar caixa | Identifica a conexão nas ferramentas |
| `engine` | string | — | `sqlite`, `mysql`, `postgres` | Motor do banco |
| `url` | string | — | `postgres://`, `postgresql://`, `mysql://`, `sqlite:`, `file:` | URI de conexão; aceita `?sslmode=` e `?ssl=` |
| `host` | string | `localhost` | — | Servidor (MySQL/PostgreSQL) |
| `port` | número | `5432` / `3306` | inteiro de 1 a 65535 | Porta (MySQL/PostgreSQL) |
| `user` | string | `` | — | Usuário (MySQL/PostgreSQL) |
| `password` | string | `` | — | Senha; prefira a variável de ambiente |
| `database` | string | — | não vazio, obrigatório em MySQL/PostgreSQL | Banco de dados |
| `file` | string | `:memory:` | caminho existente ou `:memory:` | Arquivo do SQLite |
| `readOnly` | booleano | `false` | true/false | Bloqueia o `sql_exec` só nesta conexão |
| `ssl` | boolean, string ou objeto | — | `true`/`false`, `disable`, `allow`, `prefer`, `require`, `verify-ca`, `verify-full`, `{ rejectUnauthorized, ca }` | TLS (MySQL/PostgreSQL) |

Precedência de valores quando o mesmo campo aparece em dois lugares: campo explícito > `url`. A senha é a exceção: `password` > senha da `url` > variável de ambiente.

### 3.3 Exemplos

Ambiente CloudPilot:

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

Exemplo genérico:

```json
{
  "connections": [
    { "name": "local", "engine": "sqlite", "file": "C:/data/app.db" },
    {
      "name": "prod",
      "engine": "postgres",
      "host": "db.internal",
      "port": 5432,
      "user": "readonly",
      "database": "app",
      "readOnly": true,
      "ssl": "require"
    },
    { "name": "legacy", "engine": "mysql", "url": "mysql://root@127.0.0.1:3306/legacy" }
  ],
  "maxRows": 1000,
  "queryTimeoutMs": 60000,
  "execTimeoutMs": 120000,
  "readOnly": false,
  "writeApproval": true,
  "redactColumns": false
}
```

## 4. Ferramentas

### 4.1 Quadro-resumo

| Ferramenta | Confirmação | Tempo limite | Entrada principal |
| :--- | :--- | :--- | :--- |
| `sql_list` | não | 30 s | — |
| `sql_health` | não | 30 s | — |
| `sql_schema` | não | 30 s | `table` / `tables` / `schema` / `pattern` |
| `sql_stats` | não | 30 s | `connection` |
| `sql_query` | não | `queryTimeoutMs` | `sql` |
| `sql_exec` | **sim** (`confirm`) | `execTimeoutMs` | `sql` |

### 4.2 `sql_list`

Lista as conexões configuradas e testa a conectividade em paralelo, com `SELECT 1`. Por conexão devolve: nome, motor, destino (`file` ou `host:port/database`), `readOnly`, `ssl` e o resultado do teste (`ok` ou `error`). Sem configuração, devolve também `implicitMemoryDefault: true`.

Sem parâmetros.

```json
{ "name": "sql_list", "arguments": {} }
```

### 4.3 `sql_health`

Autoteste: testa cada conexão em paralelo e resume a política em vigor — `readOnly`, `writeApproval` (com `writeApprovalDetail`), `maxRows`, `queryTimeoutMs`, `execTimeoutMs`, `redactColumns` e `redactPatternCount`. Os erros trazem uma orientação de próximo passo.

Sem parâmetros.

```json
{ "name": "sql_health", "arguments": {} }
```

### 4.4 `sql_schema`

| Parâmetro | Tipo | Opcional | Descrição |
| :--- | :--- | :--- | :--- |
| `table` | string | sim | Uma tabela; aceita `schema.table`; sem ele, lista as tabelas |
| `tables` | array de strings | sim | Até 20 tabelas em paralelo; `table` tem prioridade |
| `connection` | string | sim | Nome da conexão; padrão: a primeira configurada |
| `schema` | string | sim | Filtra a lista por esquema (PostgreSQL) |
| `pattern` | string | sim | Filtro por nome: substring sem diferenciar caixa ou curinga `*` |

Com `table`: colunas (nome, tipo, nulo/não nulo, chave primária, valor padrão, valores de `enum` do PostgreSQL e comentário), índices e chaves estrangeiras.

```json
{ "name": "sql_schema", "arguments": { "connection": "cloudpilot", "table": "public.orders" } }
```

```json
{
  "name": "sql_schema",
  "arguments": { "connection": "cloudpilot", "tables": ["orders", "users", "subscriptions"] }
}
```

### 4.5 `sql_stats`

| Parâmetro | Tipo | Opcional | Descrição |
| :--- | :--- | :--- | :--- |
| `connection` | string | sim | Nome da conexão; padrão: a primeira configurada |

Devolve, por tabela, o nome, a contagem de linhas (marcada como aproximada quando o banco só permite estimar) e o espaço ocupado, além do volume total do banco.

```json
{ "name": "sql_stats", "arguments": { "connection": "cloudpilot" } }
```

### 4.6 `sql_query`

| Parâmetro | Tipo | Opcional | Descrição |
| :--- | :--- | :--- | :--- |
| `sql` | string | **não** | Instrução SQL somente leitura, única |
| `connection` | string | sim | Nome da conexão; padrão: a primeira configurada |
| `limit` | inteiro | sim | Máximo de linhas desta consulta (>= 1; nunca acima de `maxRows`) |
| `params` | array | sim | Valores de vínculo: `?` no SQLite/MySQL, `$1`/`$2` no PostgreSQL |
| `format` | string | sim | `table` (padrão), `markdown`, `csv` ou `json` |

Instruções aceitas: `SELECT`, `WITH`, `PRAGMA`, `SHOW`, `DESCRIBE`, `EXPLAIN`.

Resposta: `columns`, `rows`, `rowCount`, `truncated`, `maxRows`, `durationMs`, `redactedColumns`, `format` e, nos formatos não tabuais, `formatted`.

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

### 4.7 `sql_exec`

| Parâmetro | Tipo | Opcional | Descrição |
| :--- | :--- | :--- | :--- |
| `sql` | string | **não** | Instrução de escrita ou DDL; aceita script de várias instruções |
| `connection` | string | sim | Nome da conexão; padrão: a primeira configurada |
| `params` | array | sim | Valores de vínculo da instrução parametrizada |
| `confirm` | boolean | sim | `true` executa; sem ele, o plugin devolve o cartão de aprovação |

Aceita `INSERT`, `UPDATE`, `DELETE`, `CREATE`, `ALTER`, `DROP` e afins. Resposta: `changes` (linhas afetadas), `connection`, `readOnly` e `durationMs`.

Primeira chamada — **não executa**, devolve o cartão de aprovação:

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

## 5. Limites e padrões

| Item | Valor |
| :--- | :--- |
| Limite de linhas padrão | 1000 |
| Limite de linhas máximo | 10000 |
| `limit` por consulta | >= 1 e nunca acima de `maxRows` |
| Tempo limite padrão de consulta | 60 s (5000–600000 ms) |
| Tempo limite padrão de escrita | 120 s (5000–600000 ms) |
| Porta padrão PostgreSQL / MySQL | 5432 / 3306 |
| Host padrão | `localhost` |
| Banco SQLite padrão | `:memory:` |
| Formatos de saída | `table`, `markdown`, `csv`, `json` |
| Marcador de coluna mascarada | `[REDACTED]` (`NULL` é preservado) |
| Marcadores de risco no cartão | `DROP`, `TRUNCATE`, `DELETE`/`UPDATE` sem `WHERE` |

## 6. Mecânicas de segurança e execução

- **Validação léxica por motor**: o `sql_query` recusa múltiplas instruções, `CTE` que modifica dados, `SELECT INTO`, `FOR UPDATE`/`FOR SHARE` e `PRAGMA` fora da lista permitida.
- **Somente leitura no motor**: o SQLite aplica `PRAGMA query_only = ON` em cada consulta; MySQL e PostgreSQL executam cada leitura em uma transação `READ ONLY` independente, com rollback em seguida. No PostgreSQL, consultas limitadas e sem parâmetros usam `NO SCROLL CURSOR` e devolvem a conexão ao pool com segurança.
- **Tempo limite e cancelamento**: o `queryTimeoutMs`/`execTimeoutMs` é respeitado e propagado ao servidor (no PostgreSQL, `statement_timeout`; no MySQL, o timeout do driver). Ao abortar, o plugin ainda tenta cancelar a consulta no servidor (`KILL QUERY` / `pg_cancel_backend`) e descarta a conexão dedicada.
- **SQLite isolado**: a consulta roda em um processo separado, então uma consulta longa não bloqueia o agente; em caso de tempo limite ou cancelamento, o processo do banco é encerrado.
- **Mascaramento**: `redactColumns: true` ativa 12 regras internas (substring sem diferenciar caixa). Um array define padrões próprios: substring ou expressão regular `/padrão/` ou `/padrão/flags`, com as flags `i` e `u`. As células não nulas que casam viram `[REDACTED]` antes da renderização, em todos os formatos.
- **Aprovação de escrita**: o `sql_exec` passa pelo gate; o cartão mostra a conexão de destino, os parâmetros vinculados (`$1=...` no PostgreSQL, `[1]=...` no SQLite/MySQL), as instruções separadas por tipo e os avisos de risco. O parâmetro `confirm` só existe na `sql_exec`.
- **Trava de escrita**: `readOnly: true` global ou por conexão recusa o `sql_exec` na hora, sem passar pelo gate.
- **Segredos fora do código**: a configuração vive no arquivo do usuário e a senha na variável de ambiente; o cartão de aprovação e a listagem de conexões nunca exibem a senha.

## 7. Catálogo de erros

| Erro | Causa | Ação |
| :--- | :--- | :--- |
| `Não há nenhuma conexão de banco de dados chamada ...` | Nome de conexão inexistente | Rode `sql_list` e use o nome correto |
| `A configuração global atual tem readOnly=true e o sql_exec está desabilitado.` | `readOnly: true` global | Ajuste o arquivo e reinicie o servidor |
| `A conexão ... tem bloqueio de escrita por conexão (readOnly=true) ...` | `readOnly: true` na conexão | Ajuste a conexão e reinicie o servidor |
| `Falha de autenticação: confira user e password ...` | Credenciais inválidas | Confira `user` e `MCODESUITE_SQL_PASSWORD_<NOME>` |
| `ECONNREFUSED` / `ETIMEDOUT` | Banco parado, porta errada ou túnel SSH fechado | Confira host/porta; no CloudPilot, rode o script do túnel |
| `Unknown database` / `database "…" does not exist` | `database` errado | Confira o campo `database` |
| `SQLITE_CANTOPEN` | Arquivo do SQLite ausente ou sem permissão | Confira caminho e permissões |
| `no such table` / `relation "…" does not exist` | Nome ou esquema incompatível | Rode `sql_schema` sem `table` para ver os nomes reais |
| `O parâmetro params deve ser um array ...` | `params` fora do formato | Envie um array na ordem dos marcadores |
| `maxRows deve ser um inteiro maior que 0.` | `maxRows` inválido | Use um inteiro positivo |
| `Configuração ssl inválida na conexão ...` | `ssl` fora dos modos aceitos | Use um modo da lista ou `{ rejectUnauthorized, ca }` |

## 8. Sequência recomendada

`sql_health` → `sql_list` → `sql_schema` → `sql_query` → (`sql_exec` com confirmação, quando necessário).

## 9. Documentação relacionada

- [Visão geral](../README.md) · [Guia de uso](USAGE.md) · [Skill do plugin](../plugin/skills/sql/SKILL.md) · [Notas de versão](../CHANGELOG.md)
- Suíte: `D:\Projetos\mcode-suite\README.md`

## License

[MIT](../LICENSE)
