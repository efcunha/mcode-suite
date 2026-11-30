# Registro de validação da 0.5.5 (2026-10-28)

[English](validation-0.5.5.en.md)

Regressão de 74 itens no Windows: 73 aprovados e 1 item de PostgreSQL real ignorado porque o serviço não estava configurado nesta rodada. O código do adaptador de banco e da transação somente leitura não foi alterado nesta rodada; isso não é usado para simular uma aceitação real de MySQL/PostgreSQL nesta rodada.

Turno real de agente no DSH 0.2.1-rc.4 chamando sql_exec: a política never retornou o motivo explícito do plugin, não solicitou confirmação inválida e não afirmou que o usuário clicou em recusar. A consulta nativa no SQLite passou; o sql_health separa a conexão normal da confirmação de escrita disponível, e com never a verificação geral não reporta sucesso por engano.

A regressão cobre a política que permite perguntar, serviço desconhecido, respeito à recusa do host, configuração somente leitura, desativação explícita da aprovação e o resumo completo da instrução SQL. Nenhuma proteção de escrita foi relaxada automaticamente; a janela nativa do Electron não foi validada.
