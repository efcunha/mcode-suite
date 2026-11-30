/**
 * Servidor MCP (Model Context Protocol) sobre stdio, em JSON-RPC 2.0 delimitado por linhas.
 *
 * Implementa o subconjunto que o MiniMax Code usa: initialize, tools/list, tools/call,
 * ping e as listas vazias de recursos e prompts. Nao ha dependencia externa: o pacote do
 * plugin precisa ser autocontido.
 *
 * @module mcode-suite/runtime/mcp
 */
import { fileURLToPath } from 'node:url'
import type { ContentBlock } from './types.js'

export interface McpTool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  annotations?: Record<string, unknown>
}

export interface McpToolResult {
  content: Array<{ type: 'text'; text: string }>
  isError?: boolean
}

export interface McpServerOptions {
  name: string
  version: string
  listTools(): McpTool[]
  callTool(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<McpToolResult>
  /** Chamado quando o cliente expoe as raizes do workspace (roots/list). */
  onRoots?(roots: string[]): void
  /** Chamado quando o processo MCP e encerrado. */
  onShutdown?(): void | Promise<void>
}

const PROTOCOL_VERSIONS = new Set(['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'])
const DEFAULT_PROTOCOL_VERSION = '2024-11-05'

/** Converte os blocos de conteudo do DSH em blocos de texto do MCP. */
export function toMcpContent(blocks: ContentBlock[] | undefined): Array<{ type: 'text'; text: string }> {
  if (blocks === undefined || blocks.length === 0) return []
  return blocks.map((block) => ({ type: 'text' as const, text: block.text }))
}

/**
 * Sobe o servidor MCP no stdin/stdout. Logs e erros vao para stderr: stdout carrega
 * somente as mensagens JSON-RPC.
 */
export function startMcpServer(options: McpServerOptions): void {
  const write = (payload: unknown): void => {
    process.stdout.write(JSON.stringify(payload) + '\n')
  }
  const respond = (id: unknown, result: unknown): void => {
    write({ jsonrpc: '2.0', id, result })
  }
  const fail = (id: unknown, code: number, message: string): void => {
    write({ jsonrpc: '2.0', id, error: { code, message } })
  }

  // Id interno usado na request roots/list; a resposta volta para o mesmo servidor.
  const ROOTS_REQUEST_ID = 990001
  let rootsRequested = false

  const handle = async (message: any): Promise<void> => {
    const id = message?.id
    const method = typeof message?.method === 'string' ? message.method : ''

    // Resposta do cliente a roots/list: sao as raizes do workspace da sessao.
    if (id === ROOTS_REQUEST_ID) {
      const roots = Array.isArray(message?.result?.roots) ? message.result.roots : []
      const paths: string[] = []
      for (const root of roots) {
        const uri = typeof root?.uri === 'string' ? root.uri : ''
        if (!uri.startsWith('file://')) continue
        try {
          paths.push(fileURLToPath(uri))
        } catch {
          /* uri fora do padrao */
        }
      }
      if (paths.length > 0) options.onRoots?.(paths)
      return
    }

    if (id === undefined || id === null) return // notificacao: sem resposta
    switch (method) {
      case 'initialize': {
        const requested = typeof message?.params?.protocolVersion === 'string' ? message.params.protocolVersion : ''
        respond(id, {
          protocolVersion: PROTOCOL_VERSIONS.has(requested) ? requested : DEFAULT_PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: options.name, version: options.version },
        })
        // O cliente expoe raizes de workspace: pedem-as para saber onde a sessao
        // esta aberta (os plugins que operam em arquivos dependem disso).
        const clientRoots = message?.params?.capabilities?.roots
        if (clientRoots !== undefined && clientRoots !== null && !rootsRequested) {
          rootsRequested = true
          write({ jsonrpc: '2.0', id: ROOTS_REQUEST_ID, method: 'roots/list', params: {} })
        }
        return
      }
      case 'ping':
        respond(id, {})
        return
      case 'tools/list':
        respond(id, { tools: options.listTools() })
        return
      case 'tools/call': {
        const name = typeof message?.params?.name === 'string' ? message.params.name : ''
        const args = (typeof message?.params?.arguments === 'object' && message.params.arguments !== null)
          ? message.params.arguments as Record<string, unknown>
          : {}
        const controller = new AbortController()
        const onCancel = (): void => { controller.abort(new Error('cancelado pelo cliente')) }
        process.on('notifications/cancelled', onCancel)
        try {
          const result = await options.callTool(name, args, controller.signal)
          respond(id, result)
        } catch (error) {
          respond(id, {
            content: [{ type: 'text', text: 'Falha ao executar a ferramenta: ' + (error instanceof Error ? error.message : String(error)) }],
            isError: true,
          })
        } finally {
          process.off('notifications/cancelled', onCancel)
        }
        return
      }
      case 'resources/list':
        respond(id, { resources: [] })
        return
      case 'prompts/list':
        respond(id, { prompts: [] })
        return
      case 'logging/setLevel':
        respond(id, {})
        return
      default:
        fail(id, -32601, 'Metodo nao suportado: ' + method)
    }
  }

  let buffer = ''
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', (chunk: string) => {
    buffer += chunk
    let index = buffer.indexOf('\n')
    while (index >= 0) {
      const line = buffer.slice(0, index).trim()
      buffer = buffer.slice(index + 1)
      if (line !== '') {
        let parsed: unknown
        try {
          parsed = JSON.parse(line)
        } catch {
          write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON invalido' } })
          parsed = undefined
        }
        if (parsed !== undefined) {
          void handle(parsed).catch((error: unknown) => {
            console.error('erro interno do servidor MCP: ' + String(error))
          })
        }
      }
      index = buffer.indexOf('\n')
    }
  })

  const shutdown = (): void => {
    void Promise.resolve(options.onShutdown?.()).finally(() => { process.exit(0) })
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}
