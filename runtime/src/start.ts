/**
 * Ponto de entrada comum dos plugins portados: sobe o host simulado do DSH Harness,
 * registra as ferramentas do plugin e expoe tudo como servidor MCP stdio.
 *
 * O mapeamento de aprovacao preserva a semantica original:
 *  - 'deny' do host vira erro de ferramenta (nada e' executado);
 *  - 'ask' do host vira pedido de confirmacao: a chamada devolve o texto de
 *    confirmacao e so executa quando o agente repete a chamada com confirm=true,
 *    depois de obter a confirmacao do usuario.
 *
 * @module mcode-suite/runtime/start
 */
import { PluginHost, type HostOptions } from './host.js'
import { startMcpServer, toMcpContent, type McpTool, type McpToolResult } from './mcp.js'
import type { ToolDefinition } from './types.js'

export interface StartOptions {
  /** Nome do servidor MCP (ex.: 'mcode-sql'). */
  name: string
  /** Versaoreportada no initialize. */
  version: string
  /** apply() do plugin herdado do DSH Harness. */
  apply: (ctx: any, config?: any) => void
  /** Configuracao entregue ao apply(). */
  config?: unknown
  /** Ferramentas cujo gate pode pedir confirmacao: recebem o parametro confirm. */
  gatedTools?: string[] | ((tools: ReadonlyMap<string, ToolDefinition>) => string[])
  /** Diretorio de trabalho raiz das ferramentas. */
  cwd?: string
  /** Raiz do workspace da sessao (ex.: o diretorio aberto no MiniMax Code). */
  workspace?: string
  env?: NodeJS.ProcessEnv
  inject?: HostOptions['inject']
  log?: (message: string) => void
}

const CONFIRM_DESCRIPTION = 'confirme com o usuario antes de executar; use confirm=true somente apos a confirmacao explícita do usuario'

/** Monta a lista de ferramentas no formato MCP, acrescentando o parametro confirm as ferramentas gated. */
export function buildMcpTools(tools: Map<string, ToolDefinition>, gated: Set<string>): McpTool[] {
  return [...tools.values()].map((definition) => {
    const properties = { ...definition.parameters.properties }
    if (gated.has(definition.name)) {
      properties.confirm = { type: 'boolean', description: CONFIRM_DESCRIPTION, default: false }
    }
    const inputSchema: Record<string, unknown> = {
      type: 'object',
      properties,
    }
    if (definition.parameters.required !== undefined && definition.parameters.required.length > 0) {
      inputSchema.required = [...definition.parameters.required]
    }
    return {
      name: definition.name,
      description: definition.description,
      inputSchema,
    }
  })
}

/**
 * Sobe o plugin: host simulado + servidor MCP.
 */
export function startPlugin(options: StartOptions): void {
  const host = new PluginHost({
    config: options.config,
    cwd: options.cwd,
    workspace: options.workspace ?? process.env.MCODESUITE_WORKSPACE,
    env: options.env,
    inject: options.inject,
    log: options.log,
  })
  options.apply(host.ctx, options.config)
  const gated = new Set(typeof options.gatedTools === 'function' ? options.gatedTools(host.tools) : (options.gatedTools ?? []))

  startMcpServer({
    name: options.name,
    version: options.version,
    listTools: () => buildMcpTools(host.tools, gated),
    onRoots: (roots) => {
      // A raiz do cliente e' o workspace da sessao, mas uma raiz explicita na
      // configuracao do plugin tem precedencia: ela e' uma escolha do usuario.
      if (options.workspace === undefined) host.setWorkspace(roots[0])
    },
    callTool: async (name, args, signal): Promise<McpToolResult> => {
      const confirmed = args.confirm === true
      const forwarded: Record<string, unknown> = { ...args }
      delete forwarded.confirm
      const result = await host.callTool(name, forwarded, signal, { confirmed })
      if (result.status === 'deny') {
        return {
          content: [{ type: 'text', text: 'Operacao bloqueada pela politica do plugin:\n' + (result.reason ?? 'sem motivo informado') }],
          isError: true,
        }
      }
      if (result.status === 'ask') {
        return {
          content: [{
            type: 'text',
            text: 'CONFIRMACAO NECESSARIA / CONFIRMATION REQUIRED\n'
              + (result.reason ?? 'Sem descricao do motivo / no reason given.') + '\n\n'
              + 'Peca ao usuario para confirmar e chame a mesma ferramenta de novo com confirm=true.\n'
              + 'Ask the user to confirm and call the same tool again with confirm=true.',
          }],
          isError: false,
        }
      }
      if (result.status === 'error') {
        return {
          content: [{ type: 'text', text: 'Falha na ferramenta: ' + (result.error ?? 'erro desconhecido') }],
          isError: true,
        }
      }
      const definition = host.tools.get(name)
      if (definition === undefined) {
        return { content: [{ type: 'text', text: JSON.stringify(result.value ?? null) }], isError: false }
      }
      let content: Array<{ type: 'text'; text: string }>
      try {
        content = toMcpContent(definition.output.render(forwarded, result.value))
      } catch (error) {
        content = [{ type: 'text' as const, text: 'Falha ao renderizar a saida: ' + (error instanceof Error ? error.message : String(error)) }]
      }
      if (content.length === 0) {
        content = [{ type: 'text', text: JSON.stringify(result.value ?? null, null, 2) }]
      }
      return { content, isError: false }
    },
    onShutdown: () => host.dispose(),
  })
}
