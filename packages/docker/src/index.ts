/**
 * dsh-docker —— plugin de ferramentas de gerenciamento de contêineres (node, configuração via cordis.patch.yml).
 *
 * O plugin exporta apply(ctx, config): registra sete ferramentas voltadas ao modelo (docker_ps / docker_logs /
 * docker_images / docker_inspect / docker_exec / docker_manage / docker_health). A execução de processos usa o serviço subprocess oficial do DSH
 * (argv em array, sem shell), e docker_exec e o docker_manage destrutivo passam por padrão pela porta de aprovação do host. Zero dependências de runtime.
 *
 * @module mcode-docker
 */

import { resolveConfig, type DockerConfig } from './config.js'
import { createSubprocessRunner, type SubprocessSpawnLike } from './exec.js'
import { createRemoteRunner } from './remote.js'
import { buildDockerTools, type DockerToolDefinition } from './tools.js'
import { dockerApprovalPolicy, dockerApprovalCheck, type DockerApprovalService } from './approval.js'

/** Injeção de serviços do cordis: o apply usa ctx.subprocess e ctx.tools. */
export const name = 'docker'
export const inject = ['subprocess', 'tools']

/** Resultado da decisão do `tools/pre-execute` do Harness. */
type DockerPreToolDecision =
  | { kind: 'allow' }
  | { kind: 'deny'; reason: string }
  | { kind: 'ask'; reason?: string }

/** Campos da execução da ferramenta que a política de aprovação precisa ler. */
interface DockerToolExecution {
  readonly name: string
  readonly arguments: unknown
}

/** Listener do waterfall `tools/pre-execute` do Harness. */
type DockerPreExecuteListener = (
  exec: DockerToolExecution,
  next: () => Promise<DockerPreToolDecision>,
) => Promise<DockerPreToolDecision>

/** Superfície mínima de ctx que o plugin precisa. */
export interface DockerPluginContext {
  approval?: DockerApprovalService
  get?(name: string): unknown
  subprocess: { spawn: SubprocessSpawnLike }
  tools: { register(definition: DockerToolDefinition): () => void }
  effect?(effect: () => () => void, label?: string): unknown
  on(event: 'tools/pre-execute', listener: DockerPreExecuteListener): () => void
  on(event: 'dispose', listener: () => void): () => void
}

/**
 * Entrada do plugin: resolve a configuração, encapsula os executores e registra as sete ferramentas; injeta a porta de aprovação no docker_exec e no docker_manage destrutivo.
 */
export function apply(ctx: DockerPluginContext, config?: DockerConfig | null): void {
  const cfg = resolveConfig(config)

  const localRunner = createSubprocessRunner((spec) => ctx.subprocess.spawn(spec), cfg.graceMs, cfg.timeoutMs)
  // Modo remoto: os comandos de contêiner viram chamadas ssh para a host remota; no modo local o comportamento não muda.
  const runner = cfg.remote ? createRemoteRunner(localRunner, cfg.remote) : localRunner
  const policyOf = (execution: unknown) => dockerApprovalPolicy((ctx.get ? ctx.get('approval') : ctx.approval) as DockerApprovalService | undefined, execution)
  const tools = buildDockerTools(cfg, runner, policyOf)
  const disposers: Array<() => void> = []
  if (cfg.execApproval || cfg.manageApproval) {
    const disposePreExecute = ctx.on('tools/pre-execute', async (exec, next) => {
      if (exec.name !== 'docker_exec' && exec.name !== 'docker_manage') return next()
      // Preserve denials from the remaining host waterfall before adding a question.
      const downstream = await next()
      if (downstream.kind === 'deny') return downstream
      const args = (typeof exec.arguments === 'object' && exec.arguments !== null ? exec.arguments : {}) as Record<string, unknown>
      if (exec.name === 'docker_exec' && cfg.execApproval) {
        const policy = policyOf(exec)
        if (policy === 'never') return { kind: 'deny', reason: dockerApprovalCheck(true, policy, 'execApproval').detail }
        const command = Array.isArray(args.argv) ? JSON.stringify(args.argv) : typeof args.command === 'string' ? args.command : ''
        const container = typeof args.container === 'string' ? args.container : ''
        return {
          kind: 'ask',
          reason: 'docker_exec precisa de confirmação: executar dentro do contêiner ' + (container || '(não especificado)') + ': ' + command.slice(0, 200) + (command.length > 200 ? '…' : ''),
        }
      }
      if (exec.name === 'docker_manage' && cfg.manageApproval) {
        const action = typeof args.action === 'string' ? args.action : ''
        if (action === 'stop' || action === 'restart' || action === 'rm') {
          const policy = policyOf(exec)
          if (policy === 'never') return { kind: 'deny', reason: dockerApprovalCheck(true, policy, 'manageApproval').detail }
          const container = typeof args.container === 'string' ? args.container : ''
          return {
            kind: 'ask',
            reason: 'docker_manage precisa de confirmação: executar a operação destrutiva ' + action + ' no contêiner ' + (container || '(não especificado)') + '.',
          }
        }
      }
      return downstream
    })
    if (typeof disposePreExecute === 'function') disposers.push(disposePreExecute)
  }

  for (const definition of tools) {
    disposers.push(ctx.tools.register(definition))
  }
  const teardown = () => {
    for (const dispose of disposers) dispose()
  }
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => teardown, 'docker.tools()')
  } else if (typeof ctx.on === 'function') {
    ctx.on('dispose', teardown)
  }
}

export * from './args.js'
export * from './config.js'
export * from './exec.js'
export * from './parse.js'
export * from './remote.js'
export * from './tools.js'
export * from './approval.js'
