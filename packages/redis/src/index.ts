/**
 * dsh-redis — plugin de cache e datastore Redis para o DeepSeek Harness.
 *
 * O plugin expõe o serviço `ctx.redis` (superfície plana de operações + lock distribuído) e
 * registra treze ferramentas voltadas ao modelo. As escritas são protegidas por três camadas
 * independentes: o modo somente leitura (global e por conexão), a aprovação de escrita e o
 * bloqueio das ferramentas destrutivas.
 *
 * A configuração vem do arquivo JSON do usuário (~/.mcode-suite/redis.json) e é viva: trocá-la
 * passa a valer na chamada seguinte, com rotação do pool apenas das conexões que mudaram.
 *
 * @module dsh-redis
 */
import { resolveConfig, type RedisConfig, type ResolvedRedisConfig } from './config.js'
import { Config as RedisConfigSchema, liveConfig } from './host-config.js'
import { RedisRegistry } from './registry.js'
import type { RedisService } from './service.js'
import { buildRedisTools, isRedisTool, redisToolKind, type RedisToolDefinition } from './tools.js'
import { approvalPolicy, approvalProblem, type ApprovalContext } from './approval.js'
import { createThrottledLogger } from './logging.js'
import {
  createRedisSettingsBackend,
  installRedisSettingsWeb,
  type RedisHostSettingsProvider,
} from './web.js'

/** Injeção do serviço de ferramentas do host. */
export const inject = ['tools']

/** Nome do plugin no registro do host (diagnóstico). */
export const name = 'redis'

/** Esquema de configuração do host (usado por "Configurações → Plugins → Redis"). */
export const Config = RedisConfigSchema

/** Decisão do waterfall `tools/pre-execute` do host. */
type RedisPreToolDecision =
  | { kind: 'allow' }
  | { kind: 'deny'; reason: string }
  | { kind: 'ask'; reason?: string }

/** Campos de execução de ferramenta lidos pela política de aprovação. */
interface RedisToolExecution {
  readonly name: string
  readonly arguments: unknown
}

/** Listener waterfall de `tools/pre-execute` do host. */
type RedisPreExecuteListener = (
  exec: RedisToolExecution,
  next: () => Promise<RedisPreToolDecision>,
) => Promise<RedisPreToolDecision>

/** Superfície mínima de ctx exigida pelo plugin. */
export interface RedisPluginContext extends ApprovalContext {
  tools: {
    register(definition: RedisToolDefinition): () => void
    /**
     * Guard monotônico do host: uma negação aqui não pode ser revertida por nenhum listener
     * registrado depois. Ausente em hosts mais antigos — nesse caso, as mesmas negações ficam no
     * `tools/pre-execute`.
     */
    guard?(guard: (execution: unknown) => string | undefined): (() => void) | void
  }
  fiber?: { entry?: { options?: { id?: string } } }
  provide?<T>(key: string, value: T): () => void
  settings?: unknown
  inject?(deps: readonly string[], callback: (ctx: any) => void): unknown
  effect?(effect: () => (() => unknown) | void, label?: string): unknown
  on(event: 'tools/pre-execute', listener: RedisPreExecuteListener): () => void
  on(event: 'dispose', listener: () => void): () => void
}

/** Logger aceito pelo host (opcional nas versões mais novas). */
interface RedisLogger {
  info(...args: unknown[]): void
  warn(...args: unknown[]): void
  error(...args: unknown[]): void
}

const MAX_APPROVAL_VALUE_CHARS = 120

/** Formata com segurança um valor que vai para o cartão de aprovação. */
function formatApprovalValue(value: unknown): string {
  let text: string
  if (value === undefined) {
    text = 'undefined'
  } else if (typeof value === 'number' && !Number.isFinite(value)) {
    text = String(value)
  } else {
    try {
      const json = JSON.stringify(value)
      text = json !== undefined ? json : String(value)
    } catch {
      text = String(value)
    }
  }
  text = text.replace(/\r\n|\r|\n/g, '\\n')
  return text.length > MAX_APPROVAL_VALUE_CHARS ? text.slice(0, MAX_APPROVAL_VALUE_CHARS) + '…' : text
}

