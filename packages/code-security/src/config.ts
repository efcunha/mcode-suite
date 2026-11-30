/**
 * Análise de configuração do dsh-code-security: limites de varredura, limiar
 * do gate e diretório de estado.
 *
 * @module mcode-code-security/config
 */

import path from 'node:path'
import { defaultSshPath, expandHome, type RemoteScanConfig } from './remote.js'

export type Severity = 'critical' | 'high' | 'medium' | 'low'
export type SourceEngine = 'builtin' | 'betterleaks' | 'semgrep'

export interface SecureConfig {
  engines?: SourceEngine[]
  enginePaths?: Partial<Record<SourceEngine | 'osv', string>>
  engineTimeoutMs?: number
  osvDatabaseDir?: string
  maxFiles?: number
  maxFileBytes?: number
  failOn?: Severity
  stateDir?: string
  /** Host remoto, no formato admin@86.48.21.112; depois de configurado, o secure_scan pode varrer o código de contêineres em um VPS. */
  remoteHost?: string
  /** Nome de usuário remoto (usado quando remoteHost não contém @). */
  remoteUser?: string
  /** Caminho da chave privada SSH; aceita a expansão de ~. */
  remoteKeyPath?: string
  /** Porta SSH, por padrão 22. */
  remotePort?: number
  /** Prefixo do comando remoto, por padrão sudo -n stackctl shell --. */
  remoteCommand?: string[]
  /** Caminho do cliente ssh, por padrão o OpenSSH do sistema. */
  remoteSshPath?: string
  /** Opções extras do ssh -o. */
  remoteSshOptions?: string[]
  /** Nome de contêiner padrão da varredura remota. */
  remoteContainer?: string
  /** Caminho padrão dentro do contêiner para a varredura remota. */
  remotePath?: string
}

export interface ResolvedSecureConfig {
  engines: SourceEngine[]
  enginePaths: Partial<Record<SourceEngine | 'osv', string>>
  engineTimeoutMs: number
  osvDatabaseDir?: string
  maxFiles: number
  maxFileBytes: number
  failOn: Severity
  stateDir: string
  stateDirRelative?: string
  /** Configuração da varredura remota; fica undefined quando remoteHost não é configurado. */
  remote?: RemoteScanConfig
}

export const DEFAULT_EXCLUDE_DIRS = ['node_modules', '.git', 'dist', 'build', 'out', 'coverage', '.next', '.cache', '.turbo', '.code-security']

const DEFAULT_REMOTE_COMMAND = ['sudo', '-n', 'stackctl', 'shell', '--']

function optionalText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** Resolve a configuração da varredura remota; sem remoteHost o modo remoto não é ativado. */
export function resolveRemote(config: SecureConfig): RemoteScanConfig | undefined {
  const hostRaw = optionalText(config.remoteHost)
  if (hostRaw === '') return undefined
  const user = optionalText(config.remoteUser)
  const host = hostRaw.includes('@') ? hostRaw : user !== '' ? user + '@' + hostRaw : hostRaw
  const keyRaw = optionalText(config.remoteKeyPath)
  let command: string[]
  if (config.remoteCommand !== undefined) {
    if (!Array.isArray(config.remoteCommand) || config.remoteCommand.some((part) => typeof part !== 'string' || part.trim() === '')) {
      throw new Error('remoteCommand deve ser um array de strings não vazias.')
    }
    command = config.remoteCommand.map((part) => part.trim())
  } else {
    command = [...DEFAULT_REMOTE_COMMAND]
  }
  let port = 22
  if (config.remotePort !== undefined) {
    if (typeof config.remotePort !== 'number' || !Number.isInteger(config.remotePort) || config.remotePort < 1 || config.remotePort > 65535) {
      throw new Error('remotePort deve ser um inteiro entre 1 e 65535.')
    }
    port = config.remotePort
  }
  const container = optionalText(config.remoteContainer)
  if (container === '') throw new Error('Ao configurar remoteHost, é obrigatório configurar remoteContainer (o nome do contêiner usado na varredura remota).')
  return {
    host,
    command,
    container,
    path: optionalText(config.remotePath) || '/app',
    keyPath: keyRaw !== '' ? expandHome(keyRaw) : '',
    port,
    sshPath: optionalText(config.remoteSshPath) || defaultSshPath(),
    sshOptions: Array.isArray(config.remoteSshOptions)
      ? config.remoteSshOptions.filter((option): option is string => typeof option === 'string' && option.trim() !== '')
      : [],
  }
}

