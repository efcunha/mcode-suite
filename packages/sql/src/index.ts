/**
 * mcode-sql — plugin de ferramentas de banco de dados de nível engenharia, portado do DSH
 * Harness para o MiniMax Code (a configuração vem de um arquivo JSON do usuário).
 *
 * O plugin exporta apply(ctx, config): registra seis ferramentas voltadas ao modelo (sql_list /
 * sql_query / sql_exec / sql_schema / sql_stats / sql_health), com suporte aos três motores
 * SQLite / MySQL / PostgreSQL e a múltiplas conexões.
 * sql_exec passa por padrão pelo gate de aprovação do host (alinhado à aprovação de envio do
 * dsh-email); o modo readOnly global ou por conexão pode desabilitar a escrita.
 *
 * @module mcode-sql
 */

import { resolveConfig, type SqlConfig, type SqlConnectionConfig } from './config.js'
import { Config as SqlConfigSchema, liveConfig } from './host-config.js'
import { buildSqlTools, summarizeWriteScript, type SqlToolDefinition } from './tools.js'
import { approvalPolicy, approvalProblem, type ApprovalContext } from './approval.js'
import {
  createSqlSettingsBackend,
  installSqlSettingsWeb,
  type SqlHostSettingsProvider,
} from './web.js'

/** Injeção do serviço cordis: apply usa ctx.tools, por isso a declaração explícita é necessária. */
export const Config = SqlConfigSchema
export const name = 'sql'
export const inject = ['tools']

/** Resultado da decisão do `tools/pre-execute` do Harness. */
type SqlPreToolDecision =
  | { kind: 'allow' }
  | { kind: 'deny'; reason: string }
  | { kind: 'ask'; reason?: string }

/** Campos de execução de ferramenta do alpha.5 que a política de aprovação precisa ler. */
interface SqlToolExecution {
  readonly name: string
  readonly arguments: unknown
}

/** Listener waterfall de `tools/pre-execute` do Harness. */
type SqlPreExecuteListener = (
  exec: SqlToolExecution,
  next: () => Promise<SqlPreToolDecision>,
) => Promise<SqlPreToolDecision>

/** Superfície mínima de ctx exigida pelo plugin. */
export interface SqlPluginContext extends ApprovalContext {
  tools: { register(definition: SqlToolDefinition): () => void }
  fiber?: { entry?: { options?: { id?: string } } }
  settings?: unknown
  inject?(deps: readonly string[], callback: (ctx: any) => void): unknown
  effect?(effect: () => (() => unknown) | void, label?: string): unknown
  on(event: 'tools/pre-execute', listener: SqlPreExecuteListener): () => void
  on(event: 'dispose', listener: () => void): () => void
}

const MAX_APPROVAL_PARAMS = 50
const MAX_APPROVAL_PARAM_VALUE_CHARS = 120

/** Formata a descrição da conexão de destino no cartão de aprovação (nunca inclui a senha). */
function formatApprovalTarget(connection: SqlConnectionConfig | undefined, requestedName: string | undefined): string {
  if (connection === undefined) {
    return requestedName !== undefined
      ? `Conexão de destino: ${requestedName} (não encontrada na configuração)`
      : 'Conexão de destino: não configurada'
  }
  const targetDesc = connection.engine === 'sqlite'
    ? (connection.file ?? ':memory:')
    : `${connection.host ?? 'localhost'}:${connection.port ?? (connection.engine === 'postgres' ? 5432 : 3306)}/${connection.database ?? ''}`
  return `Conexão de destino: ${connection.name} (${connection.engine} @ ${targetDesc})`
}

function safeToString(value: unknown): string {
  try {
    return String(value)
  } catch {
    return Object.prototype.toString.call(value)
  }
}

/** Formata com segurança o valor de um parâmetro vinculado: colapsa quebras de linha e limita o comprimento de cada valor, garantindo que o aprovador veja o valor real a ser gravado. */
function formatApprovalParamValue(value: unknown): string {
  let text: string
  if (value === undefined) {
    text = 'undefined'
  } else if (typeof value === 'number' && !Number.isFinite(value)) {
    text = String(value)
  } else {
    try {
      const json = JSON.stringify(value)
      text = json !== undefined ? json : safeToString(value)
    } catch {
      text = safeToString(value)
    }
  }
  text = text.replace(/\r\n|\r|\n/g, '\\n')
  return text.length > MAX_APPROVAL_PARAM_VALUE_CHARS
    ? text.slice(0, MAX_APPROVAL_PARAM_VALUE_CHARS) + '…'
    : text
}

/** Formata a lista de parâmetros vinculados do cartão de aprovação (PostgreSQL usa $1=..., SQLite/MySQL usa [1]=...). */
function formatApprovalParams(params: readonly unknown[], engine: SqlConnectionConfig['engine'] | undefined): string {
  const count = Math.min(params.length, MAX_APPROVAL_PARAMS)
  const prefix = (index: number): string => (engine === 'postgres' ? '$' + (index + 1) : '[' + (index + 1) + ']')
  const shown = Array.from({ length: count }, (_, index) => prefix(index) + '=' + formatApprovalParamValue(params[index]))
  const suffix = params.length > MAX_APPROVAL_PARAMS
    ? ' …e mais ' + (params.length - MAX_APPROVAL_PARAMS) + ' parâmetros'
    : ''
  return 'Parâmetros vinculados (' + params.length + '): ' + shown.join(', ') + suffix
}

/**
 * Entrada do plugin: resolve a configuração, constrói as seis ferramentas e injeta o gate de
 * aprovação em sql_exec.
 */
