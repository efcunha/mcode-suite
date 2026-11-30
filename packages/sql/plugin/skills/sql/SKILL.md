---
name: sql
description: Use para trabalhar com bancos de dados SQLite, MySQL e PostgreSQL - listar conexões e tabelas, inspecionar schema, consultar dados com SQL somente leitura e executar escritas com confirmacao do usuario. Carregue quando o pedido envolver consultar registros, tabelas, colunas, indices ou volumen de um banco de dados.
---

# Banco de dados (SQL)

Ferramentas de engenharia para MySQL, PostgreSQL e SQLite. As consultas do dia a dia sao
somente leitura; gravacoes exigem confirmacao explicita do usuario.

## 1. Configure as conexoes (uma vez)

A configuracao e' um arquivo JSON **fora do repositorio**, lido pelo servidor MCP:

- `~/.mcode-suite/sql.json` (padrao), ou
- `MCODESUITE_SQL_CONFIG=<caminho do JSON>` no ambiente do servidor.

Formato (todas as chaves sao opcionais):

```json
{
  "connections": [
    { "name": "local", "engine": "sqlite", "file": "C:/data/app.db" },
    { "name": "prod", "engine": "postgres", "host": "db.internal", "port": 5432,
      "user": "readonly", "database": "app", "readOnly": true, "ssl": "require" },
    { "name": "legacy", "engine": "mysql", "url": "mysql://root@127.0.0.1:3306/legacy" }
  ],
  "maxRows": 1000,
  "readOnly": false,
  "writeApproval": true,
  "queryTimeoutMs": 60000,
  "execTimeoutMs": 120000,
  "redactColumns": false
}
```

- `engine`: `sqlite` | `mysql` | `postgres`. No MySQL/PostgreSQL, `database` e' obrigatorio.
- `url` tambem e' aceito (`postgres://`, `mysql://`, `sqlite:`, `file:`, com `?sslmode=`/`?ssl=`); campos explicitos tem prioridade sobre a url.
- **Senha**: use a variavel de ambiente `MCODESUITE_SQL_PASSWORD_<NOME_DA_CONEXAO_EM_MAIUSCULAS>`
  (ex.: `MCODESUITE_SQL_PASSWORD_PROD`). Precedencia: campo `password` > senha dentro da `url` > variavel de ambiente.
  Nao deixe senha em arquivo do repositorio.
- `ssl`: `disable` | `allow` | `prefer` | `require` | `verify-ca` | `verify-full`, ou
  `{ "rejectUnauthorized": false, "ca": "<caminho ou PEM>" }`.

O plugin fala TCP direto com o banco. Se o PostgreSQL/MySQL so responde pelo servidor
(firewall ou container sem porta publicada), abra um tunel SSH e aponte a conexao para
`127.0.0.1:<porta-local>`.

No ambiente CloudPilot, o tunel do PostgreSQL ja existe: e aberto por
`D:\Projetos\Login-Cloud-Services.ps1` e escuta em `127.0.0.1:15432`, encaminhando para o
container `postgres` no VPS. A conexao `cloudpilot` da configuracao usa essa porta.

## 2. Escolha a ferramenta certa

| Ferramenta | Use para |
| :--- | :--- |
| `sql_list` | Ver as conexoes configuradas e testar a conectividade (`SELECT 1`) em paralelo. E' o primeiro passo quando voce nao sabe o nome da conexao. |
| `sql_schema` | Sem `table`/`tables`: lista as tabelas (filtros `schema` e `pattern`). Com `table`: colunas, tipos, chave primaria, valor padrao, indices e chaves estrangeiras. Com `tables`: ate 20 tabelas em paralelo. |
| `sql_stats` | Volume do banco: quantidade de tabelas, linhas e espaco ocupado por tabela. |
| `sql_query` | Consulta **somente leitura** (`SELECT` / `WITH` / `PRAGMA` / `SHOW` / `DESCRIBE` / `EXPLAIN`). Aceita `connection`, `limit`, `params` (`?` no SQLite/MySQL, `$1`/`$2` no PostgreSQL) e `format` (`table` | `markdown` | `csv` | `json`). |
| `sql_exec` | Gravacao e DDL (`INSERT` / `UPDATE` / `DELETE` / `CREATE` / `ALTER` / `DROP`). Aceita `connection` e `params`. **Exige confirmacao.** |
| `sql_health` | Autoteste: testa cada conexao e resume as protecoes (somente leitura, aprovacao de escrita, mascaramento, limite de linhas). Execute primeiro quando algo falhar. |

Procedimento recomendado para um banco desconhecido:
`sql_health` -> `sql_list` -> `sql_schema` -> `sql_query`.

## 3. Limite de linhas

- `maxRows` limita toda consulta somente leitura (padrao **1000**, maximo **10000**).
- `limit` restringe ainda mais uma consulta e nunca pode passar de `maxRows`.
- O resultado traz `rowCount` e `truncated` (`true` quando o limite foi atingido).
  Se `truncated` vier `true`, refine o filtro ou peca um `limit` maior antes de concluir.

## 4. Modo somente leitura

- `readOnly: true` global, ou por conexao, **nega** o `sql_exec` na hora (a operacao nao
  executa e a confirmacao nao muda nada).
- Leitura por `sql_query` continua liberada; `sql_health` sinaliza a configuracao.
- Use `readOnly: true` por conexao para replicas e um usuario dedicado somente leitura
  (`GRANT pg_read_all_data`) em vez da credencial da aplicacao.

## 5. Escritas: sempre com confirmacao

O `sql_exec` passa pelo gate de aprovacao. No MCP, a **primeira chamada nao executa nada**:
ela devolve o cartao de confirmacao (conexao de destino, parametros vinculados, instrucoes
separadas e avisos de risco como `DROP`, `TRUNCATE` e `DELETE`/`UPDATE` sem `WHERE`).

Procedimento:

1. Chame `sql_exec` normalmente.
2. Mostre ao usuario o texto devolvido e **peca a confirmacao**.
3. Somente depois da confirmacao do usuario, repita a **mesma** chamada com `confirm: true`.
4. Confirme o resultado com um `sql_query` se a mudanca precisa de verificacao.

Se a resposta for um bloqueio por `readOnly`, pare: e' a configuracao, nao a confirmacao.
Se o `sql_exec` for recusado por conexao inexistente, chame `sql_list` e use o nome correto.

## 6. Quando a configuracao falta

Sem arquivo de configuracao o servidor **sobe mesmo assim**, com uma conexao SQLite temporaria
em memoria chamada `default` (`:memory:`) - ela nao contem nenhum dado real.

- `sql_list` e `sql_health` avisam que voce esta no banco em memoria.
- Nao extraia conclusoes de negocio de um resultado vindo dessa conexao.
- Para usar um banco de verdade, peça ao usuario para criar `~/.mcode-suite/sql.json`
  (ou `MCODESUITE_SQL_CONFIG`) com as conexoes e reinicie o servidor MCP.
