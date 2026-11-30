/**
 * Leitura da política de aprovação do host sem importar uma segunda cópia dos serviços dele.
 *
 * @module mcode-redis/approval
 */

/** Política de aprovação efetiva da sessão. */
export type ApprovalPolicy = 'ask' | 'never' | 'unknown'

/** Superfície mínima do host necessária para ler a política. */
export interface ApprovalContext {
  get?(name: string): unknown
  approval?: { config?: { policy?: unknown }; overrideOf?(session: unknown): unknown; effectivePolicy?(session: unknown): unknown }
}

/** Devolve a política de aprovação efetiva da execução informada. */
export function approvalPolicy(ctx: ApprovalContext, execution: unknown): ApprovalPolicy {
  try {
    const service = (ctx.get ? ctx.get('approval') : ctx.approval) as ApprovalContext['approval']
    const session = (execution as { agent?: { session?: unknown } } | null)?.agent?.session
    const policy = (session === undefined ? undefined : (service?.effectivePolicy?.(session) ?? service?.overrideOf?.(session))) ?? service?.config?.policy
    return policy === 'ask' || policy === 'never' ? policy : 'unknown'
  } catch { return 'unknown' }
}

/**
 * Explica por que a operação não pode ser executada quando o plugin exige confirmação mas a sessão
 * atual não permite perguntar.
 *
 * Uma política `unknown` (o serviço de aprovação do host não pôde ser lido, ou expõe uma forma
 * diferente da esperada) **não** bloqueia a operação: ela é tratada como `ask`. Pedir a
 * confirmação do humano é tão seguro quanto negar — o que muda é que a operação acontece quando o
 * humano aprova. Bloquear tudo por um detalhe de API do host deixaria o plugin sem escrita
 * nenhuma, sem que nada tenha sido ganho.
 */
export function approvalProblem(policy: ApprovalPolicy, setting: string): string | undefined {
  if (policy === 'never') {
    return 'O plugin exige confirmação, mas a política de aprovação da sessão atual é never e não permite perguntar; a operação não foi executada. '
      + 'Mude para um modo que permita perguntar, ou defina explicitamente ' + setting + '=false / '
      + 'Confirmation is required but this session cannot ask; no action was performed.'
  }
  return undefined
}

/**
 * Indica que a política do host não pôde ser lida.
 *
 * O plugin segue pedindo confirmação, mas avisa: se a sessão realmente não permitir perguntar, o
 * próprio host recusa o cartão — e a mensagem do recusão chega ao modelo.
 */
export function approvalPolicyUnknownReason(setting: string): string {
  return 'Não foi possível ler a política de aprovação do host; o plugin vai pedir confirmação mesmo assim. '
    + 'Verifique a política de aprovação do host ou defina ' + setting + '=false / '
    + 'Host approval policy unavailable; the plugin will still ask for confirmation.'
}