export function apply(ctx: SqlPluginContext, config?: SqlConfig | null): void {
  const live = liveConfig((config ?? {}) as SqlConfig)
  // Valida a configuração imediatamente na inicialização: uma configuração inválida falha de forma
  // explícita, sem registrar qualquer ferramenta ou listener.
  resolveConfig(live)
  const getCfg = () => resolveConfig(live)

  const policyOf = (exec: unknown) => approvalPolicy(ctx, exec)
  const { tools, adapters } = buildSqlTools(getCfg, policyOf)

  const disposers: Array<() => void> = []
  let injectedSettingsProvider: SqlHostSettingsProvider | undefined
  if (typeof ctx.inject === 'function') {
    try {
      const offSettings = ctx.inject(['settings'], (sCtx: any) => {
        const provider = sCtx?.settings as SqlHostSettingsProvider | undefined
        if (provider !== undefined && provider !== null) {
          injectedSettingsProvider = provider
          if (typeof sCtx.effect === 'function') {
            sCtx.effect(() => () => {
              if (injectedSettingsProvider === provider) injectedSettingsProvider = undefined
            }, 'dsh-sql: settings provider')
          }
        }
        if (typeof provider?.configure === 'function') {
          if (typeof sCtx.effect === 'function') {
            sCtx.effect(() => {
              const off = provider.configure!({ auto: false }, ctx.fiber)
              return typeof off === 'function' ? off : undefined
            }, 'dsh-sql: settings.configure')
          } else {
            const off = provider.configure({ auto: false }, ctx.fiber)
            if (typeof off === 'function') disposers.push(off as () => void)
          }
        }
      })
      if (typeof offSettings === 'function') disposers.push(offSettings as () => void)
      else if (offSettings !== null && typeof offSettings === 'object' && typeof (offSettings as { dispose?: unknown }).dispose === 'function') {
        disposers.push(() => (offSettings as { dispose(): void }).dispose())
      }
    } catch {
      // Older or minimal host without settings service; continue without custom settings hook.
    }
  }
  const settingsBackend = createSqlSettingsBackend(ctx, live, {
    getProvider: () => injectedSettingsProvider,
  })
  disposers.push(installSqlSettingsWeb(ctx, settingsBackend))

  // Registra o gate de aprovação pre-execute sempre, garantindo que a atualização a quente de
  // writeApproval de false para true passe a valer imediatamente.
  const offPreExecute = ctx.on('tools/pre-execute', async (exec, next) => {
    if (exec.name !== 'sql_exec') return next()
    const currentCfg = getCfg()
    const args = (typeof exec.arguments === 'object' && exec.arguments !== null ? exec.arguments : {}) as Record<string, unknown>
    const requestedName = typeof args.connection === 'string' && args.connection.trim() !== ''
      ? args.connection.trim()
      : undefined
    const targetConn = requestedName !== undefined
      ? currentCfg.connections.find((item) => item.name.toLowerCase() === requestedName.toLowerCase())
      : currentCfg.connections[0]
    if (currentCfg.readOnly) {
      return {
        kind: 'deny',
        reason: 'A configuração global atual está em modo somente leitura (readOnly=true); sql_exec está desabilitado / Global read-only configuration; sql_exec is disabled.',
      }
    }
    if (targetConn?.readOnly === true) {
      return {
        kind: 'deny',
        reason: `A conexão de destino ${targetConn.name} está configurada como somente leitura (readOnly=true); sql_exec está desabilitado / Connection "${targetConn.name}" is read-only; sql_exec is disabled.`,
      }
    }
    if (!currentCfg.writeApproval) return next()
    const downstream = await next()
    if (downstream.kind === 'deny') return downstream
    if (requestedName !== undefined && targetConn === undefined) {
      return {
        kind: 'deny',
        reason: 'Nenhuma conexão de banco de dados chamada ' + requestedName + ' foi encontrada; nenhuma aprovação é necessária. Chame sql_list para ver os nomes de conexão existentes.',
      }
    }
    const problem = approvalProblem(policyOf(exec), 'writeApproval')
    if (problem) return { kind: 'deny', reason: problem }
    const sql = typeof args.sql === 'string' ? args.sql : ''
    const targetLine = formatApprovalTarget(targetConn, requestedName)
    const lines = ['A operação de escrita do sql_exec requer confirmação:', targetLine]
    if (Array.isArray(args.params) && args.params.length > 0) {
      lines.push(formatApprovalParams(args.params, targetConn?.engine))
    }
    lines.push(summarizeWriteScript(sql, targetConn?.engine))
    return {
      kind: 'ask',
      // Não trunca o SQL inteiro: primeiro identifica a conexão de destino e os parâmetros
      // vinculados; em seguida lista, conforme a análise léxica do motor de destino e uma a uma,
      // as instruções de alto risco, cada instrução e a contagem por tipo de instrução; por fim
      // anexa o SQL completo.
      // Truncar em 200 caracteres deixaria o segundo DROP / DELETE fora do cartão de aprovação.
      reason: lines.join('\n'),
    }
  })
  if (typeof offPreExecute === 'function') disposers.push(offPreExecute)

  for (const definition of tools) {
    disposers.push(ctx.tools.register(definition))
  }
  const teardown = async () => {
    for (const dispose of disposers.splice(0)) dispose()
    const active = [...adapters.values()]
    adapters.clear()
    await Promise.allSettled(active.map(adapter => adapter.close()))
  }
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => teardown, 'sql.dispose()')
  } else if (typeof ctx.on === 'function') {
    ctx.on('dispose', () => { void teardown() })
  }
}

export * from './adapters.js'
export * from './config.js'
export { liveConfig, createVolatile, HostValidationError, type HostSchemaNode, type HostSchemaMeta, type VolatileRef } from './host-config.js'
export * from './tools.js'
export * from './web.js'
