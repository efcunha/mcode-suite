**Português (Brasil)** · [English](README.en.md)

<p align="center">
  <img src="assets/cover.png" alt="Capa do plugin SQL" width="720">
</p>


# SQL

> **Inspecione o esquema antes de responder, com consultas somente leitura limitadas e escritas aprovadas uma a uma.**

Plugin de banco de dados para o **MiniMax Code**, com suporte a SQLite, MySQL e PostgreSQL. Ele expõe seis ferramentas MCP — `sql_list`, `sql_health`, `sql_schema`, `sql_stats`, `sql_query` e `sql_exec` — para listar conexões, inspecionar o esquema, consultar dados com limite de linhas e executar gravações com aprovação explícita do usuário.

**[Recursos](#recursos) · [Ferramentas](#ferramentas-do-sql) · [Instalação](#instalação-no-minimax-code) · [Configuração](#configuração) · [Comece em 3 passos](#comece-em-3-passos) · [Guia de uso](docs/USAGE.md) · [Referência](docs/REFERENCE.pt-BR.md)**
<p align="center">
  <picture>
    <source media="(max-width: 700px) and (prefers-color-scheme: dark)" srcset="docs/assets/intro/workflow-ptbr-mobile-dark.svg">
    <source media="(max-width: 700px)" srcset="docs/assets/intro/workflow-ptbr-mobile-light.svg">
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/intro/workflow-ptbr-dark.svg">
    <img alt="Fluxo de uso do plugin SQL" src="docs/assets/intro/workflow-ptbr-light.svg" width="1200">
  </picture>
</p>



## Recursos

| Módulo | Principais capacidades |
| :--- | :--- |
| **Multi-motor e TLS para nuvem** | SQLite, MySQL e PostgreSQL por campos avulsos ou por URI `url` (com `?sslmode=` e todos os modos de `ssl`); a senha vem do ambiente, por `MCODESUITE_SQL_PASSWORD_<NOME>` |
| **Descoberta de esquema em lote** | Liste tabelas por `schema`/`pattern`; inspecione até 20 tabelas em paralelo para ver colunas, valores padrão, índices e chaves estrangeiras |
| **Somente leitura no nível do motor** | O `sql_query` aplica `PRAGMA query_only` no SQLite e transações `READ ONLY` no MySQL/PostgreSQL, com limite de linhas e tempo limite no servidor |
| **Mascaramento e trava de escrita** | Trave a escrita globalmente ou por conexão via `readOnly` e masque colunas sensíveis via `redactColumns` (`[REDACTED]`) |
| **Escrita sob aprovação** | O `sql_exec` mostra destino, parâmetros vinculados e avisos de risco (`⚠️`) antes de executar, e só grava depois da confirmação do usuário |

## Ferramentas do SQL

| Ferramenta | O que faz | Confirmação |
| :--- | :--- | :--- |
| `sql_list` | Lista as conexões configuradas, testa cada uma com `SELECT 1` e mostra as etiquetas de somente leitura e SSL | não |
| `sql_health` | Testa todas as conexões em paralelo e resume a configuração de segurança em vigor | não |
| `sql_schema` | Lista tabelas por `schema`/`pattern` e inspeciona colunas, valores padrão, índices e chaves estrangeiras | não |
| `sql_stats` | Mostra a quantidade de tabelas e de linhas e o espaço ocupado por tabela | não |
| `sql_query` | Consulta somente leitura com `limit`, `params` e `format` (`table` / `markdown` / `csv` / `json`) | não |
| `sql_exec` | Escrita e DDL, com `params` opcionais ou scripts de várias instruções | **sim** |

## Instalação no MiniMax Code

O plugin é um **plugin local do MiniMax Code**: um servidor MCP stdio (`mcode-sql`) e a Skill `sql`. Não há publicação em registro — o pacote é gerado pelo build da suíte e copiado para a pasta de plugins do Desktop.

| | Caminho |
| :--- | :--- |
| Código-fonte | `D:\Projetos\mcode-suite\packages\sql` |
| Pacote instalado | `C:\Users\ECUNHA\.minimax\plugins\mcode-sql` |

### Instalar a partir do código

Na raiz da suíte (`D:\Projetos\mcode-suite`):

```bash
npm install               # dependências da raiz (só na primeira vez)
npm run build             # empacota plugins/<pacote>/ (manifesto + server.mjs)
npm run install:plugins   # copia para C:\Users\ECUNHA\.minimax\plugins
```

`npm run install:plugins` executa `scripts/install-plugins.ps1`: reconstrói `C:\Users\ECUNHA\.minimax\plugins\mcode-sql` a partir de `plugins/mcode-sql`, que é a saída de `npm run build`. O build usa esbuild e gera um `server.mjs` autocontido, sem `node_modules` externo.

**Para reinstalar depois de mexer no código:** na raiz da suíte, rode `npm run build` e depois `npm run install:plugins`, nessa ordem.

Depois de instalar, **inicie uma nova sessão do MiniMax Code**: os servidores MCP entram no catálogo de ferramentas da sessão seguinte.

### Conferir a instalação

```bash
node scripts/smoke-mcp.mjs sql         # empacota, sobe o servidor e faz initialize + tools/list
node scripts/verify-install.mjs sql     # sobe o pacote instalado como o Desktop faz
node scripts/validate-plugin.mjs sql    # confere o formato MiniMax Plugin V1
```

## Configuração

A configuração é um arquivo JSON **do usuário, fora do repositório**, lido pelo servidor MCP:

| Origem | Caminho |
| :--- | :--- |
| Padrão | `~/.mcode-suite/sql.json` |
| Caminho explícito | `MCODESUITE_SQL_CONFIG=<caminho do JSON>` |
| Pasta explícita | `MCODESUITE_HOME=<pasta>` (o arquivo continua sendo `<pasta>/sql.json`) |

O arquivo é lido quando o servidor MCP sobe: **alterar a configuração exige reiniciar o MiniMax Code**.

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
      "host": "db.internal",
      "port": 5432,
      "user": "readonly",
      "database": "app",
      "readOnly": true,
      "ssl": "require"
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

| Campo | Tipo | Padrão | O que faz |
| :--- | :--- | :--- | :--- |
| `connections` | array | uma conexão SQLite em memória (`default`) | As conexões do plugin; cada uma tem `name` e `engine` |
| `maxRows` | inteiro > 0 | `1000` (teto de `10000`) | Limite de linhas de toda consulta somente leitura |
| `queryTimeoutMs` | número > 0 | `60000` | Tempo limite de cada consulta (5 s a 600 s) |
| `execTimeoutMs` | número > 0 | `120000` | Tempo limite de cada escrita (5 s a 600 s) |
| `readOnly` | booleano | `false` | `true` desabilita o `sql_exec` em todo o plugin |
| `writeApproval` | booleano | `true` | `true` exige aprovação do usuário antes de cada escrita |
| `redactColumns` | booleano ou array | `false` | `true` mascara colunas sensíveis com `[REDACTED]`; um array define os padrões |

Cada conexão aceita: `name` (obrigatório), `engine` (`sqlite` | `mysql` | `postgres`), `url`, `host`, `port`, `user`, `password`, `database`, `file`, `readOnly` e `ssl`. A lista completa, com o padrão de cada campo, está no [guia de uso](docs/USAGE.md) e na [referência](docs/REFERENCE.pt-BR.md).

### Senha

A senha **não vai para o repositório**. Cada conexão tem sua própria variável de ambiente:

```powershell
$env:MCODESUITE_SQL_PASSWORD_PROD = '<senha>'
```

O nome é o da conexão em maiúsculas, com tudo que não for letra ou número virado em `_`: a conexão `prod` usa `MCODESUITE_SQL_PASSWORD_PROD`; a conexão `cloudpilot` usa `MCODESUITE_SQL_PASSWORD_CLOUDPILOT`.

Precedência: campo `password` > senha dentro da `url` > variável de ambiente.

### Exemplo do ambiente CloudPilot

No ambiente CloudPilot o PostgreSQL roda no VPS, dentro de container, e é alcançado por um túnel SSH em `127.0.0.1:15432` aberto por `D:\Projetos\Login-Cloud-Services.ps1`. A conexão fica assim:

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

Se o túnel não estiver de pé, a conexão falha com `ECONNREFUSED`: rode `D:\Projetos\Login-Cloud-Services.ps1` antes de usar as ferramentas. A senha vem de `MCODESUITE_SQL_PASSWORD_CLOUDPILOT`.

## Comece em 3 passos

1. **Configure a conexão**: crie `~/.mcode-suite/sql.json` com as conexões e a senha no ambiente. Sem arquivo de configuração, o servidor sobe com uma conexão SQLite temporária em memória (`default`, `:memory:`) — sem dado real.
2. **Explore o esquema primeiro**: rode `sql_health`, depois `sql_list`, depois `sql_schema` para ver tabelas, colunas, índices e chaves estrangeiras.
3. **Consulte com segurança e aprove as escritas**: as leituras têm limite de linhas e tempo limite; cada escrita passa por um cartão de aprovação antes de rodar.

### Prompts prontos para copiar

- **Panorama do esquema**: `Verifique a saúde das minhas conexões de banco, liste as tabelas da conexão cloudpilot com a contagem aproximada de linhas e resuma como elas se relacionam.`
- **Consulta em CSV**: `Inspecione as colunas da tabela orders e depois rode uma consulta somente leitura dos pedidos pagos dos últimos 7 dias, com no máximo 200 linhas, e me devolva em csv.`
- **Correção com verificação**: `Consulte primeiro o pedido de id 42 para eu conferir a linha; depois proponha a atualização que marca como paga, aguarde minha confirmação e consulte de novo no final.`

## Checklist de problemas comuns

| Sintoma | Causa provável | Solução |
| :--- | :--- | :--- |
| Só aparece `default (:memory:)` | Nenhum banco externo foi configurado | Crie `~/.mcode-suite/sql.json` com `connections` e reinicie o MiniMax Code |
| `ECONNREFUSED` / `ETIMEDOUT` | Banco parado, host/porta errados, firewall ou túnel SSH fechado | Confira host e porta; no CloudPilot, rode `D:\Projetos\Login-Cloud-Services.ps1` para subir o túnel |
| `Access denied` / falha de autenticação | Credenciais incorretas | Confira `user` e a variável `MCODESUITE_SQL_PASSWORD_<NOME>` |
| Erro de certificado TLS/SSL | O banco exige TLS ou o certificado autoassinado foi recusado | Configure `ssl` / `?sslmode=`; para certificado autoassinado use `{ "rejectUnauthorized": false }` ou informe `ca` |
| `Unknown database` | Nome de `database` errado ou banco ainda não criado | Confira o campo `database` da conexão |
| `no such table` / `relation "…" does not exist` | Maiúsculas/minúsculas ou esquema incompatível | Rode `sql_schema` sem `table` para ver os nomes reais |
| `sql_exec` recusado por `readOnly` | `readOnly: true` global ou na conexão | É configuração, não aprovação: ajuste o arquivo e reinicie o servidor |
| `sql_exec` devolve "CONFIRMACAO NECESSARIA" | A escrita exige aprovação do usuário | Mostre o cartão ao usuário e, se ele confirmar, repita a mesma chamada com `confirm: true` |
| "0 linhas afetadas" | O `WHERE` não casou com nada, ou é DDL | Consulte com `sql_query` para conferir |

## Como a aprovação funciona no MCP

- `sql_query` é somente leitura e **não** pede confirmação.
- `sql_exec` (gravação e DDL) passa pelo gate: a **primeira chamada não executa nada** e devolve o cartão de confirmação com a conexão de destino, os parâmetros vinculados e os avisos de risco (`DROP`, `TRUNCATE`, `DELETE`/`UPDATE` sem `WHERE`).
- Só depois da confirmação do usuário o agente repete a **mesma** chamada com `confirm: true`; aí a escrita roda.
- `readOnly: true` (global ou por conexão) recusa o `sql_exec` na hora — a confirmação não muda nada.

## Documentação

- [Guia de uso](docs/USAGE.md) · [Referência completa](docs/REFERENCE.pt-BR.md)
- [Skill do plugin](plugin/skills/sql/SKILL.md) · [Notas de versão](CHANGELOG.md)
- Suíte: visão geral em `D:\Projetos\mcode-suite\README.md`

## License

[MIT](LICENSE)
