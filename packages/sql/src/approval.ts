/** Read the effective Host policy without importing a second copy of its services. */
export type ApprovalPolicy = 'ask' | 'never' | 'unknown'
export interface ApprovalContext {
  get?(name: string): unknown
  approval?: { config?: { policy?: unknown }; overrideOf?(session: unknown): unknown; effectivePolicy?(session: unknown): unknown }
}
export function approvalPolicy(ctx: ApprovalContext, execution: unknown): ApprovalPolicy {
  try {
    const service = (ctx.get ? ctx.get('approval') : ctx.approval) as ApprovalContext['approval']
    const session = (execution as { agent?: { session?: unknown } } | null)?.agent?.session
    const policy = (session === undefined ? undefined : (service?.effectivePolicy?.(session) ?? service?.overrideOf?.(session))) ?? service?.config?.policy
    return policy === 'ask' || policy === 'never' ? policy : 'unknown'
  } catch { return 'unknown' }
}
/**
 * Publica um serviço de aprovação compatível quando o host não oferece nenhum.
 *
 * O host do host original publica o serviço 'approval'; o host do runtime MCP não publica
 * serviço nenhum. Sem ele, a política seria lida como 'unknown' e o gate de sql_exec negaria
 * a operação em vez de pedir a confirmação. Publicando 'ask', o próprio gate do plugin faz a
 * pergunta, que o runtime MCP traduz para o fluxo confirm=true.
 *
 * Um serviço de aprovação já existente nunca é sobrescrito.
 */
export function provideApprovalFallback(ctx: ApprovalContext): void {
  const host = ctx as { get?(name: string): unknown; provide?(key: string, value: unknown): unknown }
  if (typeof host.provide !== 'function') return
  if (typeof host.get === 'function' && host.get('approval') !== undefined) return
  host.provide('approval', { config: { policy: 'ask' } })
}

export function approvalProblem(policy: ApprovalPolicy, setting: string): string | undefined {
  if (policy === 'ask') return undefined
  if (policy === 'never') return 'O plugin exige confirmação, mas a política de aprovação da sessão atual é never e não permite perguntar; a operação não foi executada. Mude para um modo que permita perguntar, ou defina explicitamente ' + setting + '=false / Confirmation is required but this session cannot ask; no action was performed.'
  return 'Não foi possível ler a política de aprovação do host; a operação não foi executada. Verifique o serviço de aprovação do DSH ou a configuração do plugin / Host approval policy unavailable; no action was performed.'
}