/** Descreve a conexão de destino no cartão de aprovação (sem credenciais). */
function describeTarget(cfg: ResolvedRedisConfig, requestedName: string | undefined): string {
  const target = requestedName !== undefined
    ? cfg.connections.find((item) => item.name.toLowerCase() === requestedName.toLowerCase())
    : cfg.connections[0]
  if (target === undefined) {
    return 'Conexão de destino: ' + (requestedName ?? '(não informada)') + ' (não encontrada na configuração)'
  }
  return 'Conexão de destino: ' + target.name + ' (redis @ ' + target.host + ':' + target.port + '/' + target.db + ')'
}

/**
 * Fachada estável para `ctx.redis`: encaminha cada chamada ao serviço da conexão padrão atual.
 * Como a configuração é viva, o serviço pode ser recriado a qualquer momento; a fachada continua
 * válida e passa a apontar para o novo serviço sem que as plugins consumidoras percebam.
 */
function createRedisFacade(registry: RedisRegistry): RedisService {
  return new Proxy({} as RedisService, {
    get(_target, prop, receiver) {
      const service = registry.defaultService()
      const value = Reflect.get(service as object, prop, receiver)
      return typeof value === 'function' ? value.bind(service) : value
    },
    has(_target, prop) {
      return prop in (registry.defaultService() as object)
    },
    ownKeys() {
      return Reflect.ownKeys(registry.defaultService() as object)
    },
    getOwnPropertyDescriptor(_target, prop) {
      const descriptor = Reflect.getOwnPropertyDescriptor(registry.defaultService() as object, prop)
      return descriptor !== undefined ? { ...descriptor, configurable: true } : undefined
    },
  })
}

/**
 * Entrada do plugin: resolve a configuração, monta os serviços por conexão, registra as
 * ferramentas e instala o gate de aprovação das escritas.
 */
