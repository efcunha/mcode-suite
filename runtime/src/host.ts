/**
 * Simulador do host do DSH Harness.
 *
 * Reproduz a superficie minima que os plugins usam: registro de ferramentas, guard
 * monotônico, execucao de subprocesso, waterfall de pre-execucao e ciclo de vida.
 * Com isso o codigo de negocio herdado roda sem alteracao: o mesmo apply(ctx, config)
 * do DSH e' chamado aqui, e o adaptador MCP traduz as ferramentas registradas.
 *
 * @module mcode-suite/runtime/host
 */
import { createSpawner, type SubprocessSpawnLike } from './subprocess.js'
import type { PreExecuteDecision, PreExecuteListener, ToolDefinition, ToolExecution } from './types.js'

export interface HostOptions {
  /** Configuracao entregue ao apply() do plugin. */
  config?: unknown
  /**
   * Raiz do workspace da sessao. No DSH Harness ela chega em
   * exec.agent.session.header.cwd; no MCP vem do ambiente ou do diretorio de
   * trabalho do processo, e e' repassada no mesmo formato.
   */
  workspace?: string
  /** Diretorio de trabalho raiz (o padrao das ferramentas que operam em arquivos). */
  cwd?: string
  /** Ambiente do processo. */
  env?: NodeJS.ProcessEnv
  /**
   * 'noop' expoe ctx.inject sem servicos do host (necessario para sql e redis, cujo
   * painel de configuracoes web exige a funcao). 'absent' remove a funcao, e o que o
   * code-security precisa para nao criar o indice de workspaces do DSH.
   */
  inject?: 'noop' | 'absent'
  /** Logger do host (vai para stderr, nunca para stdout). */
  log?: (message: string) => void
}

/** Resultado da execucao de uma ferramenta pelo host. */
/** Tempo limite padrao quando a ferramenta nao declara o seu. */
export const DEFAULT_TOOL_TIMEOUT_MS = 120000

export interface HostToolResult {
  status: 'ok' | 'deny' | 'ask' | 'error'
  /** Motivo da negacao ou do pedido de confirmacao. */
  reason?: string
  /** Valor devolvido pela ferramenta (status ok). */
  value?: unknown
  /** Erro lancado pela ferramenta (status error). */
  error?: string
}

export class PluginHost {
  /** Ferramentas registradas pelo apply() do plugin. */
  readonly tools = new Map<string, ToolDefinition>()
  /** Guardas monotonicas: uma negacao aqui nao pode ser revertida. */
  private readonly guards: Array<(execution: unknown) => string | undefined> = []
  /** Listeners do waterfall de pre-execucao, na ordem de registro. */
  private readonly preExecute: PreExecuteListener[] = []
  /** Limpezas registradas por tools.register / effect / provide. */
  private readonly disposers: Array<() => void> = []
  /** Efeitos do host: cada um devolve a propria limpeza. */
  private readonly effects: Array<() => (() => void) | void> = []
  /** Servicos publicados com ctx.provide. */
  readonly provided = new Map<string, unknown>()
  /** Contexto entregue ao apply() do plugin. */
  readonly ctx: Record<string, unknown>

  private readonly spawn: SubprocessSpawnLike = createSpawner()
  private readonly log: (message: string) => void
  private readonly cwd: string
  /** Raiz do workspace da sessao, no formato do DSH (exec.agent.session.header.cwd). */
  workspace: string
  readonly env: NodeJS.ProcessEnv

  constructor(options: HostOptions = {}) {
    this.cwd = options.cwd ?? process.cwd()
    this.workspace = options.workspace ?? this.cwd
    this.env = options.env ?? process.env
    this.log = options.log ?? ((message: string) => { console.error(message) })
    const injectMode = options.inject ?? 'noop'

    const self = this
    const ctx: Record<string, unknown> = {
      tools: {
        register(definition: ToolDefinition): () => void {
          self.tools.set(definition.name, definition)
          return () => { self.tools.delete(definition.name) }
        },
        guard(guard: (execution: unknown) => string | undefined): () => void {
          self.guards.push(guard)
          return () => {
            const index = self.guards.indexOf(guard)
            if (index >= 0) self.guards.splice(index, 1)
          }
        },
      },
      subprocess: { spawn: (spec: Parameters<SubprocessSpawnLike>[0]) => self.spawn(spec) },
      get(name: string): unknown {
        return self.provided.get(name)
      },
      provide(key: string, value: unknown): () => void {
        self.provided.set(key, value)
        return () => { self.provided.delete(key) }
      },
      settings: undefined,
      fiber: { entry: { options: { id: 'mcode-suite' } } },
      on(event: string, listener: (...args: any[]) => unknown): () => void {
        if (event === 'tools/pre-execute') {
          self.preExecute.push(listener as PreExecuteListener)
          return () => {
            const index = self.preExecute.indexOf(listener as PreExecuteListener)
            if (index >= 0) self.preExecute.splice(index, 1)
          }
        }
        if (event === 'dispose') {
          const off = (): void => { void listener() }
          self.disposers.push(off)
          return off
        }
        return () => { /* evento sem efeito no host simulado */ }
      },
      effect(effect: () => (() => void) | void): unknown {
        self.effects.push(effect)
        return undefined
      },
    }
    if (injectMode === 'noop') {
      ctx.inject = (): undefined => undefined
    }
    this.ctx = ctx
  }

