/**
 * dsh-code-security —— plugin de revisão de segurança de código por IA (node,
 * configuração via o arquivo JSON do usuário).
 *
 * O plugin exporta apply(ctx, config): registra as dez ferramentas
 * secure_scan / secure_diff / secure_fix_verify / secure_report / secure_export /
 * secure_baseline / secure_deps / secure_policy_show / secure_policy_set /
 * secure_health. As regras embutidas e os motores locais opcionais compartilham
 * a mesma redação, o mesmo estado de cobertura e a mesma linha de base; os
 * subprocessos rodam pelo serviço oficial, e o painel de configurações e a
 * verificação automática são montados sob demanda.
 *
 * @module mcode-code-security
 */

import { resolveConfig, type SecureConfig } from './config.js'
import { createSubprocessRunner, type SubprocessSpawnLike } from './runner.js'
import { buildSecureTools, type SecureToolDefinition } from './tools.js'
import { SecurityWorkbench, installSecurityWorkbench } from './workbench.js'
import { AutomaticSecurity } from './automatic.js'

export const name = 'code-security'
export const inject = ['tools', 'subprocess']

export interface SecurePluginContext {
  subprocess: { spawn: SubprocessSpawnLike }
  tools: { register(definition: SecureToolDefinition): () => void }
  effect?(fn: () => (() => unknown) | void): unknown
  on?(event: string, listener: (...args: any[]) => unknown, options?: { prepend?: boolean }): (() => void) | void
  inject?(services: string[], callback: (ctx: any) => void): unknown
}

function registerUnload(
  ctx: { effect?: (fn: () => () => unknown) => unknown; on?: (event: string, listener: () => unknown) => unknown },
  cleanup: () => unknown,
): void {
  let done = false
  const run = () => {
    if (done) return
    done = true
    return cleanup()
  }
  if (typeof ctx.effect === 'function') ctx.effect(() => run)
  ctx.on?.('dispose', run)
}

export function apply(ctx: SecurePluginContext, config?: SecureConfig | null): void {
  let cfg
  let configurationError: string | undefined
  try {
    cfg = resolveConfig(config)
  } catch (error) {
    configurationError = error instanceof Error ? error.message : String(error)
    console.warn('[dsh-code-security] ' + configurationError)
    cfg = resolveConfig(null)
  }
  const runner = createSubprocessRunner((spec) => ctx.subprocess.spawn(spec), 10000, 60000)
  const configuredTools = (config: typeof cfg, root: string) => buildSecureTools(config, root, runner).map(definition => ({ ...definition, async execute(args: unknown, exec: unknown) {
    if (configurationError && ['secure_scan','secure_diff','secure_fix_verify','secure_deps','secure_baseline'].includes(definition.name)) throw new Error('Corrija a configuração do plugin antes de varrer: ' + configurationError)
    const value = await definition.execute(args, exec)
    return configurationError && definition.name === 'secure_health' ? { ...(value as object), ok: false, configurationError } : value
  } }))
  const tools = configuredTools(cfg, process.cwd())
  const disposers: Array<() => void> = []
  const workbench = typeof ctx.inject === 'function' ? new SecurityWorkbench(cfg, { tools: configuredTools }) : undefined
  if (workbench) {
    installSecurityWorkbench(ctx, workbench)
    const automatic = new AutomaticSecurity(workbench)
    ctx.inject?.(['sessions', 'systemPrompt'], host => {
      const detach = automatic.attach(host)
      if (typeof host.effect === 'function') host.effect(() => detach)
      else host.on?.('dispose', detach)
    })
    registerUnload(ctx, async () => { automatic.dispose(); await automatic.whenIdle(); await workbench.dispose() })
  }
  for (const definition of tools) {
    disposers.push(ctx.tools.register({ ...definition, async execute(args, exec) {
      if (!workbench) return definition.execute(args, exec)
      const context = exec as { agent?: { session?: { id?: string; header?: { cwd?: string } } } } | undefined
      const root = context?.agent?.session?.header?.cwd || process.cwd()
      const configured = configuredTools(await workbench.configFor(root), root).find(t => t.name === definition.name)!
      const value = await configured.execute(args, exec)
      try { await workbench.remember(root, context?.agent?.session?.id) } catch { /* Indexing must not turn a successful check into an error. */ }
      return value
    } }))
  }
  if (typeof ctx.on === 'function') {
    const offPre = ctx.on('tools/pre-execute', async (exec: { name?: unknown; arguments?: unknown }, next: () => Promise<unknown>) => {
      const args = (typeof exec.arguments === 'object' && exec.arguments !== null ? exec.arguments : {}) as Record<string, unknown>
      let reason: string | undefined
      if (exec.name === 'secure_policy_set') reason = 'Sobrescrever a política de segurança .code-security.json do projeto'
      if (exec.name === 'secure_baseline') reason = 'Aceitar todos os problemas de segurança atuais como linha de base'
      if (exec.name === 'secure_export' && typeof args.path === 'string' && args.path !== '') reason = 'Exportar o relatório de segurança para ' + args.path
      if (reason === undefined) return next()
      return { kind: 'ask', reason }
    }, { prepend: true })
    if (typeof offPre === 'function') disposers.push(offPre)
  }
  registerUnload(ctx, () => { for (const dispose of disposers.splice(0)) dispose() })
}

export * from './config.js'
export * from './deps.js'
export * from './diff.js'
export * from './policy.js'
export * from './remote.js'
export * from './rules.js'
export * from './runner.js'
export * from './scanner.js'
export * from './state.js'
export * from './extra.js'
export * from './tools.js'
export * from './engines.js'
export * from './audit.js'
export * from './privacy.js'
export * from './workbench.js'
export * from './automatic.js'
