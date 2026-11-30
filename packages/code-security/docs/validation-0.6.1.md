# Registro de validação 0.6.1

Data: 2026-10-26. Host oficial no Windows: DSH 0.2.1-rc.3.

## Mudanças de comportamento

Remove a retentativa sem proteção quando o Git antigo não suporta o isolamento de atributos; retorna explicitamente "verificação incompleta" e recomenda atualizar o Git ou usar a varredura completa do arquivo, evitando que a execução dos filtros do repositório ainda resulte em um falso "aprovado".

## Verificação e limites

- Windows local: 85 testes, 82 aprovados e 3 ignorados; nenhum teste ignorado foi contado como aprovado.
- A proteção real do Git atual contra `fsmonitor`/`clean filter` e o controle positivo passaram; o Git antigo sem suporte a `--attr-source` foi simulado por injeção de executor, sem instalar binários antigos. As 3 verificações de scanners externos foram explicitamente ignoradas.
- O CI multiplataforma do GitHub e a integridade da publicação no npm seguem o workflow e o registry daquela versão; este registro não equipara os testes locais a uma publicação concluída.

## English

Unsupported Git attribute isolation fails closed with upgrade or full-file-scan guidance. The previous unprotected diff retry is removed, so an incomplete scan cannot be presented as a pass.

Runtime/account limits are listed above. Synthetic peers and model adapters do not establish live account delivery or model quality.
