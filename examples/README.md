Português (Brasil) · [English](README.en.md)

# Exemplos de configuração

Copie o arquivo que você precisa para a pasta de configuração do usuário:

```bash
mkdir -p ~/.mcode-suite
cp examples/sql.json ~/.mcode-suite/sql.json
```

O caminho pode ser trocado pela variável de ambiente
`MCODESUITE_SQL_CONFIG` (e equivalentes para os outros plugins).

Nenhuma senha vai no JSON: as senhas vem do ambiente
(`MCODESUITE_SQL_PASSWORD_<NOME>`, `MCODESUITE_REDIS_PASSWORD_<NOME>`) ou do
servidor de credenciais do próprio plugin.

| Arquivo | Plugin | Observação |
| :-- | :-- | :-- |
| `sql.json` | mcode-sql | conexões postgres, mysql e sqlite; `readOnly` por conexão |
| `redis.json` | mcode-redis | conexões, prefixo de chave e trava das ferramentas destrutivas |
| `docker.json` | mcode-docker | modo remoto por SSH (VPS com Podman) ou Docker local |
| `code-security.json` | mcode-code-security | motores de varredura, raiz autorizada e estado da linha de base |
