/**
 * Contrato minimo do host do DSH Harness, reproduzido para o MiniMax Code.
 *
 * Os plugins do dsh-suite registram ferramentas com o mesmo formato (nome, descricao,
 * parametros JSON Schema, execucao e render de saida). O runtime do MiniMax Code fala
 * MCP, entao o adaptador traduz esse contrato para o protocolo MCP.
 *
 * @module mcode-suite/runtime/types
 */

/** Bloco de conteudo textual, no formato usado pelos plugins do DSH Harness. */
export interface ContentBlock {
  type: 'text'
  text: string
}

/** Parametros de uma ferramenta, em JSON Schema. */
export interface ToolParameters {
  type: 'object'
  properties: Record<string, unknown>
  required?: string[]
}

/** Definicao de ferramenta no formato dos plugins do DSH Harness. */
export interface ToolDefinition {
  name: string
  description: string
  parameters: ToolParameters
  output: {
    schema: Record<string, unknown>
    render(args: unknown, value: unknown): ContentBlock[]
  }
  isConcurrencySafe?(args?: unknown): boolean
  execute(args: unknown, exec: unknown): Promise<unknown>
  timeoutMs?: number
}

/** Decisao do waterfall de pre-execucao do host. */
export type PreExecuteDecision =
  | { kind: 'allow' }
  | { kind: 'deny'; reason: string }
  | { kind: 'ask'; reason?: string }

/** Campos da execucao de uma ferramenta lidos pelo gate de aprovacao. */
export interface ToolExecution {
  readonly name: string
  readonly arguments: unknown
}

/** Listener do waterfall de pre-execucao. */
export type PreExecuteListener = (
  exec: ToolExecution,
  next: () => Promise<PreExecuteDecision>,
) => Promise<PreExecuteDecision>