export function resolveConfig(config: SecureConfig | undefined | null, cwd = process.cwd()): ResolvedSecureConfig {
  const cfg = config ?? {}
  const engines = cfg.engines ?? ['builtin']
  if (!Array.isArray(engines) || !engines.length || engines.some(e => !['builtin', 'betterleaks', 'semgrep'].includes(e))) throw new Error('Selecione ao menos um motor de varredura: builtin, betterleaks, semgrep')
  const enginePaths = cfg.enginePaths ?? {}
  if (!enginePaths || typeof enginePaths !== 'object' || Array.isArray(enginePaths) || Object.entries(enginePaths).some(([key, value]) => !['betterleaks','semgrep','osv'].includes(key) || typeof value !== 'string' || !value.trim() || /[\0\r\n]/.test(value))) throw new Error('enginePaths deve ser um mapeamento do nome do motor para o caminho do executável.')
  const engineTimeoutMs = cfg.engineTimeoutMs ?? 60000
  if (!Number.isInteger(engineTimeoutMs) || engineTimeoutMs < 1000 || engineTimeoutMs > 180000) throw new Error('engineTimeoutMs deve ser um inteiro entre 1000 e 180000.')
  if (cfg.osvDatabaseDir !== undefined && (typeof cfg.osvDatabaseDir !== 'string' || !cfg.osvDatabaseDir.trim() || /[\0\r\n]/.test(cfg.osvDatabaseDir))) throw new Error('osvDatabaseDir deve ser o caminho de um diretório de cache não vazio.')
  let maxFiles = 5000
  if (cfg.maxFiles !== undefined) {
    if (typeof cfg.maxFiles !== 'number' || !Number.isFinite(cfg.maxFiles) || cfg.maxFiles <= 0) throw new Error('maxFiles deve ser um número maior que 0.')
    maxFiles = Math.min(100000, Math.max(10, Math.round(cfg.maxFiles)))
  }
  let maxFileBytes = 2 * 1024 * 1024
  if (cfg.maxFileBytes !== undefined) {
    if (typeof cfg.maxFileBytes !== 'number' || !Number.isFinite(cfg.maxFileBytes) || cfg.maxFileBytes <= 0) throw new Error('maxFileBytes deve ser um número maior que 0 (bytes).')
    maxFileBytes = Math.min(20 * 1024 * 1024, Math.max(64 * 1024, Math.round(cfg.maxFileBytes)))
  }
  const failOn: Severity = cfg.failOn === 'critical' || cfg.failOn === 'high' || cfg.failOn === 'medium' || cfg.failOn === 'low' ? cfg.failOn : 'medium'
  const stateDir = typeof cfg.stateDir === 'string' && cfg.stateDir.trim() !== '' ? path.resolve(cwd, cfg.stateDir.trim()) : path.join(cwd, '.code-security')
  const rawStateDir = typeof cfg.stateDir === 'string' && cfg.stateDir.trim() ? cfg.stateDir.trim() : '.code-security'
  const remote = resolveRemote(cfg)
  return { maxFiles, maxFileBytes, failOn, stateDir, engines: [...new Set(engines)], enginePaths: { ...enginePaths }, engineTimeoutMs, ...(cfg.osvDatabaseDir ? { osvDatabaseDir: path.resolve(cwd, cfg.osvDatabaseDir) } : {}), ...(path.isAbsolute(rawStateDir) ? {} : { stateDirRelative: rawStateDir }), ...(remote ? { remote } : {}) }
}

export function optionalString(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key]
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

export function requiredString(args: Record<string, unknown>, key: string, label: string): string {
  const value = optionalString(args, key)
  if (value === undefined) throw new Error(label + ' (parâmetro ' + key + ') é obrigatório; forneça uma string não vazia.')
  return value
}

export function optionalInteger(args: Record<string, unknown>, key: string, label: string, lo: number, hi: number, fallback: number): number {
  const value = args[key]
  if (value === undefined || value === null) return fallback
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(label + ' (parâmetro ' + key + ') deve ser um número.')
  const rounded = Math.round(value)
  if (rounded < lo || rounded > hi) throw new Error(label + ' (parâmetro ' + key + ') deve estar entre ' + lo + ' e ' + hi + '.')
  return rounded
}
