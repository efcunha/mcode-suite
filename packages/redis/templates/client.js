// Editable browser settings UI for dsh-redis.
// Build with: node scripts/build-client.mjs
window.__ModuleLoader__.load({
  id: 'dsh-redis',
  factory: require => {
    const React = require('react');
    const { useState, useEffect, useRef } = React;
    const h = React.createElement;

    const PRIMARY_ROUTE = 'api/dsh-redis/settings';
    const FALLBACK_ROUTE = '_dsh/dsh-redis/settings';
    const STYLE_ID = 'dsh-redis-settings-style';

    let activeRoute = PRIMARY_ROUTE;
    let currentLang = 'pt';

    const STRINGS = {
      navTitle: ['Redis', 'Redis'],
      tabTitle: ['Redis', 'Redis'],
      pageTitle: ['Redis', 'Redis'],
      pageSubtitle: [
        'Gerencie conexões Redis, teste a conectividade com um clique e configure o pool, o limite de varredura e as proteções de escrita. As alterações entram em vigor imediatamente após salvar.',
        'Manage Redis connections, test connectivity with one click, and configure the pool, scan limits, and write guardrails live.',
      ],
      bundleSummary: [
        'Gerencie conexões Redis, testes de conectividade e proteções de escrita',
        'Manage Redis connections, connectivity tests, and write guardrails',
      ],
      refresh: ['Atualizar', 'Refresh'],
      refreshing: ['Atualizando…', 'Refreshing…'],
      addConnection: ['Adicionar conexão', 'Add connection'],
      loading: ['Carregando as configurações do Redis…', 'Loading Redis settings…'],
      retry: ['Recarregar', 'Retry'],
      readonlyBanner: [
        'As configurações estão em somente leitura no momento e não podem ser salvas nesta página. Você ainda pode inspecionar as conexões e testar a conectividade.',
        'Settings are currently read-only. You can still inspect connections and test connectivity.',
      ],
      localBanner: [
        'Usando o Redis local 127.0.0.1:6379/0 integrado. Clique em "Adicionar conexão" abaixo para configurar sua própria instância.',
        'Currently using the built-in local Redis at 127.0.0.1:6379/0. Click "Add connection" below to configure your own instance.',
      ],
      connectionsHeading: ['Conexões Redis', 'Redis Connections'],
      connectionsCount: ['conexões', 'connections'],
      emptyTitle: ['Nenhuma conexão Redis configurada', 'No Redis connections configured'],
      emptyHint: [
        'Clique em "Adicionar conexão" para apontar o plugin para a sua instância do Redis. A URI de conexão (redis:// ou rediss://) é aceita.',
        'Click "Add connection" to point the plugin at your Redis instance. Connection URIs (redis:// or rediss://) are supported.',
      ],
      badgeReadOnly: ['Somente leitura', 'Read-only'],
      badgeTls: ['TLS', 'TLS'],
      badgePwdSaved: ['Senha salva', 'Password saved'],
      badgePwdEnv: ['Senha via variável de ambiente', 'Env password'],
      badgePrefix: ['Prefixo', 'Prefix'],
      btnTest: ['Testar', 'Test'],
      btnTesting: ['Testando…', 'Testing…'],
      btnEdit: ['Editar', 'Edit'],
      btnDelete: ['Excluir', 'Delete'],
      btnConfirmDelete: ['Confirmar exclusão', 'Confirm delete'],
      btnCancel: ['Cancelar', 'Cancel'],
      testOk: ['Conectado', 'Connected'],
      testFailed: ['Falha na conexão', 'Connection failed'],

      formAddTitle: ['Adicionar conexão Redis', 'Add Redis connection'],
      formEditTitle: ['Editar conexão', 'Edit connection'],
      fieldName: ['Nome da conexão', 'Connection name'],
      fieldNamePlaceholder: ['ex.: cache, sessoes', 'e.g. cache, sessions'],
      fieldUrl: ['URI de conexão (opcional)', 'Connection URI (optional)'],
      fieldUrlPlaceholder: ['redis://usuario:senha@127.0.0.1:6379/0', 'redis://user:pass@127.0.0.1:6379/0'],
      fieldUrlHint: [
        'Os campos individuais abaixo (host, porta e banco) têm prioridade sobre as partes da URI. Quando a URI traz credenciais, prefira o campo de senha mascarado ou a variável de ambiente.',
        'The individual fields below (host, port, database) take precedence over the URI parts. When the URI carries credentials, prefer the masked password field below or the environment variable.',
      ],
      fieldHost: ['Host', 'Host'],
      fieldHostPlaceholder: ['127.0.0.1 ou redis.example.com', '127.0.0.1 or redis.example.com'],
      fieldPort: ['Porta', 'Port'],
      fieldPortPlaceholder: ['6379', '6379'],
      fieldUsername: ['Usuário (Redis 6+ ACL)', 'Username (Redis 6+ ACL)'],
      fieldUsernamePlaceholder: ['opcional', 'optional'],
      fieldPassword: ['Senha', 'Password'],
      fieldDb: ['Banco lógico (db)', 'Logical database (db)'],
      fieldDbPlaceholder: ['0', '0'],
      fieldKeyPrefix: ['Prefixo das chaves', 'Key prefix'],
      fieldKeyPrefixPlaceholder: ['cache:', 'cache:'],
      fieldKeyPrefixHint: [
        'Prefixo aplicado a todas as chaves desta conexão. Útil quando vários ambientes dividem a mesma instância.',
        'Prefix applied to every key of this connection. Useful when several environments share one instance.',
      ],
      fieldTls: ['TLS', 'TLS'],
      tlsOff: ['Desligado', 'Off'],
      tlsOn: ['Ligado', 'On'],
      fieldConnReadOnly: ['Conexão somente leitura (bloqueia as ferramentas de escrita)',
        'Read-only connection (blocks the write tools)'],
      pwdPlaceholderKeep: ['Deixe em branco para manter a senha salva', 'Leave blank to keep the saved password'],
      pwdPlaceholderEnv: ['Fornecida por variável de ambiente (preencha para substituir)', 'Provided by env var (enter to override)'],
      pwdPlaceholderNew: ['Opcional (recomendado usar variável de ambiente)', 'Optional (env var recommended)'],
      clearPasswordLabel: ['Limpar senha salva', 'Clear saved password'],
      pwdEnvHintPrefix: ['Ou defina a variável de ambiente', 'Or set the environment variable'],
      pwdEnvHintSuffix: [' em vez de guardar a senha na configuração.', ' instead of storing it in config.'],
      btnTestDraft: ['Testar rascunho', 'Test draft'],
      btnSaveConn: ['Salvar conexão', 'Save connection'],
      btnSaving: ['Salvando…', 'Saving…'],

      guardrailsHeading: ['Proteções de escrita', 'Write Guardrails'],
      guardrailsSubtitle: [
        'Controle o bloqueio de somente leitura, a aprovação de escrita, o bloqueio das ferramentas destrutivas, o limite de chaves por varredura e o tamanho do pool; as alterações entram em vigor imediatamente após salvar.',
        'Control the read-only lock, write approval, destructive-tool block, scan limit, and pool size live.',
      ],
      grReadOnly: ['Modo somente leitura global', 'Global read-only mode'],
      grReadOnlyDesc: [
        'Quando ativado, desativa todas as ferramentas de escrita do Redis (redis_set, redis_hset, redis_incrby, redis_del e as de lock).',
        'Disable every Redis write tool (redis_set, redis_hset, redis_incrby, redis_del, and the lock pair).',
      ],
      grWriteApproval: ['Aprovação de operações de escrita', 'Write approval gate'],
      grWriteApprovalDesc: [
        'Exige aprovação interativa antes de cada gravação, mostrando a conexão, a chave e o valor envolvidos.',
        'Require interactive approval before each write, showing the connection, key, and value.',
      ],
      grToolsEnabled: ['Registrar as ferramentas de Redis para o modelo', 'Register the Redis tools for the model'],
      grToolsEnabledDesc: [
        'Desligado, nenhuma ferramenta de Redis fica disponível para o modelo — nem de leitura. A mudança vale na chamada seguinte.',
        'When off, no Redis tool is available to the model — not even for reading. The change applies on the next call.',
      ],
      grDestructive: ['Ferramentas destrutivas (redis_del)', 'Destructive tools (redis_del)'],
      grDestructiveDesc: [
        'Desligado por padrão. Quando ligado, a exclusão de chaves deixa de ser recusada (e ainda passa pela aprovação de escrita).',
        'Off by default. When on, key deletion is no longer refused (and still goes through write approval).',
      ],
      grMaxKeys: ['Limite de chaves por varredura', 'Keys per scan'],
      grMaxKeysHint: ['Intervalo 1–100000 (padrão 500)', 'Range 1–100000 (default 500)'],
      grPoolMin: ['Conexões mantidas abertas', 'Pool minimum connections'],
      grPoolMinHint: ['Intervalo 0–64 (padrão 2)', 'Range 0–64 (default 2)'],
      grPoolMax: ['Conexões simultâneas máximas', 'Pool maximum connections'],
      grPoolMaxHint: ['Intervalo 1–256 (padrão 16)', 'Range 1–256 (default 16)'],
      grTimeout: ['Tempo limite por comando (ms)', 'Per-command timeout (ms)'],
      grTimeoutHint: ['Intervalo 100–600000 (padrão 3000)', 'Range 100–600000 (default 3000)'],
      unsavedBadge: ['Alterações não salvas', 'Unsaved changes'],
      btnReset: ['Restaurar', 'Reset'],
      btnSaveGuardrails: ['Salvar proteções', 'Save guardrails'],

      noticeConnSaved: ['Conexão salva e aplicada imediatamente.', 'Connection saved and applied live.'],
      noticeConnRemoved: ['Conexão removida.', 'Connection removed.'],
      noticeGuardrailsSaved: ['Proteções salvas e aplicadas imediatamente.', 'Guardrails saved and applied live.'],
      errLoad: ['Não foi possível carregar as configurações do Redis. Confirme que o DSH está em execução e tente novamente.',
        'Unable to load Redis settings. Make sure DSH is running and retry.'],
      errSession: ['A sessão do DSH expirou. Atualize a página e tente novamente.', 'DSH session expired. Reload the page and retry.'],
      errReadonly: ['As configurações estão em somente leitura e não podem ser alteradas.', 'Settings are read-only and cannot be modified.'],
      errConflict: ['As configurações foram alteradas em outra janela. Atualize para carregar a revisão mais recente antes de salvar.',
        'Settings changed elsewhere. Refresh to load the latest revision before saving.'],
      errNotFound: ['Conexão não encontrada. Atualize a lista.', 'Connection not found. Refresh the list.'],
      errRequestFailed: ['Falha na operação. Tente novamente mais tarde.', 'Request failed. Please try again.'],
      errNameRequired: ['Informe um nome para a conexão.', 'Enter a connection name.'],
      errTargetRequired: ['Informe uma URI de conexão ou o host do Redis.', 'Enter a connection URI or the Redis host.'],
      errPortRange: ['A porta deve ser um número inteiro entre 1 e 65535.', 'Port must be an integer between 1 and 65535.'],
      errDbRange: ['O banco lógico deve ser um inteiro maior ou igual a 0.', 'Logical database must be an integer of at least 0.'],
      errMaxKeysRange: ['O limite de chaves deve ser um número inteiro entre 1 e 100000.', 'Scan limit must be an integer between 1 and 100000.'],
      errPoolRange: ['O tamanho do pool deve ser um inteiro entre 1 e 256, e o mínimo não pode ser maior que o máximo.',
        'Pool size must be an integer between 1 and 256, and the minimum cannot exceed the maximum.'],
      errTimeoutRange: ['O tempo limite por comando deve ser um número inteiro entre 100 e 600000 ms.',
        'Per-command timeout must be an integer between 100 and 600000 ms.'],
    };

    function textFor(key, lang) {
      const entry = STRINGS[key];
      if (!entry) return key;
      return entry[lang === 'en' ? 1 : 0];
    }

    // Projeto convertido para pt-BR: o painel é sempre exibido em português, independentemente do
    // idioma da interface do DSH (o catálogo nativo do DSH oferece apenas zh/en).
    function readLocale(_ctx) {
      return 'pt';
    }

    function useLocale() {
      const [lang] = useState('pt');
      return lang;
    }

    function passwordEnvName(name) {
      const cleaned = String(name || '').trim();
      return 'MCODESUITE_REDIS_PASSWORD_' + (cleaned ? cleaned.toUpperCase().replace(/[^A-Z0-9_]/g, '_') : 'NAME');
    }

    function formatTarget(conn) {
      const user = conn.username ? conn.username + '@' : '';
      return user + (conn.host || '127.0.0.1') + ':' + (conn.port || 6379) + '/' + (conn.db || 0);
    }

    function draftFromConnection(conn) {
      if (!conn) {
        return {
          name: '',
          url: '',
          host: '127.0.0.1',
          port: '6379',
          username: '',
          password: '',
          db: '0',
          keyPrefix: '',
          tls: false,
          readOnly: false,
          clearPassword: false,
        };
      }
      return {
        name: conn.name || '',
        url: '',
        host: conn.host || '127.0.0.1',
        port: conn.port != null ? String(conn.port) : '6379',
        username: conn.username || '',
        password: '',
        db: conn.db != null ? String(conn.db) : '0',
        keyPrefix: conn.keyPrefix || '',
        tls: Boolean(conn.tls),
        readOnly: Boolean(conn.readOnly),
        clearPassword: false,
      };
    }

    function guardrailsDraftFromSnapshot(guardrails) {
      const g = guardrails || {};
      return {
        readOnly: Boolean(g.readOnly),
        writeApproval: g.writeApproval !== false,
        toolsEnabled: g.toolsEnabled !== false,
        allowDestructive: Boolean(g.allowDestructive),
        maxKeys: String(g.maxKeys ?? 500),
        poolMin: String(g.poolMin ?? 2),
        poolMax: String(g.poolMax ?? 16),
        commandTimeoutMs: String(g.commandTimeoutMs ?? 3000),
      };
    }

    function isGuardrailsDirty(draft, snapshot) {
      if (!draft || !snapshot || !snapshot.guardrails) return false;
      const base = guardrailsDraftFromSnapshot(snapshot.guardrails);
      return draft.readOnly !== base.readOnly
        || draft.writeApproval !== base.writeApproval
        || draft.toolsEnabled !== base.toolsEnabled
        || draft.allowDestructive !== base.allowDestructive
        || String(draft.maxKeys).trim() !== base.maxKeys
        || String(draft.poolMin).trim() !== base.poolMin
        || String(draft.poolMax).trim() !== base.poolMax
        || String(draft.commandTimeoutMs).trim() !== base.commandTimeoutMs;
    }

    function buildConnectionPayload(draft, t) {
      const name = String(draft.name || '').trim();
      if (!name) return { error: t('errNameRequired') };
      const url = String(draft.url || '').trim();
      const host = String(draft.host || '').trim();
      if (!url && !host) return { error: t('errTargetRequired') };

      const conn = { name, readOnly: Boolean(draft.readOnly) };
      if (url) conn.url = url;

      const portRaw = String(draft.port || '').trim();
      if (portRaw) {
        const portNum = Number(portRaw);
        if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
          return { error: t('errPortRange') };
        }
        conn.port = portNum;
      }
      const dbRaw = String(draft.db || '').trim();
      if (dbRaw) {
        const dbNum = Number(dbRaw);
        if (!Number.isInteger(dbNum) || dbNum < 0) {
          return { error: t('errDbRange') };
        }
        conn.db = dbNum;
      }
      const username = String(draft.username || '').trim();
      if (username) conn.username = username;
      const keyPrefix = String(draft.keyPrefix || '').trim();
      if (keyPrefix) conn.keyPrefix = keyPrefix;
      if (draft.tls) conn.tls = true;
      if (draft.password && !draft.clearPassword) {
        conn.password = draft.password;
      }
      return { connection: conn };
    }

    function buildGuardrailsPayload(draft, revision, t) {
      const maxKeys = Number(String(draft.maxKeys || '').trim());
      if (!Number.isInteger(maxKeys) || maxKeys < 1 || maxKeys > 100000) {
        return { error: t('errMaxKeysRange') };
      }
      const poolMin = Number(String(draft.poolMin || '').trim());
      const poolMax = Number(String(draft.poolMax || '').trim());
      if (!Number.isInteger(poolMin) || poolMin < 0 || poolMin > 64
        || !Number.isInteger(poolMax) || poolMax < 1 || poolMax > 256
        || poolMin > poolMax) {
        return { error: t('errPoolRange') };
      }
      const commandTimeoutMs = Number(String(draft.commandTimeoutMs || '').trim());
      if (!Number.isInteger(commandTimeoutMs) || commandTimeoutMs < 100 || commandTimeoutMs > 600000) {
        return { error: t('errTimeoutRange') };
      }
      return {
        payload: {
          readOnly: Boolean(draft.readOnly),
          writeApproval: Boolean(draft.writeApproval),
          toolsEnabled: Boolean(draft.toolsEnabled),
          allowDestructive: Boolean(draft.allowDestructive),
          maxKeys,
          poolMin,
          poolMax,
          commandTimeoutMs,
          revision,
        },
      };
    }

    function resolveApiUrl(route) {
      const base = (typeof document !== 'undefined' && document && document.baseURI)
        ? document.baseURI
        : 'http://127.0.0.1/';
      return new URL(route, base).toString();
    }

    async function apiRequest(action, args, lang, signal) {
      const t = key => textFor(key, lang);
      const makeInit = () => (action
        ? {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
            'X-DSH-REDIS': '1',
          },
          body: JSON.stringify({ action, ...(args || {}) }),
          signal,
        }
        : {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { 'X-DSH-REDIS': '1' },
          signal,
        });

      async function send(route) {
        const response = await fetch(resolveApiUrl(route), makeInit());
        const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase();
        let data = null;
        let parsedJson = false;
        try {
          data = await response.json();
          parsedJson = data !== null && typeof data === 'object';
        } catch {
          parsedJson = false;
        }
        return { response, data, parsedJson, contentType };
      }

      let result = await send(activeRoute);
      const isRouteMissing404 =
        result.response.status === 404 &&
        activeRoute === PRIMARY_ROUTE &&
        (!action || !result.parsedJson || (!result.data?.error && !result.data?.code && !result.data?.snapshot));

      if (isRouteMissing404) {
        const fallback = await send(FALLBACK_ROUTE);
        if (fallback.response.status !== 404 || fallback.parsedJson) {
          activeRoute = FALLBACK_ROUTE;
          result = fallback;
        }
      }

      const { response, data, parsedJson } = result;
      if (!parsedJson) {
        throw new Error(response.status === 401 ? t('errSession') : t('errLoad'));
      }
      if (!response.ok) {
        let message = data.error || '';
        if (data.code === 'conflict') message = t('errConflict');
        else if (data.code === 'readonly') message = t('errReadonly');
        else if (data.code === 'not_found' && lang === 'en') message = t('errNotFound');
        if (!message) message = t('errRequestFailed');
        const err = new Error(message);
        err.code = data.code;
        err.status = response.status;
        if (data.snapshot) err.snapshot = data.snapshot;
        throw err;
      }
      return data;
    }

    const SETTINGS_CSS = `
.dsh-redis-root {
  --rd-text: var(--dsw-alias-label-primary, #1f2329);
  --rd-text-secondary: var(--dsw-alias-label-secondary, #646a73);
  --rd-text-tertiary: var(--dsw-alias-label-tertiary, #8f959e);
  --rd-card-fill: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-1, rgba(127, 127, 127, 0.04)));
  --rd-card-stroke: var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l3, rgba(127, 127, 127, 0.22)));
  --rd-surface: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.08)));
  --rd-hover: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.12));
  --rd-accent: var(--dsw-alias-border-selected, var(--dsh-plugin-workbench-accent, #4f6bdb));
  --rd-error: var(--dsw-alias-state-error-primary, #cf3636);
  --rd-success: var(--dsw-alias-state-success-primary, #1f884d);
  --rd-warning: var(--dsw-alias-state-warning-primary, #b26a00);
  --rd-radius: var(--dsw-radius-xl, 12px);
  --rd-input-bg: var(--dsw-specific-input-major, var(--dsw-alias-bg-base, transparent));
  box-sizing: border-box;
  color: var(--rd-text);
  font-family: var(--dsh-font-family-content, system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif);
  font-size: 14px;
  line-height: 1.55;
  width: 100%;
  max-width: 860px;
  margin: 0 auto;
  padding: 20px 24px 32px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.dsh-redis-root[data-surface="bundle"] {
  max-width: 100%;
  padding: 6px 0 8px;
}
.dsh-redis-root *, .dsh-redis-root *::before, .dsh-redis-root *::after {
  box-sizing: border-box;
}
@media (prefers-color-scheme: dark) {
  .dsh-redis-root {
    --rd-text: var(--dsw-alias-label-primary, #eceef2);
    --rd-text-secondary: var(--dsw-alias-label-secondary, #a2a9b5);
    --rd-text-tertiary: var(--dsw-alias-label-tertiary, #7b8391);
  }
}
.dsh-redis-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px 16px;
}
.dsh-redis-header-text {
  min-width: 0;
  flex: 1 1 280px;
}
.dsh-redis-title {
  margin: 0;
  font-size: 20px;
  font-weight: 650;
  line-height: 1.3;
  letter-spacing: -0.015em;
  color: var(--rd-text);
}
.dsh-redis-root[data-surface="bundle"] .dsh-redis-title {
  font-size: 16px;
}
.dsh-redis-subtitle {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--rd-text-secondary);
}
.dsh-redis-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.dsh-redis-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 32px;
  padding: 5px 12px;
  border-radius: 8px;
  border: 1px solid var(--rd-card-stroke);
  background: var(--rd-card-fill);
  color: var(--rd-text);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.4;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, opacity 0.14s ease;
}
.dsh-redis-btn:hover:not(:disabled) {
  background: var(--rd-hover);
}
.dsh-redis-btn:focus-visible {
  outline: 2px solid var(--rd-accent);
  outline-offset: 2px;
}
.dsh-redis-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
.dsh-redis-btn.is-primary {
  background: var(--rd-accent);
  border-color: var(--rd-accent);
  color: #fff;
}
.dsh-redis-btn.is-primary:hover:not(:disabled) {
  opacity: 0.9;
}
.dsh-redis-btn.is-danger {
  color: var(--rd-error);
  border-color: color-mix(in srgb, var(--rd-error) 35%, var(--rd-card-stroke));
}
.dsh-redis-btn.is-danger:hover:not(:disabled) {
  background: color-mix(in srgb, var(--rd-error) 12%, transparent);
}
.dsh-redis-btn.is-sm {
  min-height: 28px;
  padding: 3px 10px;
  font-size: 12px;
}
.dsh-redis-banner {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid var(--rd-card-stroke);
  background: var(--rd-surface);
  font-size: 13px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.dsh-redis-banner.is-info {
  border-color: color-mix(in srgb, var(--rd-accent) 32%, var(--rd-card-stroke));
  background: color-mix(in srgb, var(--rd-accent) 9%, var(--rd-card-fill));
}
.dsh-redis-banner.is-success {
  color: var(--rd-success);
  border-color: color-mix(in srgb, var(--rd-success) 35%, var(--rd-card-stroke));
  background: color-mix(in srgb, var(--rd-success) 10%, var(--rd-card-fill));
}
.dsh-redis-banner.is-error {
  color: var(--rd-error);
  border-color: color-mix(in srgb, var(--rd-error) 40%, var(--rd-card-stroke));
  background: color-mix(in srgb, var(--rd-error) 10%, var(--rd-card-fill));
}
.dsh-redis-banner.is-warn {
  color: var(--rd-warning);
  border-color: color-mix(in srgb, var(--rd-warning) 35%, var(--rd-card-stroke));
  background: color-mix(in srgb, var(--rd-warning) 10%, var(--rd-card-fill));
}
.dsh-redis-banner-body {
  flex: 1 1 auto;
  min-width: 0;
}
.dsh-redis-banner-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.dsh-redis-section {
  border: 1px solid var(--rd-card-stroke);
  border-radius: var(--rd-radius);
  background: var(--rd-card-fill);
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.dsh-redis-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
}
.dsh-redis-section-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--rd-text);
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.dsh-redis-section-desc {
  margin: 2px 0 0;
  font-size: 12.5px;
  color: var(--rd-text-secondary);
}
.dsh-redis-count {
  font-size: 12px;
  font-weight: 500;
  color: var(--rd-text-secondary);
  background: var(--rd-surface);
  padding: 1px 8px;
  border-radius: 999px;
}
.dsh-redis-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.dsh-redis-conn-card {
  border: 1px solid var(--rd-card-stroke);
  border-radius: 10px;
  background: var(--rd-surface);
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dsh-redis-conn-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
}
.dsh-redis-conn-meta {
  min-width: 0;
  flex: 1 1 240px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dsh-redis-conn-name-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.dsh-redis-conn-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--rd-text);
  overflow-wrap: anywhere;
}
.dsh-redis-conn-target {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  color: var(--rd-text-secondary);
  overflow-wrap: anywhere;
}
.dsh-redis-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.5;
  background: var(--rd-card-fill);
  border: 1px solid var(--rd-card-stroke);
  color: var(--rd-text-secondary);
}
.dsh-redis-pill.is-accent {
  color: var(--rd-accent);
  border-color: color-mix(in srgb, var(--rd-accent) 35%, transparent);
  background: color-mix(in srgb, var(--rd-accent) 12%, transparent);
}
.dsh-redis-pill.is-warn {
  color: var(--rd-warning);
  border-color: color-mix(in srgb, var(--rd-warning) 30%, transparent);
  background: color-mix(in srgb, var(--rd-warning) 10%, transparent);
}
.dsh-redis-pill.is-ok {
  color: var(--rd-success);
  border-color: color-mix(in srgb, var(--rd-success) 30%, transparent);
  background: color-mix(in srgb, var(--rd-success) 10%, transparent);
}
.dsh-redis-test-result {
  font-size: 12.5px;
  line-height: 1.5;
  padding: 7px 10px;
  border-radius: 8px;
  overflow-wrap: anywhere;
  border: 1px solid var(--rd-card-stroke);
  background: var(--rd-card-fill);
}
.dsh-redis-test-result.is-ok {
  color: var(--rd-success);
  border-color: color-mix(in srgb, var(--rd-success) 32%, var(--rd-card-stroke));
  background: color-mix(in srgb, var(--rd-success) 8%, var(--rd-card-fill));
}
.dsh-redis-test-result.is-err {
  color: var(--rd-error);
  border-color: color-mix(in srgb, var(--rd-error) 35%, var(--rd-card-stroke));
  background: color-mix(in srgb, var(--rd-error) 8%, var(--rd-card-fill));
}
.dsh-redis-confirm-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--rd-error) 35%, var(--rd-card-stroke));
  background: color-mix(in srgb, var(--rd-error) 7%, var(--rd-card-fill));
  font-size: 12.5px;
}
.dsh-redis-empty {
  text-align: center;
  padding: 24px 16px;
  border: 1px dashed var(--rd-card-stroke);
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.dsh-redis-empty-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}
.dsh-redis-empty-hint {
  margin: 0;
  font-size: 12.5px;
  color: var(--rd-text-secondary);
  max-width: 480px;
}
.dsh-redis-form-card {
  border: 1px solid color-mix(in srgb, var(--rd-accent) 45%, var(--rd-card-stroke));
  border-radius: 10px;
  background: var(--rd-surface);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.dsh-redis-form-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.dsh-redis-form-title {
  margin: 0;
  font-size: 14.5px;
  font-weight: 600;
}
.dsh-redis-grid-2 {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  align-items: start;
  gap: 12px;
}
.dsh-redis-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
.dsh-redis-label {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--rd-text);
}
.dsh-redis-input,
.dsh-redis-select {
  width: 100%;
  min-width: 0;
  min-height: 34px;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid var(--rd-card-stroke);
  background: var(--rd-input-bg);
  color: var(--rd-text);
  font: inherit;
  font-size: 13px;
  line-height: 1.45;
}
.dsh-redis-input:focus,
.dsh-redis-select:focus {
  outline: none;
  border-color: var(--rd-accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--rd-accent) 20%, transparent);
}
.dsh-redis-input:disabled,
.dsh-redis-select:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.dsh-redis-hint {
  font-size: 12px;
  color: var(--rd-text-tertiary);
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.dsh-redis-checkbox-row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--rd-text);
  cursor: pointer;
  user-select: none;
}
.dsh-redis-checkbox-row input[type="checkbox"] {
  width: 15px;
  height: 15px;
  margin: 0;
  accent-color: var(--rd-accent);
  flex-shrink: 0;
}
.dsh-redis-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--rd-surface);
  border: 1px solid var(--rd-card-stroke);
}
.dsh-redis-toggle-copy {
  min-width: 0;
  flex: 1 1 auto;
}
.dsh-redis-toggle-title {
  font-size: 13.5px;
  font-weight: 550;
  color: var(--rd-text);
}
.dsh-redis-toggle-desc {
  margin-top: 2px;
  font-size: 12px;
  color: var(--rd-text-secondary);
  line-height: 1.45;
}
.dsh-redis-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  cursor: pointer;
}
.dsh-redis-switch input {
  position: absolute;
  opacity: 0;
  width: 38px;
  height: 22px;
  margin: 0;
  cursor: pointer;
}
.dsh-redis-switch-track {
  width: 38px;
  height: 22px;
  border-radius: 999px;
  background: var(--rd-card-stroke);
  padding: 2px;
  display: block;
  transition: background-color 0.15s ease;
}
.dsh-redis-switch-track::before {
  content: "";
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.22);
  transition: transform 0.15s ease;
}
.dsh-redis-switch input:checked + .dsh-redis-switch-track {
  background: var(--rd-accent);
}
.dsh-redis-switch input:checked + .dsh-redis-switch-track::before {
  transform: translateX(16px);
}
.dsh-redis-switch input:focus-visible + .dsh-redis-switch-track {
  outline: 2px solid var(--rd-accent);
  outline-offset: 2px;
}
.dsh-redis-switch input:disabled + .dsh-redis-switch-track {
  opacity: 0.45;
  cursor: not-allowed;
}
.dsh-redis-form-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding-top: 4px;
}
.dsh-redis-loading {
  padding: 32px 16px;
  text-align: center;
  color: var(--rd-text-secondary);
  font-size: 13.5px;
}
`;

    function ensureStyleInjected() {
      if (typeof document === 'undefined' || !document || !document.head) return null;
      const existing = document.getElementById(STYLE_ID);
      if (existing) return existing;
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = SETTINGS_CSS;
      document.head.appendChild(style);
      return style;
    }

    function RedisSettingsPanel({ surface = 'section' } = {}) {
      const lang = useLocale();
      const t = key => textFor(key, lang);

      const [snapshot, setSnapshot] = useState(null);
      const [loading, setLoading] = useState(true);
      const [busy, setBusy] = useState('');
      const [error, setError] = useState('');
      const [errorCode, setErrorCode] = useState('');
      const [notice, setNotice] = useState('');

      const [formOpen, setFormOpen] = useState(false);
      const [editingOriginalName, setEditingOriginalName] = useState(null);
      const [editingPasswordSource, setEditingPasswordSource] = useState('none');
      const [connDraft, setConnDraft] = useState(() => draftFromConnection(null));
      const [formError, setFormError] = useState('');
      const [draftTest, setDraftTest] = useState(null);

      const [connTests, setConnTests] = useState({});
      const [confirmDeleteName, setConfirmDeleteName] = useState('');

      const [grDraft, setGrDraft] = useState(() => guardrailsDraftFromSnapshot(null));
      const [grError, setGrError] = useState('');

      const mountedRef = useRef(true);
      const loadAbortRef = useRef(null);

      const grDirty = isGuardrailsDirty(grDraft, snapshot);
      const isDirty = formOpen || grDirty;
      const anyConnTesting = Object.values(connTests).some(item => item && item.loading);

      useEffect(() => {
        ensureStyleInjected();
        mountedRef.current = true;
        return () => {
          mountedRef.current = false;
          if (loadAbortRef.current) {
            try { loadAbortRef.current.abort(); } catch {}
          }
        };
      }, []);

      async function loadSnapshot({ resetGuardrails = true } = {}) {
        if (loadAbortRef.current) {
          try { loadAbortRef.current.abort(); } catch {}
        }
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        loadAbortRef.current = controller;
        setLoading(prev => prev || !snapshot);
        setBusy('refresh');
        setError('');
        setErrorCode('');
        try {
          const data = await apiRequest(null, null, currentLang, controller?.signal);
          if (!mountedRef.current) return;
          const nextSnap = data.snapshot || null;
          setSnapshot(nextSnap);
          if (nextSnap && (resetGuardrails || !isGuardrailsDirty(grDraft, nextSnap))) {
            setGrDraft(guardrailsDraftFromSnapshot(nextSnap.guardrails));
          }
        } catch (err) {
          if (err && err.name === 'AbortError') return;
          if (!mountedRef.current) return;
          setError(err?.message || t('errLoad'));
          setErrorCode(err?.code || '');
        } finally {
          if (mountedRef.current) {
            setLoading(false);
            setBusy(prev => (prev === 'refresh' ? '' : prev));
          }
        }
      }

      useEffect(() => {
        void loadSnapshot({ resetGuardrails: true });
      }, []);

      const writable = snapshot ? snapshot.writable !== false : false;
      const connections = Array.isArray(snapshot?.connections) ? snapshot.connections : [];

      function openAddForm() {
        setFormError('');
        setDraftTest(null);
        setConfirmDeleteName('');
        setEditingOriginalName(null);
        setEditingPasswordSource('none');
        setConnDraft(draftFromConnection(null));
        setFormOpen(true);
      }

      function openEditForm(conn) {
        setFormError('');
        setDraftTest(null);
        setConfirmDeleteName('');
        setEditingOriginalName(conn.name);
        setEditingPasswordSource(conn.passwordSource || 'none');
        setConnDraft(draftFromConnection(conn));
        setFormOpen(true);
      }

      function closeForm() {
        setFormOpen(false);
        setFormError('');
        setDraftTest(null);
        setEditingOriginalName(null);
        setEditingPasswordSource('none');
      }

      function updateConnField(key, value) {
        setConnDraft(prev => ({ ...prev, [key]: value }));
        setFormError('');
      }

      async function handleTestSaved(connName) {
        setConnTests(prev => ({ ...prev, [connName]: { loading: true } }));
        try {
          const data = await apiRequest('testConnection', { name: connName }, currentLang);
          if (!mountedRef.current) return;
          const test = data.test || { ok: false, error: t('errRequestFailed') };
          setConnTests(prev => ({ ...prev, [connName]: { loading: false, ...test } }));
          if (data.snapshot) setSnapshot(data.snapshot);
        } catch (err) {
          if (!mountedRef.current) return;
          setConnTests(prev => ({
            ...prev,
            [connName]: { loading: false, ok: false, error: err?.message || t('errRequestFailed') },
          }));
        }
      }

      async function handleTestDraft() {
        const built = buildConnectionPayload(connDraft, t);
        if (built.error) {
          setFormError(built.error);
          return;
        }
        setFormError('');
        setDraftTest({ loading: true });
        setBusy('test-draft');
        try {
          const payload = { connection: built.connection };
          if (editingOriginalName) payload.originalName = editingOriginalName;
          if (connDraft.clearPassword) payload.clearPassword = true;
          const data = await apiRequest('testConnection', payload, currentLang);
          if (!mountedRef.current) return;
          const test = data.test || { ok: false, error: t('errRequestFailed') };
          setDraftTest({ loading: false, ...test });
          if (data.snapshot) setSnapshot(data.snapshot);
        } catch (err) {
          if (!mountedRef.current) return;
          setDraftTest({ loading: false, ok: false, error: err?.message || t('errRequestFailed') });
        } finally {
          if (mountedRef.current) setBusy('');
        }
      }

      async function handleSaveConnection(event) {
        if (event && typeof event.preventDefault === 'function') event.preventDefault();
        if (!writable || !snapshot) return;
        const built = buildConnectionPayload(connDraft, t);
        if (built.error) {
          setFormError(built.error);
          return;
        }
        setFormError('');
        setError('');
        setErrorCode('');
        setNotice('');
        setBusy('save-conn');
        try {
          const payload = { connection: built.connection, revision: snapshot.revision };
          if (editingOriginalName) payload.originalName = editingOriginalName;
          if (connDraft.clearPassword) payload.clearPassword = true;
          const data = await apiRequest('saveConnection', payload, currentLang);
          if (!mountedRef.current) return;
          if (data.snapshot) {
            setSnapshot(data.snapshot);
            if (!grDirty) {
              setGrDraft(guardrailsDraftFromSnapshot(data.snapshot.guardrails));
            }
          }
          setConnTests(prev => {
            const next = { ...prev };
            delete next[built.connection.name];
            if (editingOriginalName) delete next[editingOriginalName];
            return next;
          });
          closeForm();
          setNotice(t('noticeConnSaved'));
        } catch (err) {
          if (!mountedRef.current) return;
          if (err?.code === 'conflict') {
            setError(err.message);
            setErrorCode('conflict');
          } else {
            setFormError(err?.message || t('errRequestFailed'));
          }
        } finally {
          if (mountedRef.current) setBusy('');
        }
      }

      async function handleRemoveConnection(connName) {
        if (!writable || !snapshot) return;
        setError('');
        setErrorCode('');
        setNotice('');
        setBusy('remove-conn');
        try {
          const data = await apiRequest('removeConnection', {
            name: connName,
            revision: snapshot.revision,
          }, currentLang);
          if (!mountedRef.current) return;
          if (data.snapshot) {
            setSnapshot(data.snapshot);
            if (!grDirty) {
              setGrDraft(guardrailsDraftFromSnapshot(data.snapshot.guardrails));
            }
          }
          setConfirmDeleteName('');
          if (editingOriginalName === connName) closeForm();
          setConnTests(prev => {
            const next = { ...prev };
            delete next[connName];
            return next;
          });
          setNotice(t('noticeConnRemoved'));
        } catch (err) {
          if (!mountedRef.current) return;
          setError(err?.message || t('errRequestFailed'));
          setErrorCode(err?.code || '');
        } finally {
          if (mountedRef.current) setBusy('');
        }
      }

      async function handleSaveGuardrails(event) {
        if (event && typeof event.preventDefault === 'function') event.preventDefault();
        if (!writable || !snapshot) return;
        const built = buildGuardrailsPayload(grDraft, snapshot.revision, t);
        if (built.error) {
          setGrError(built.error);
          return;
        }
        setGrError('');
        setError('');
        setErrorCode('');
        setNotice('');
        setBusy('save-guardrails');
        try {
          const data = await apiRequest('saveGuardrails', built.payload, currentLang);
          if (!mountedRef.current) return;
          if (data.snapshot) {
            setSnapshot(data.snapshot);
            setGrDraft(guardrailsDraftFromSnapshot(data.snapshot.guardrails));
          }
          setNotice(t('noticeGuardrailsSaved'));
        } catch (err) {
          if (!mountedRef.current) return;
          if (err?.code === 'conflict') {
            setError(err.message);
            setErrorCode('conflict');
          } else {
            setGrError(err?.message || t('errRequestFailed'));
          }
        } finally {
          if (mountedRef.current) setBusy('');
        }
      }

      function renderTestOutcome(state) {
        if (!state) return null;
        if (state.loading) {
          return h('div', { className: 'dsh-redis-test-result', role: 'status' }, t('btnTesting'));
        }
        if (state.ok) {
          const parts = ['✅ ' + t('testOk')];
          if (typeof state.durationMs === 'number') parts.push(state.durationMs + 'ms');
          return h('div', { className: 'dsh-redis-test-result is-ok', role: 'status' }, parts.join(' · '));
        }
        const duration = typeof state.durationMs === 'number' ? ' (' + state.durationMs + 'ms)' : '';
        return h(
          'div',
          { className: 'dsh-redis-test-result is-err', role: 'alert' },
          '❌ ' + t('testFailed') + duration + (state.error ? ': ' + state.error : '')
        );
      }

      function renderToggle(title, desc, checked, onChange, disabled) {
        return h('div', { className: 'dsh-redis-toggle-row' },
          h('div', { className: 'dsh-redis-toggle-copy' },
            h('div', { className: 'dsh-redis-toggle-title' }, title),
            h('div', { className: 'dsh-redis-toggle-desc' }, desc),
          ),
          h('label', { className: 'dsh-redis-switch' },
            h('input', {
              type: 'checkbox',
              checked: !!checked,
              disabled: !!disabled,
              onChange: (event) => onChange(event.target.checked),
            }),
            h('span', { className: 'dsh-redis-switch-track' }),
          ),
        );
      }

      function renderConnectionForm() {
        if (!formOpen) return null;
        const showClearPassword = Boolean(editingOriginalName) && editingPasswordSource === 'config';
        const passwordPlaceholder = editingOriginalName
          ? (editingPasswordSource === 'config'
            ? t('pwdPlaceholderKeep')
            : t('pwdPlaceholderEnv'))
          : t('pwdPlaceholderNew');
        return h('div', { className: 'dsh-redis-form-card' },
          h('div', { className: 'dsh-redis-form-head' },
            h('h4', { className: 'dsh-redis-form-title' },
              editingOriginalName ? t('formEditTitle') : t('formAddTitle')),
            h('button', {
              type: 'button',
              className: 'dsh-redis-btn is-sm',
              onClick: closeForm,
            }, t('btnCancel')),
          ),
          h('div', { className: 'dsh-redis-grid-2' },
            h('div', { className: 'dsh-redis-field' },
              h('label', { className: 'dsh-redis-label' }, t('fieldName')),
              h('input', {
                className: 'dsh-redis-input',
                value: connDraft.name,
                placeholder: t('fieldNamePlaceholder'),
                onChange: (event) => updateConnField('name', event.target.value),
              }),
            ),
            h('div', { className: 'dsh-redis-field' },
              h('label', { className: 'dsh-redis-label' }, t('fieldUrl')),
              h('input', {
                className: 'dsh-redis-input',
                value: connDraft.url,
                placeholder: t('fieldUrlPlaceholder'),
                onChange: (event) => updateConnField('url', event.target.value),
              }),
              h('div', { className: 'dsh-redis-hint' }, t('fieldUrlHint')),
            ),
          ),
          h('div', { className: 'dsh-redis-grid-2' },
            h('div', { className: 'dsh-redis-field' },
              h('label', { className: 'dsh-redis-label' }, t('fieldHost')),
              h('input', {
                className: 'dsh-redis-input',
                value: connDraft.host,
                placeholder: t('fieldHostPlaceholder'),
                onChange: (event) => updateConnField('host', event.target.value),
              }),
            ),
            h('div', { className: 'dsh-redis-field' },
              h('label', { className: 'dsh-redis-label' }, t('fieldPort')),
              h('input', {
                className: 'dsh-redis-input',
                value: connDraft.port,
                placeholder: t('fieldPortPlaceholder'),
                onChange: (event) => updateConnField('port', event.target.value),
              }),
            ),
          ),
          h('div', { className: 'dsh-redis-grid-2' },
            h('div', { className: 'dsh-redis-field' },
              h('label', { className: 'dsh-redis-label' }, t('fieldUsername')),
              h('input', {
                className: 'dsh-redis-input',
                value: connDraft.username,
                placeholder: t('fieldUsernamePlaceholder'),
                onChange: (event) => updateConnField('username', event.target.value),
              }),
            ),
            h('div', { className: 'dsh-redis-field' },
              h('label', { className: 'dsh-redis-label' }, t('fieldPassword')),
              h('input', {
                className: 'dsh-redis-input',
                type: 'password',
                value: connDraft.password,
                placeholder: passwordPlaceholder,
                onChange: (event) => updateConnField('password', event.target.value),
              }),
              h('div', { className: 'dsh-redis-hint' },
                t('pwdEnvHintPrefix') + ' ' + passwordEnvName(connDraft.name || 'NOME') + t('pwdEnvHintSuffix')),
              showClearPassword
                ? h('label', { className: 'dsh-redis-checkbox-row' },
                  h('input', {
                    type: 'checkbox',
                    checked: Boolean(connDraft.clearPassword),
                    onChange: (event) => updateConnField('clearPassword', event.target.checked),
                  }),
                  t('clearPasswordLabel'),
                )
                : null,
            ),
          ),
          h('div', { className: 'dsh-redis-grid-2' },
            h('div', { className: 'dsh-redis-field' },
              h('label', { className: 'dsh-redis-label' }, t('fieldDb')),
              h('input', {
                className: 'dsh-redis-input',
                value: connDraft.db,
                placeholder: t('fieldDbPlaceholder'),
                onChange: (event) => updateConnField('db', event.target.value),
              }),
            ),
            h('div', { className: 'dsh-redis-field' },
              h('label', { className: 'dsh-redis-label' }, t('fieldKeyPrefix')),
              h('input', {
                className: 'dsh-redis-input',
                value: connDraft.keyPrefix,
                placeholder: t('fieldKeyPrefixPlaceholder'),
                onChange: (event) => updateConnField('keyPrefix', event.target.value),
              }),
              h('div', { className: 'dsh-redis-hint' }, t('fieldKeyPrefixHint')),
            ),
          ),
          h('div', { className: 'dsh-redis-grid-2' },
            h('label', { className: 'dsh-redis-checkbox-row' },
              h('input', {
                type: 'checkbox',
                checked: Boolean(connDraft.tls),
                onChange: (event) => updateConnField('tls', event.target.checked),
              }),
              t('fieldTls') + ' — ' + (connDraft.tls ? t('tlsOn') : t('tlsOff')),
            ),
            h('label', { className: 'dsh-redis-checkbox-row' },
              h('input', {
                type: 'checkbox',
                checked: Boolean(connDraft.readOnly),
                onChange: (event) => updateConnField('readOnly', event.target.checked),
              }),
              t('fieldConnReadOnly'),
            ),
          ),
          formError
            ? h('div', { className: 'dsh-redis-banner is-error', role: 'alert' },
              h('div', { className: 'dsh-redis-banner-body' }, formError))
            : null,
          draftTest ? renderTestOutcome(draftTest) : null,
          h('div', { className: 'dsh-redis-form-footer' },
            h('button', {
              type: 'button',
              className: 'dsh-redis-btn',
              onClick: () => void handleTestDraft(),
              disabled: busy !== '',
            }, t('btnTestDraft')),
            h('button', {
              type: 'button',
              className: 'dsh-redis-btn is-primary',
              onClick: (event) => void handleSaveConnection(event),
              disabled: !writable || busy !== '',
            }, busy === 'save-conn' ? t('btnSaving') : t('btnSaveConn')),
          ),
        );
      }

      function renderConnectionCard(conn) {
        const test = connTests[conn.name];
        return h('div', { className: 'dsh-redis-conn-card' },
          h('div', { className: 'dsh-redis-conn-top' },
            h('div', { className: 'dsh-redis-conn-meta' },
              h('div', { className: 'dsh-redis-conn-name-row' },
                h('span', { className: 'dsh-redis-conn-name' }, conn.name),
                conn.readOnly === true ? h('span', { className: 'dsh-redis-pill is-warn' }, t('badgeReadOnly')) : null,
                conn.tls === true ? h('span', { className: 'dsh-redis-pill is-accent' }, t('badgeTls')) : null,
                conn.keyPrefix
                  ? h('span', { className: 'dsh-redis-pill' }, t('badgePrefix') + ' ' + conn.keyPrefix)
                  : null,
                conn.passwordSource === 'config'
                  ? h('span', { className: 'dsh-redis-pill' }, t('badgePwdSaved'))
                  : null,
                conn.passwordSource === 'env'
                  ? h('span', { className: 'dsh-redis-pill' }, t('badgePwdEnv'))
                  : null,
              ),
              h('div', { className: 'dsh-redis-conn-target' }, formatTarget(conn)),
            ),
            h('div', { className: 'dsh-redis-actions' },
              h('button', {
                type: 'button',
                className: 'dsh-redis-btn is-sm',
                disabled: !test || test.loading,
                onClick: () => void handleTestSaved(conn.name),
              }, test && test.loading ? t('btnTesting') : t('btnTest')),
              h('button', {
                type: 'button',
                className: 'dsh-redis-btn is-sm',
                onClick: () => openEditForm(conn),
                disabled: busy !== '',
              }, t('btnEdit')),
              h('button', {
                type: 'button',
                className: 'dsh-redis-btn is-sm is-danger',
                disabled: !writable || busy !== '',
                onClick: () => setConfirmDeleteName(conn.name),
              }, t('btnDelete')),
            ),
          ),
          test ? renderTestOutcome(test) : null,
          confirmDeleteName === conn.name
            ? h('div', { className: 'dsh-redis-confirm-bar' },
              h('span', {}, t('deletePrompt') + ': ' + conn.name),
              h('div', { className: 'dsh-redis-actions' },
                h('button', {
                  type: 'button',
                  className: 'dsh-redis-btn is-sm',
                  onClick: () => setConfirmDeleteName(''),
                }, t('btnCancel')),
                h('button', {
                  type: 'button',
                  className: 'dsh-redis-btn is-sm is-danger',
                  onClick: () => void handleRemoveConnection(conn.name),
                }, t('btnConfirmDelete')),
              ),
            )
            : null,
        );
      }

      function renderGuardrails() {
        return h('div', { className: 'dsh-redis-section' },
          h('div', { className: 'dsh-redis-section-head' },
            h('div', {},
              h('h3', { className: 'dsh-redis-section-title' }, t('guardrailsHeading')),
              h('p', { className: 'dsh-redis-section-desc' }, t('guardrailsSubtitle')),
            ),
            grDirty ? h('span', { className: 'dsh-redis-pill is-warn' }, t('unsavedBadge')) : null,
          ),
          renderToggle(
            t('grReadOnly'),
            t('grReadOnlyDesc'),
            grDraft.readOnly,
            (checked) => setGrDraft(prev => ({ ...prev, readOnly: checked })),
            !writable,
          ),
          renderToggle(
            t('grWriteApproval'),
            t('grWriteApprovalDesc'),
            grDraft.writeApproval,
            (checked) => setGrDraft(prev => ({ ...prev, writeApproval: checked })),
            !writable,
          ),
          renderToggle(
            t('grToolsEnabled'),
            t('grToolsEnabledDesc'),
            grDraft.toolsEnabled,
            (checked) => setGrDraft(prev => ({ ...prev, toolsEnabled: checked })),
            !writable,
          ),
          renderToggle(
            t('grDestructive'),
            t('grDestructiveDesc'),
            grDraft.allowDestructive,
            (checked) => setGrDraft(prev => ({ ...prev, allowDestructive: checked })),
            !writable,
          ),
          h('div', { className: 'dsh-redis-grid-2' },
            h('div', { className: 'dsh-redis-field' },
              h('label', { className: 'dsh-redis-label' }, t('grMaxKeys')),
              h('input', {
                className: 'dsh-redis-input',
                value: grDraft.maxKeys,
                disabled: !writable,
                onChange: (event) => setGrDraft(prev => ({ ...prev, maxKeys: event.target.value })),
              }),
              h('div', { className: 'dsh-redis-hint' }, t('grMaxKeysHint')),
            ),
            h('div', { className: 'dsh-redis-field' },
              h('label', { className: 'dsh-redis-label' }, t('grTimeout')),
              h('input', {
                className: 'dsh-redis-input',
                value: grDraft.commandTimeoutMs,
                disabled: !writable,
                onChange: (event) => setGrDraft(prev => ({ ...prev, commandTimeoutMs: event.target.value })),
              }),
              h('div', { className: 'dsh-redis-hint' }, t('grTimeoutHint')),
            ),
          ),
          h('div', { className: 'dsh-redis-grid-2' },
            h('div', { className: 'dsh-redis-field' },
              h('label', { className: 'dsh-redis-label' }, t('grPoolMin')),
              h('input', {
                className: 'dsh-redis-input',
                value: grDraft.poolMin,
                disabled: !writable,
                onChange: (event) => setGrDraft(prev => ({ ...prev, poolMin: event.target.value })),
              }),
              h('div', { className: 'dsh-redis-hint' }, t('grPoolMinHint')),
            ),
            h('div', { className: 'dsh-redis-field' },
              h('label', { className: 'dsh-redis-label' }, t('grPoolMax')),
              h('input', {
                className: 'dsh-redis-input',
                value: grDraft.poolMax,
                disabled: !writable,
                onChange: (event) => setGrDraft(prev => ({ ...prev, poolMax: event.target.value })),
              }),
              h('div', { className: 'dsh-redis-hint' }, t('grPoolMaxHint')),
            ),
          ),
          grError
            ? h('div', { className: 'dsh-redis-banner is-error', role: 'alert' },
              h('div', { className: 'dsh-redis-banner-body' }, grError))
            : null,
          h('div', { className: 'dsh-redis-form-footer' },
            h('button', {
              type: 'button',
              className: 'dsh-redis-btn',
              disabled: !grDirty || busy !== '',
              onClick: () => setGrDraft(guardrailsDraftFromSnapshot(snapshot?.guardrails)),
            }, t('btnReset')),
            h('button', {
              type: 'button',
              className: 'dsh-redis-btn is-primary',
              disabled: !writable || !grDirty || busy !== '',
              onClick: (event) => void handleSaveGuardrails(event),
            }, busy === 'save-guardrails' ? t('btnSaving') : t('btnSaveGuardrails')),
          ),
        );
      }

      if (loading && !snapshot) {
        return h('div', { className: 'dsh-redis-root', 'data-surface': surface },
          h('div', { className: 'dsh-redis-loading' }, t('loading')));
      }

      return h('div', { className: 'dsh-redis-root', 'data-surface': surface },
        h('div', { className: 'dsh-redis-header' },
          h('div', { className: 'dsh-redis-header-text' },
            h('h2', { className: 'dsh-redis-title' }, t('pageTitle')),
            h('p', { className: 'dsh-redis-subtitle' }, t('pageSubtitle')),
          ),
          h('div', { className: 'dsh-redis-actions' },
            h('button', {
              type: 'button',
              className: 'dsh-redis-btn',
              onClick: () => void loadSnapshot({ resetGuardrails: false }),
              disabled: busy !== '',
            }, busy === 'refresh' ? t('refreshing') : t('refresh')),
            h('button', {
              type: 'button',
              className: 'dsh-redis-btn is-primary',
              onClick: openAddForm,
              disabled: !writable || busy !== '',
            }, t('addConnection')),
          ),
        ),

        !writable
          ? h('div', { className: 'dsh-redis-banner is-warn', role: 'status' },
            h('div', { className: 'dsh-redis-banner-body' }, t('readonlyBanner')))
          : null,

        snapshot && snapshot.implicitLocalDefault
          ? h('div', { className: 'dsh-redis-banner is-info', role: 'status' },
            h('div', { className: 'dsh-redis-banner-body' }, t('localBanner')))
          : null,

        error
          ? h('div', { className: 'dsh-redis-banner is-error', role: 'alert' },
            h('div', { className: 'dsh-redis-banner-body' }, error),
            h('div', { className: 'dsh-redis-banner-actions' },
              h('button', {
                type: 'button',
                className: 'dsh-redis-btn is-sm',
                onClick: () => void loadSnapshot(),
              }, t('retry'))))
          : null,

        notice
          ? h('div', { className: 'dsh-redis-banner is-success', role: 'status' },
            h('div', { className: 'dsh-redis-banner-body' }, notice))
          : null,

        h('div', { className: 'dsh-redis-section' },
          h('div', { className: 'dsh-redis-section-head' },
            h('h3', { className: 'dsh-redis-section-title' }, t('connectionsHeading')),
            h('span', { className: 'dsh-redis-count' }, connections.length + ' ' + t('connectionsCount')),
          ),
          connections.length === 0
            ? h('div', { className: 'dsh-redis-empty' },
              h('p', { className: 'dsh-redis-empty-title' }, t('emptyTitle')),
              h('p', { className: 'dsh-redis-empty-hint' }, t('emptyHint')),
            )
            : h('div', { className: 'dsh-redis-list' }, connections.map(renderConnectionCard)),
          renderConnectionForm(),
        ),

        renderGuardrails(),
      );
    }

    return { RedisSettingsPanel };
  },
});
