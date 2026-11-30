# 0.5.5 Validation Record (2026-10-28)

Regression of 74 items on Windows: 73 passed and 1 real PostgreSQL item was skipped because the service was not configured in this round. The database adapter and read-only transaction code was not changed in this round; it is not used to simulate real MySQL/PostgreSQL acceptance in this round.

Real agent turn in DSH 0.2.1-rc.4 calling sql_exec: the `never` policy returned the plugin's explicit reason, did not request an invalid confirmation, and did not claim the user clicked refuse. The native query on SQLite passed; sql_health separates the normal connection from the write approval availability, and under `never` the general check does not wrongly report success.

The regression covers the policy that allows asking, the unknown service, respect for the host's refusal, the read-only configuration, explicit disabling of the approval and the complete SQL statement summary. No write protection was relaxed automatically; the native Electron window was not validated.