export function apply(ctx: RedisPluginContext, config?: RedisConfig | null): void {
  const live = liveConfig((config ?? {}) as RedisConfig)
  // Valida a configuração já na inicialização: uma configuração inválida falha de forma
  // explícita, sem registrar ferramenta ou listener algum.
  resolveConfig(live)
  const getCfg = (): ResolvedRedisConfig => resolveConfig(live)

  // O servidor MCP reserva stdout para o JSON-RPC: todo log do plugin vai para stderr.
  const logger: RedisLogger = {
    info: (...args: unknown[]) => console.error('[mcode-redis]', ...args),
    warn: (...args: unknown[]) => console.error('[mcode-redis] AVISO:', ...args),
    error: (...args: unknown[]) => console.error('[mcode-redis] ERRO:', ...args),
  }

  const registry = new RedisRegistry({
    logger: createThrottledLogger(logger),
    onServiceReady: (service, error) => {
      if (error !== undefined) {
        logger.error(`falha ao conectar em ${service.connectionName}: ${String(error)}`)
        return
      }
      logger.info(`pool de conexões pronto: ${service.connectionName}`)
    },
  })
  registry.sync(getCfg())

  const disposers: Array<() => void> = []

  // Painel de configurações: o backend lê a configuração viva e persiste pelo serviço settings do
  // host. O serviço é opcional — no MiniMax Code o `ctx.inject` é um noop, e o plugin segue
  // funcionando com a configuração do arquivo JSON do usuário.
  let injectedSettingsProvider: RedisHostSettingsProvider | undefined
  if (typeof ctx.inject === 'function') {
    try {
      const offSettings = ctx.inject(['settings'], (sCtx: any) => {
        const provider = sCtx?.settings as RedisHostSettingsProvider | undefined
        if (provider !== undefined && provider !== null) {
          injectedSettingsProvider = provider
          if (typeof sCtx.effect === 'function') {
            sCtx.effect(() => () => {
              if (injectedSettingsProvider === provider) injectedSettingsProvider = undefined
            }, 'dsh-redis: settings provider')
          }
        }
        if (typeof provider?.configure === 'function') {
          if (typeof sCtx.effect === 'function') {
            sCtx.effect(() => {
              const off = provider.configure!({ auto: false }, ctx.fiber)
              return typeof off === 'function' ? off : undefined
            }, 'dsh-redis: settings.configure')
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
      // Host sem serviço settings: segue apenas com as ferramentas.
    }
  }
  const settingsBackend = createRedisSettingsBackend(ctx, live, {
    getProvider: () => injectedSettingsProvider,
  })
  disposers.push(installRedisSettingsWeb(ctx, settingsBackend))

  // Expõe o serviço para as outras plugins do profile. O `provide` só existe em versões do host
  // que suportam serviços nomeados; quando não existe, as ferramentas continuam funcionando.
  const facade = createRedisFacade(registry)
  if (typeof ctx.provide === 'function') {
    try {
      const off = ctx.provide('redis', facade)
      if (typeof off === 'function') disposers.push(off)
    } catch {
      // Host sem suporte a serviços nomeados: segue apenas com as ferramentas.
    }
  }

  const tools = buildRedisTools(registry, getCfg)
  // As ferramentas são registradas sempre: o interruptor `tools.enabled` é decidido no gate, a
  // cada chamada. Assim, ligar e desligar vale na chamada seguinte, sem reiniciar o DSH — o que
  // não aconteceria se o interruptor decidisse o registro.
  for (const definition of tools) {
    disposers.push(ctx.tools.register(definition))
  }

  const policyOf = (exec: unknown) => approvalPolicy(ctx, exec)

  /**
   * Decisões de negação que não dependem de nada assíncrono.
   *
   * São aplicadas pelo guard do host, que é **monotônico**: nenhum listener registrado depois
   * consegue transformar a negação de volta em permissão. As mesmas decisões continuam no
   * `tools/pre-execute` como reserva, para hosts que ainda não exponham `ctx.tools.guard`.
   */
  const denyReason = (exec: { name: string; arguments?: unknown }, cfg: ResolvedRedisConfig): string | undefined => {
    // O gate só age sobre as ferramentas deste plugin: as de outras plugins atravessam intactas.
    if (!isRedisTool(exec.name)) return undefined
    // O interruptor geral desliga todas as ferramentas do plugin, de leitura inclusive.
    if (!cfg.tools.enabled) {
      return 'As ferramentas do Redis estão desligadas pela configuração (tools.enabled=false); nenhuma operação foi executada. '
        + 'Ative "tools.enabled" no arquivo de configuração do plugin (~/.mcode-suite/redis.json) / '
        + 'Redis tools are disabled by config (tools.enabled=false).'
    }
    const kind = redisToolKind(exec.name)
    if (kind === 'read') return undefined
    const args = (typeof exec.arguments === 'object' && exec.arguments !== null ? exec.arguments : {}) as Record<string, unknown>
    const requestedName = typeof args.connection === 'string' && args.connection.trim() !== ''
      ? args.connection.trim()
      : undefined
    const targetConn = requestedName !== undefined
      ? cfg.connections.find((item) => item.name.toLowerCase() === requestedName.toLowerCase())
      : cfg.connections[0]

    if (cfg.readOnly) {
      return 'A configuração global atual está em modo somente leitura (readOnly=true); as ferramentas de escrita do Redis estão desabilitadas / Global read-only configuration; Redis write tools are disabled.'
    }
    if (targetConn?.readOnly === true) {
      return 'A conexão de destino ' + targetConn.name + ' está configurada como somente leitura (readOnly=true); as ferramentas de escrita estão desabilitadas nesta conexão / Connection "' + targetConn.name + '" is read-only; Redis write tools are disabled on it.'
    }
    if (kind === 'destructive' && !cfg.tools.allowDestructive) {
      return 'A ferramenta "' + exec.name + '" é destrutiva e está bloqueada pela configuração (tools.allowDestructive=false). Ative "tools.allowDestructive" no arquivo de configuração do plugin (~/.mcode-suite/redis.json) para liberá-la / Tool "' + exec.name + '" is destructive and disabled by config (tools.allowDestructive=false).'
    }
    return undefined
  }

  // Guard monotônico do host: a negação vale não importa o que outro listener decida depois.
  if (typeof ctx.tools.guard === 'function') {
    const offGuard = ctx.tools.guard(
      (execution: unknown) => denyReason(execution as { name: string; arguments?: unknown }, getCfg()),
    )
    if (typeof offGuard === 'function') disposers.push(offGuard)
  }

  // Gate de aprovação: decide, antes da execução, se a operação é permitida, se exige
  // confirmação ou se deve ser recusada. O gate é registrado sempre, para que uma mudança de
  // configuração salva no painel passe a valer imediatamente.
  const offPreExecute = ctx.on('tools/pre-execute', async (exec, next) => {
    // Ferramentas de outras plugins atravessam o gate sem alteração.
    if (!isRedisTool(exec.name)) return next()
    const cfg = getCfg()

    // Reserva para hosts sem `ctx.tools.guard`: as mesmas negações do guard. Vem antes de atalhar
    // a leitura, porque o interruptor geral desliga até as ferramentas de leitura.
    const denied = denyReason(exec, cfg)
    if (denied !== undefined) {
      return { kind: 'deny', reason: denied }
    }

    const kind = redisToolKind(exec.name)
    if (kind === 'read') return next()
    const args = (typeof exec.arguments === 'object' && exec.arguments !== null ? exec.arguments : {}) as Record<string, unknown>
    const requestedName = typeof args.connection === 'string' && args.connection.trim() !== ''
      ? args.connection.trim()
      : undefined

    if (requestedName !== undefined && cfg.connections.find((item) => item.name.toLowerCase() === requestedName.toLowerCase()) === undefined) {
      return {
        kind: 'deny',
        reason: 'Nenhuma conexão Redis chamada ' + requestedName + ' foi encontrada. Chame redis_list para ver os nomes de conexão existentes.',
      }
    }

    // As primitivas de lock acompanham o modo somente leitura, mas não pedem confirmação: exigir
    // aprovação em cada passo tornaria o par aquisição/liberação impraticável.
    if (kind === 'lock') return next()
    // Escritas e operações destrutivas passam pela aprovação de escrita.
    if (!cfg.writeApproval) return next()

    const downstream = await next()
    if (downstream.kind === 'deny') return downstream
    const problem = approvalProblem(policyOf(exec), 'writeApproval')
    if (problem) return { kind: 'deny', reason: problem }

    const lines = ['A operação de escrita no Redis requer confirmação:', describeTarget(cfg, requestedName)]
    if (typeof args.key === 'string' && args.key.trim() !== '') {
      lines.push('Chave: ' + args.key.trim())
    }
    if (Array.isArray(args.keys) && args.keys.length > 0) {
      const keys = args.keys.map((key) => String(key))
      // O cartão de confirmação precisa caber na tela: as chaves são resumidas.
      const shown = keys.slice(0, 20)
      const extra = keys.length > shown.length ? ' (+' + (keys.length - shown.length) + ' outras)' : ''
      lines.push('Chaves: ' + shown.join(', ') + extra)
    }
    if (typeof args.field === 'string' && args.field.trim() !== '') {
      lines.push('Campo: ' + args.field.trim())
    }
    if (args.value !== undefined) {
      lines.push('Valor: ' + formatApprovalValue(args.value))
    }
    if (typeof args.ttlSeconds === 'number') {
      lines.push('TTL: ' + args.ttlSeconds + 's')
    }
    return { kind: 'ask', reason: lines.join('\n') }
  })
  if (typeof offPreExecute === 'function') disposers.push(offPreExecute)

  // Aquece os pools e inicia as rotinas de renovação dos locks. O registro é dono do ciclo de
  // vida: cada serviço que ele cria já sai aquecido e com o watchdog rodando — inclusive os
  // serviços criados depois, quando a configuração muda no painel. A configuração pode ter mudado
  // desde o apply (o host aplica a configuração viva antes de carregar o plugin), então o registro
  // é sincronizado uma última vez aqui.
  registry.sync(getCfg())

  const teardown = async () => {
    for (const dispose of disposers.splice(0)) {
      try {
        dispose()
      } catch {
        // Um descarte com falha não pode impedir o restante do desligamento.
      }
    }
    await registry.dispose()
  }
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => teardown, 'redis.dispose()')
  } else if (typeof ctx.on === 'function') {
    ctx.on('dispose', () => { void teardown() })
  }
}

export * from './config.js'
export * from './types.js'
export * from './service.js'
export * from './registry.js'
export * from './tools.js'
export * from './web.js'
export { liveConfig, createVolatile, HostValidationError, type HostSchemaNode, type HostSchemaMeta, type VolatileRef } from './host-config.js'
