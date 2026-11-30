**Português (Brasil)** · [English](README.en.md)

# SQL

> **Inspecione o esquema antes de responder, com consultas somente leitura limitadas e escritas aprovadas uma a uma.**

Plugin de banco de dados para o DeepSeek Harness (`>=0.2.2-rc.3`) com suporte a SQLite, MySQL e PostgreSQL, painel visual de configurações que se aplica na hora, teste de conectividade em um clique, proteção somente leitura no nível do motor, mascaramento de colunas sensíveis e aprovação explícita de escritas.

[![npm](https://img.shields.io/npm/v/dsh-sql)](https://www.npmjs.com/package/dsh-sql) [![downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-sql-downloads.svg)](https://www.npmjs.com/package/dsh-sql) [![total downloads](https://raw.githubusercontent.com/STARDUSTLC666/dsh-suite/npm-downloads/assets/dsh-sql-total-downloads.svg)](https://www.npmjs.com/package/dsh-sql)

**[Recursos](#recursos) · [Instalação no DSH](#instalação-no-dsh) · [Comece em 3 passos](#comece-em-3-passos) · [Redis](#plugin-redis-da-suíte) · [Guia completo](https://github.com/efcunha/dsh-suite/blob/main/packages/sql/docs/USAGE.md)**

<picture>
  <source media="(prefers-color-scheme: dark) and (max-width: 640px)" srcset="https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/sql/docs/assets/intro/workflow-ptbr-mobile-dark.svg">
  <source media="(max-width: 640px)" srcset="https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/sql/docs/assets/intro/workflow-ptbr-mobile-light.svg">
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/sql/docs/assets/intro/workflow-ptbr-dark.svg">
  <img src="https://raw.githubusercontent.com/efcunha/dsh-suite/main/packages/sql/docs/assets/intro/workflow-ptbr-light.svg" alt="Veja o esquema antes de responder com consultas. · fluxo ilustrado" width="100%">
</picture>

## Recursos

| Módulo | Principais capacidades |
| :--- | :--- |
| **Multi-motor e TLS para nuvem** | Gerencie SQLite, MySQL e PostgreSQL por campos de formulário ou URIs `url` (com `?sslmode=` e todos os modos de `ssl`); as senhas ficam mascaradas ou são lidas de `DSH_SQL_PASSWORD_<NOME>` |
| **Descoberta de esquema em lote** | Liste tabelas e views materializadas do PG por `schema`/`pattern`; inspecione até 20 tabelas em paralelo para ver colunas, valores padrão, `enumValues` do PG, comentários, índices e chaves estrangeiras |
| **Somente leitura no nível do motor** | O `sql_query` aplica `PRAGMA query_only` no SQLite e transações `READ ONLY` no MySQL/PG (com reúso de cursor e tempos limite no servidor), emitindo Markdown GFM, CSV ou JSON |
| **Mascaramento e trava de escrita** | Trave a escrita globalmente ou por conexão via `readOnly`, e masque campos sensíveis ao vivo via `redactColumns` (`[REDACTED]`) |
| **Escrita sob aprovação** | O `sql_exec` aceita scripts parametrizados com várias instruções, exibindo banco de destino, `params` vinculados, texto SQL e avisos de risco (`⚠️`) (`DROP`/`TRUNCATE`/escritas sem filtro) antes de executar |

## Ferramentas do SQL

| Ferramenta | O que faz | Confirmação |
| :--- | :--- | :--- |
| `sql_list` | Lista as conexões, testa cada uma com `SELECT 1` e mostra as etiquetas de somente leitura e SSL | não |
| `sql_health` | Testa todas as conexões e resume a configuração de segurança em vigor | não |
| `sql_schema` | Lista tabelas e views por `schema`/`pattern` e inspeciona colunas, índices, chaves estrangeiras e valores de enum | não |
| `sql_stats` | Mostra a quantidade de tabelas e de linhas e o espaço ocupado por tabela | não |
| `sql_query` | Consulta somente leitura com `limit`, `params` e `format` (`table` / `markdown` / `csv` / `json`) | não |
| `sql_exec` | Escrita e DDL, com `params` opcionais ou scripts de várias instruções | **sim** |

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

<a id="comece-em-3-passos"></a>
## Comece em 3 passos

1. **Adicione e teste as conexões (aplica na hora)**: abra **DSH → Configurações → Banco de dados** (também acessível por **Configurações → Plugins integrados → Banco de dados** ou **Plugins → Banco de dados (`dsh-sql`)**), cole uma `url` ou preencha os dados de host, execute os testes de conectividade **Testar / Testar rascunho** com um clique e ative `readOnly` ou `redactColumns` conforme a necessidade.
2. **Explore o esquema primeiro**: peça um teste de saúde e inspecione listas de tabelas, colunas e chaves estrangeiras antes de consultar tabelas reais.
3. **Consulte com segurança, aprove as escritas**: as consultas de leitura permanecem estritamente limitadas e somente leitura; as escritas exibem cada instrução e cada parâmetro vinculado em um cartão de aprovação antes de rodar.

### Prompts prontos para copiar

- **Panorama do esquema**: `Verifique a saúde da minha conexão de banco, liste todas as tabelas com a contagem aproximada de linhas e resuma como as tabelas principais se relacionam.`
- **Análise somente leitura em CSV**: `Inspecione primeiro as colunas de orders e users, depois rode uma consulta somente leitura com a contagem de pedidos e a receita dos últimos 7 dias por status, em CSV.`
- **Loop de atualização cuidadoso**: `Consulte primeiro o order id = 42 para eu conferir a linha, depois rode a atualização que marca como paga, com confirmação, e consulte novamente ao final.`

## Checklist rápido de problemas comuns

| Sintoma | Causa provável | Solução |
| :--- | :--- | :--- |
| Só aparece `default (:memory:)` | Nenhum banco externo foi configurado ainda | Abra **DSH → Configurações → Banco de dados** (ou **Configurações → Plugins integrados → Banco de dados** / **Plugins → Banco de dados**), adicione e teste a conexão e salve (aplica na hora) |
| `ECONNREFUSED` / `ETIMEDOUT` | Servidor do banco parado, host/porta errados ou firewall | Verifique host, porta e status do servidor em **Configurações → Banco de dados**, clique em **Testar** ou rode o teste de saúde de novo |
| Erro de certificado TLS/SSL | O banco em nuvem exige TLS ou o certificado autoassinado foi rejeitado | Configure `ssl` / `?sslmode=` (ou `{ rejectUnauthorized: false }` / caminho de `ca`) |
| `Access denied` / falha de autenticação | Credenciais incorretas | Atualize a senha em **Configurações → Banco de dados** (confirme com **Testar**) ou defina `DSH_SQL_PASSWORD_<NOME_DA_CONEXAO_EM_MAIUSCULO>` |
| Escrita bloqueada sob a política `never` | A sessão bloqueia os cartões de aprovação interativos | Volte ao modo interativo (`ask`) ou ative `readOnly` para fluxos somente leitura |

## Atualização do plugin

Verifique atualizações no rodapé dos detalhes nativos do plugin. As verificações automáticas vêm ligadas por padrão; **a instalação automática vem desligada**. Componentes gerenciados pelo Suite são atualizados junto com o pacote.

## Plugin Redis da suíte

O **`dsh-redis`** faz parte desta suíte, na pasta `packages/redis`: cache e datastore Redis para o DSH, com pool de conexões limitado e testado por `PING`, varredura segura por cursor (nunca `KEYS`), lock distribuído com renovação automática, painel de configurações que aplica na hora e as mesmas proteções de escrita com aprovação.

### Instalação no DSH

O plugin é distribuído como pacote npm e pode ser instalado no perfil **desktop** (aplicativo local) ou no
perfil **web** (DSH web) do DSH.

**Perfil desktop:**

```bash
dsh plugin --profile desktop add dsh-redis
```

**Perfil web:**

```bash
dsh plugin --profile web add dsh-redis
```

Pelo painel, o caminho equivalente é **Plugins → Adicionar plugin**, informando o nome do pacote. Depois de
instalar, **reinicie o DSH**: a composição do perfil é montada no boot.

Requisito do host: DSH `>=0.2.2-rc.3`.

### Versão do npm × versão deste repositório

O comando acima instala a **última versão publicada no npm**, que pode ser **anterior** ao código deste
repositório — confira `npm view dsh-redis version` e compare com a `version` do `package.json` do pacote
`dsh-redis` (pasta `packages/redis`). Para rodar exatamente o código daqui, instale a pasta local por
`link:`, que cria um link simbólico para a pasta e carrega o código de lá, sem recompilar e sem publicar:

```bash
dsh plugin --profile desktop add link:/caminho/absoluto/dsh-suite/packages/redis
dsh plugin --profile web    add link:/caminho/absoluto/dsh-suite/packages/redis
```

O guia completo da suíte (matriz de pacotes, instalação local, remoção, atualização e verificação) está em
[`docs/INSTALL.md`](https://github.com/efcunha/dsh-suite/blob/main/docs/INSTALL.md).

### Recursos do Redis

| Módulo | Principais capacidades |
| :--- | :--- |
| **Várias conexões** | Quantas instâncias quiser (`cache`, `sessoes`, `fila`…), cada uma com host/porta/banco, TLS, prefixo de namespace e trava de somente leitura; a senha vem de campo mascarado ou de `DSH_REDIS_PASSWORD_<NOME>` |
| **Pool limitado e saudável** | Aquecimento até `pool.min`, teto em `pool.max`, teste de saúde com `PING` e descarte das conexões ociosas — o `connected_clients` do Redis não cresce sem parar |
| **Governança de comandos** | Teto de operações em voo, fila com contrapressão, tempo limite por comando e repetição automática **somente** de comandos idempotentes (`INCR` nunca é repetido) |
| **Varredura segura** | `redis_scan` usa o cursor do `SCAN`, respeita `maxKeys` e informa quando o resultado foi truncado; o `KEYS`, que bloqueia o servidor, não é exposto |
| **Lock distribuído** | Aquisição atômica (`SET NX PX`), liberação e renovação por script Lua que confere o token, e um watchdog que renova os locks retidos para que uma região crítica longa não perca o lock por TTL |
| **Três camadas de proteção** | Somente leitura (global e por conexão), aprovação humana antes de cada escrita (conexão, chave e valor no cartão) e bloqueio das ferramentas destrutivas (`redis_del` vem desligado) |

### Comece em 3 passos com o Redis

1. **Configure a conexão**: abra **Configurações do DSH → Redis** (também em **Configurações → Plugins integrados → Redis** ou **Plugins → Redis (`dsh-redis`)**), preencha host/porta/banco e clique em **Testar**. Sem configurar nada, o plugin usa o Redis local `127.0.0.1:6379/0`.
2. **Explore antes de escrever**: peça a lista das conexões e a varredura das chaves (`redis_list` e `redis_scan`) para saber o que existe.
3. **Escreva com aprovação**: cada gravação passa por um cartão que mostra a conexão, a chave e o valor; `redis_del` só aparece depois de ligar **Ferramentas destrutivas**, e `readOnly` bloqueia toda escrita.

### Ferramentas do Redis

| Ferramenta | O que faz | Confirmação |
| :--- | :--- | :--- |
| `redis_list` | Lista as conexões, testa cada uma com `PING` e mostra as proteções em vigor | não |
| `redis_scan` | Varredura por cursor, com limite de chaves | não |
| `redis_get` | Lê uma chave e a devolve desserializada | não |
| `redis_set` | Grava uma chave, com TTL opcional | **sim** |
| `redis_del` | Apaga uma ou mais chaves | **sim** + exige `allowDestructive` |
| `redis_exists` / `redis_ttl` / `redis_type` | Existência, tempo de expiração e tipo do dado | não |
| `redis_hgetall` / `redis_hset` | Leitura e escrita de campos de hash | `hset`: **sim** |
| `redis_incrby` | Incrementa (ou decrementa) um contador atômico | **sim** |
| `redis_lock` / `redis_unlock` | Lock distribuído com token opaco | não |

Guia completo, configuração e uso como biblioteca: [`packages/redis`](../redis) · [Guia de uso](../redis/docs/USAGE.md) · [Referência](../redis/docs/REFERENCE.pt-BR.md) · [Notas de versão](../redis/CHANGELOG.md)

## Estrutura do repositório

Este plugin vive na suíte [`dsh-suite`](https://github.com/efcunha/dsh-suite), que reúne quatro plugins
publicáveis de forma independente. Cada um tem sua própria pasta, seu próprio `package.json` e seu próprio
ciclo de release:

| Caminho na suíte | Pacote | Conteúdo |
| :--- | :--- | :--- |
| `packages/sql/` | `dsh-sql` | Plugin de banco de dados: ferramentas `sql_*`, painel visual de configurações, adaptadores SQLite/MySQL/PostgreSQL e testes |
| `packages/redis/` | `dsh-redis` | Plugin Redis: pool, codecs, chaveiro por prefixo, lock distribuído e ferramentas sob aprovação de escrita |
| `packages/code-security/` | `dsh-code-security` | Plugin de segurança de código: varredura estática, revisão de alterações, auditoria de dependências |
| `packages/docker/` | `@stardustlc/dsh-docker` | Plugin de contêineres: inspeção, logs e execução sob aprovação |

Dentro de `packages/sql/`:

| Caminho | Conteúdo |
| :--- | :--- |
| `docs/` | Guia de uso, referência completa e registro de validação do `dsh-sql` (pt-BR e inglês) |
| `test/` | Suíte do `dsh-sql` (`node --test`) |
| `scripts/` | Build do painel cliente, geração/localização das notas de versão e um túnel SSH de exemplo |

Para desenvolver, rode dentro de `packages/sql` (o `packages/redis` tem os mesmos comandos):

```bash
cd packages/sql
npm install
npm run build   # tsc + painel cliente + notas de versão
npm test        # build + node --test
```

O guia de instalação dos quatro plugins, nos perfis desktop e web, está em
[`docs/INSTALL.md`](https://github.com/efcunha/dsh-suite/blob/main/docs/INSTALL.md).

## Documentação e feedback

- [Guia de uso](docs/USAGE.md) · [Referência completa](docs/REFERENCE.pt-BR.md) · [Notas de versão](CHANGELOG.md) · [Histórico de validação](docs/VALIDATION.md)
- Suíte: [Guia de instalação e visão geral](https://github.com/efcunha/dsh-suite/blob/main/README.md)
- Estrelas, [issues](https://github.com/efcunha/dsh-suite/issues) e [PRs](https://github.com/efcunha/dsh-suite/pulls) são bem-vindos (remova as credenciais antes).

## License

[MIT](https://github.com/efcunha/dsh-suite/blob/main/packages/sql/LICENSE)

<a id="o-que-faz"></a>
<a id="requisitos-e-configuracao"></a>
