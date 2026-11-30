English · [Português (Brasil)](README.md)

# Configuration examples

Copy the file you need into the user's configuration folder:

```bash
mkdir -p ~/.mcode-suite
cp examples/sql.json ~/.mcode-suite/sql.json
```

The path can be changed with the `MCODESUITE_SQL_CONFIG` environment variable (and the
equivalents for the other plugins).

No password goes into the JSON: passwords come from the environment
(`MCODESUITE_SQL_PASSWORD_<NAME>`, `MCODESUITE_REDIS_PASSWORD_<NAME>`) or from the
plugin's own credential server.

| File | Plugin | Note |
| :-- | :-- | :-- |
| `sql.json` | mcode-sql | postgres, mysql and sqlite connections; per-connection `readOnly` |
| `redis.json` | mcode-redis | connections, key prefix and the destructive-tools lock |
| `docker.json` | mcode-docker | remote mode over SSH (VPS with Podman) or local Docker |
| `code-security.json` | mcode-code-security | scan engines, authorised root and baseline state |
