/** Match the host policy without importing another copy of its services. */
export type DockerApprovalPolicy = 'ask' | 'never' | 'unknown'
export interface DockerApprovalService {
  config?: { policy?: unknown }
  overrideOf?(session: unknown): unknown
  effectivePolicy?(session: unknown): unknown
}
export function dockerApprovalPolicy(service: DockerApprovalService | undefined, execution: unknown): DockerApprovalPolicy {
  try {
    const session = (execution as { agent?: { session?: unknown } } | null)?.agent?.session
    const policy = (session === undefined ? undefined : (service?.effectivePolicy?.(session) ?? service?.overrideOf?.(session))) ?? service?.config?.policy
    return policy === 'ask' || policy === 'never' ? policy : 'unknown'
  } catch { return 'unknown' }
}
export function dockerApprovalCheck(enabled: boolean, policy: DockerApprovalPolicy, setting: string) {
  if (!enabled) return { ok: true, detail: setting + '=false; este plugin não exige uma confirmação separada e as demais políticas do host continuam valendo' }
  if (policy === 'never') return { ok: false, detail: 'o plugin exige confirmação, mas a política de aprovação atual (never) não permite perguntar; mude para um modo que permita perguntar ou peça ao usuário para definir ' + setting + '=false explicitamente' }
  if (policy === 'ask') return { ok: true, detail: 'ativado; política atual ask, com a pergunta feita pelo host (recusa se ninguém responder)' }
  // Sem política definida na sessao, o gate pergunta assim mesmo: quem recebe a
  // pergunta decide. So a politica 'never' impede a pergunta de sair.
  return { ok: true, detail: 'ativado; a confirmação é pedida antes da operação rodar - na conversa com o usuário, já que a sessão não define uma política de aprovação' }
}
