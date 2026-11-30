# Exemplos de configuracao

Copie o arquivo que vc precisa para a pasta de configuracao do usuario:

```bash
mkdir -p ~/.mcode-suite
cp examples/sql.json ~/.mcode-suite/sql.json
```

O caminho pode ser trocado pela variavel de ambiente
`MCODESUITE_SQL_CONFIG` (e equivalentes para os outros plugins).

Nenhuma senha vai no JSON: as senhas vem do ambiente
(`MCODESUITE_SQL_PASSWORD_<NOME>`, `MCODESUITE_REDIS_PASSWORD_<NOME>`) ou do
servidor de credenciais do proprio plugin.

| Arquivo | Plugin | Observacao |
| :-- | :-- | :-- |
| `sql.json` | mcode-sql | conexoes postgres, mysql e sqlite; `readOnly` por conexao |
| `redis.json` | mcode-redis | conexoes, prefixo de chave e trava das ferramentas destrutivas |
| `docker.json` | mcode-docker | modo remoto por SSH (VPS com Podman) ou Docker local |
| `code-security.json` | mcode-code-security | motores de varredura e estado da linha de base |
