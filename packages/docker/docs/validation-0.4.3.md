# Registro de validação 0.4.3

Data: 2026-10-26. Host oficial no Windows: DSH 0.2.1-rc.3.

## Mudanças de comportamento

Os gates de confirmação leem a política de aprovação efetiva da sessão atual do host; no modo never a execução é negada com opções acionáveis em vez de ser reportada como rejeição do usuário, e o autoteste mostra o mesmo estado. Os gates padrão continuam habilitados.

## Verificação e limites

- Windows local: 41 testes, 41 aprovados e 0 ignorados; nenhum teste ignorado foi contado como aprovado.
- Na chamada real de `tools.execute` do RC.3 oficial foram conferidos a negação no modo never e o diagnóstico de saúde; o daemon do Docker não estava em execução, e o ciclo de vida de contêineres não foi aceito.
- O CI multiplataforma do GitHub e a integridade da publicação no npm seguem o workflow e o registry daquela versão; este registro não equipara os testes locais a uma publicação concluída.

## English

Confirmation gates read the effective host session policy. Under never, execution is denied with actionable settings instead of reporting a user rejection; health reports the same state. Default gates remain enabled.

Runtime/account limits are listed above. Synthetic peers and model adapters do not establish live account delivery or model quality.
