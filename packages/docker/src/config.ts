/**
 * Resolução de configuração do mcode-docker: caminho do engine, tempos limites, política de aprovação do exec e conexão remota (SSH).
 *
 * @module mcode-docker/config
 */
import { defaultSshPath, expandHome, type RemoteConfig } from './remote.js'

/** Configuração da linha do plugin (seção config do cordis.patch.yml, pode faltar). */
export interface DockerConfig {
  dockerPath?: string
  timeoutMs?: number
  graceMs?: number
  execApproval?: boolean
  manageApproval?: boolean
  /** Ativa o modo remoto: os comandos de contêiner passam a rodar via SSH na host remota em vez do engine local. */
  remote?: boolean
  /** Host remota, no formato admin@86.48.21.112; usada junto com remoteUser. */
  remoteHost?: string
  /** Nome de usuário remoto (usado quando remoteHost não tem @). */
  remoteUser?: string
  /** Caminho da chave privada SSH, com expansão de ~ suportada. */
  remoteKeyPath?: string
  /** Porta SSH, padrão 22. */
  remotePort?: number
  /** Engine de contêiner remoto, padrão podman. */
  remoteBinary?: string
  /** Prefixo do comando remoto, padrão sudo -n stackctl shell --. */
  remoteCommand?: string[]
  /** Caminho do cliente ssh, padrão o OpenSSH do sistema. */
  remoteSshPath?: string
  /** Opções extras do ssh -o. */
  remoteSshOptions?: string[]
}

/** Configuração já resolvida. */
export interface ResolvedDockerConfig {
  dockerPath: string
  timeoutMs: number
  graceMs: number
  execApproval: boolean
  manageApproval: boolean
  /** Configuração do modo remoto; no modo local é undefined. */
  remote?: RemoteConfig
}

const DEFAULT_REMOTE_COMMAND = ['sudo', '-n', 'stackctl', 'shell', '--']

function optionalText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * Le uma variavel de ambiente do MiniMax Code (MCODESUITE_DOCKER_*), com o nome antigo
 * do host original (DSH_DOCKER_*) como fallback.
 */
function envText(env: NodeJS.ProcessEnv, name: string): string {
  return optionalText(env['MCODESUITE_' + name]) || optionalText(env['DSH_' + name])
}

/**
 * Resolve a configuração da conexão remota.
 *
 * Critério do modo remoto: remote=true explícito, ou remoteHost informado (sem remote=false explícito).
 * Host, chave, engine e prefixo de comando aceitam fallback por variável de ambiente, para o profile não precisar expor caminhos sensíveis.
 */
export function resolveRemote(config: DockerConfig, env: NodeJS.ProcessEnv): RemoteConfig | undefined {
  const hostRaw = optionalText(config.remoteHost) || envText(env, 'DOCKER_REMOTE_HOST')
  const enabled = config.remote === true || (config.remote !== false && hostRaw !== '')
  if (!enabled) return undefined
  if (hostRaw === '') throw new Error('Ao ativar o modo remoto é obrigatório configurar remoteHost (no formato admin@86.48.21.112, ou junto com remoteUser).')

  const user = optionalText(config.remoteUser) || envText(env, 'DOCKER_REMOTE_USER')
  const host = hostRaw.includes('@') ? hostRaw : user !== '' ? user + '@' + hostRaw : hostRaw

  const keyRaw = optionalText(config.remoteKeyPath) || envText(env, 'DOCKER_REMOTE_KEY')
  const keyPath = keyRaw !== '' ? expandHome(keyRaw) : ''

  const binary = optionalText(config.remoteBinary) || envText(env, 'DOCKER_REMOTE_BINARY') || 'podman'

  let command: string[]
  if (config.remoteCommand !== undefined) {
    if (!Array.isArray(config.remoteCommand) || config.remoteCommand.some((part) => typeof part !== 'string' || part.trim() === '')) {
      throw new Error('remoteCommand deve ser um array de strings não vazias.')
    }
    command = config.remoteCommand.map((part) => part.trim())
  } else {
    const fromEnv = envText(env, 'DOCKER_REMOTE_COMMAND')
    command = fromEnv !== '' ? fromEnv.split(/\s+/).filter(Boolean) : [...DEFAULT_REMOTE_COMMAND]
  }

  let port = 22
  if (config.remotePort !== undefined) {
    if (typeof config.remotePort !== 'number' || !Number.isInteger(config.remotePort) || config.remotePort < 1 || config.remotePort > 65535) {
      throw new Error('remotePort deve ser um inteiro entre 1 e 65535.')
    }
    port = config.remotePort
  }

  const sshPath = optionalText(config.remoteSshPath) || envText(env, 'DOCKER_SSH_PATH') || defaultSshPath()
  const sshOptions = Array.isArray(config.remoteSshOptions)
    ? config.remoteSshOptions.filter((option): option is string => typeof option === 'string' && option.trim() !== '')
    : []

  return { host, binary, command, keyPath, port, sshPath, sshOptions }
}

/**
 * Resolve e valida a configuração.
 */
export function resolveConfig(config: DockerConfig | undefined | null, env: NodeJS.ProcessEnv = process.env): ResolvedDockerConfig {
  const cfg = config ?? {}
  const dockerPath = typeof cfg.dockerPath === 'string' && cfg.dockerPath.trim() !== '' ? cfg.dockerPath.trim() : (envText(env, 'DOCKER_PATH') || 'docker')
  let timeoutMs = 60000
  if (cfg.timeoutMs !== undefined) {
    if (typeof cfg.timeoutMs !== 'number' || !Number.isFinite(cfg.timeoutMs) || cfg.timeoutMs <= 0) throw new Error('timeoutMs deve ser um número maior que 0 (milissegundos).')
    timeoutMs = Math.min(10 * 60 * 1000, Math.max(5000, Math.round(cfg.timeoutMs)))
  }
  let graceMs = 15000
  if (cfg.graceMs !== undefined) {
    if (typeof cfg.graceMs !== 'number' || !Number.isFinite(cfg.graceMs) || cfg.graceMs <= 0) throw new Error('graceMs deve ser um número maior que 0 (milissegundos).')
    graceMs = Math.min(120000, Math.max(1000, Math.round(cfg.graceMs)))
  }
  const execApproval = cfg.execApproval !== false
  const manageApproval = cfg.manageApproval !== false
  const remote = resolveRemote(cfg, env)
  return { dockerPath, timeoutMs, graceMs, execApproval, manageApproval, ...(remote ? { remote } : {}) }
}

/** Valida nome/ID de contêiner, evitando injeção de argumentos (rejeita tudo fora de letras, dígitos e _-.:/). */
export function assertContainerRef(value: string): string {
  const trimmed = value.trim()
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(trimmed)) {
    throw new Error('Nome/ID de contêiner inválido (precisa começar com letra ou dígito; depois pode conter _ . : -): ' + value)
  }
  return trimmed
}