  /** Atualiza a raiz do workspace (quando o cliente MCP expoe raizes). */
  setWorkspace(path: string): void {
    this.workspace = path
  }

  /** Executa as guardas monotonicas: a primeira negacao vence. */
  private runGuards(exec: ToolExecution): string | undefined {
    for (const guard of this.guards) {
      let reason: string | undefined
      try {
        reason = guard(exec)
      } catch {
        reason = undefined
      }
      if (typeof reason === 'string' && reason !== '') return reason
    }
    return undefined
  }

  /** Executa o waterfall de pre-execucao, na ordem de registro. */
  private async runGate(exec: ToolExecution): Promise<PreExecuteDecision> {
    const listeners = [...this.preExecute]
    let index = -1
    const next = async (): Promise<PreExecuteDecision> => {
      index += 1
      const listener = listeners[index]
      if (listener === undefined) return { kind: 'allow' }
      return listener(exec, next)
    }
    return next()
  }

  /**
   * Executa uma ferramenta pelo mesmo caminho do host: guard, waterfall de aprovacao e
   * execucao. A decisao 'ask' e' devolvida ao chamador, que a traduz para o protocolo MCP.
   */
  async callTool(name: string, args: unknown, signal?: AbortSignal, options?: { confirmed?: boolean }): Promise<HostToolResult> {
    const self = this
    const definition = this.tools.get(name)
    if (definition === undefined) {
      return { status: 'error', error: 'Ferramenta desconhecida: ' + name }
    }
    const exec: ToolExecution = { name, arguments: args }
    const denied = this.runGuards(exec)
    if (denied !== undefined) return { status: 'deny', reason: denied }
    let decision: PreExecuteDecision
    try {
      decision = await this.runGate(exec)
    } catch (error) {
      return { status: 'error', error: error instanceof Error ? error.message : String(error) }
    }
    if (decision.kind === 'deny') return { status: 'deny', reason: decision.reason }
    // 'ask' so bloqueia quando o usuario ainda nao confirmou.
    if (decision.kind === 'ask' && options?.confirmed !== true) return { status: 'ask', reason: decision.reason }
    // O host do DSH Harness aplica o timeout da ferramenta; no MCP o cliente tambem
    // tem o seu, mas o servidor precisa devolver em vez de ficar pendurado.
    const timeoutMs = definition.timeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS
    const controller = new AbortController()
    const timeoutSignal = AbortSignal.any([signal ?? controller.signal, controller.signal])
    const timer = setTimeout(() => { controller.abort(new Error('timeout da ferramenta')) }, timeoutMs)
    try {
      const value = await Promise.race([
        definition.execute(args, { signal: timeoutSignal, agent: { session: { header: { cwd: self.workspace } } } }),
        new Promise((_resolve, reject) => {
          timeoutSignal.addEventListener('abort', () => {
            reject(new Error('A ferramenta ' + definition.name + ' excedeu o tempo limite de ' + timeoutMs + 'ms e foi cancelada.'))
          })
        }),
      ])
      return { status: 'ok', value }
    } catch (error) {
      return { status: 'error', error: error instanceof Error ? error.message : String(error) }
    } finally {
      clearTimeout(timer)
    }
  }

  /** Descarrega o host: efeitos, limpezas e servicos publicados. */
  async dispose(): Promise<void> {
    for (const effect of this.effects.splice(0).reverse()) {
      try {
        const cleanup = effect()
        if (typeof cleanup === 'function') cleanup()
      } catch (error) {
        this.log('falha ao descarregar um efeito do host: ' + String(error))
      }
    }
    for (const dispose of this.disposers.splice(0).reverse()) {
      try {
        dispose()
      } catch (error) {
        this.log('falha ao descarregar o host: ' + String(error))
      }
    }
    this.tools.clear()
    this.provided.clear()
  }
}
