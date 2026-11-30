/**
 * Arquivo de política do projeto .code-security.json: diretórios excluídos,
 * regras ignoradas e limiar do gate.
 *
 * @module mcode-code-security/policy
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { boundedFile, workspaceTarget } from './workspace.js'

export interface PolicyIgnore {
  ruleId?: string
  file?: string
  reason?: string
}

export interface SecurePolicy {
  version: 1
  exclude: string[]
  ignore: PolicyIgnore[]
  failOn?: 'critical' | 'high' | 'medium' | 'low'
}

export const DEFAULT_POLICY: SecurePolicy = Object.freeze({
  version: 1,
  exclude: [],
  ignore: [],
})

export const POLICY_FILE = '.code-security.json'
const MAX_POLICY_FILE_BYTES = 256 * 1024
const MAX_POLICY_EXCLUDES = 256
const MAX_POLICY_IGNORES = 512
const MAX_POLICY_PATTERN_LENGTH = 1024
const MAX_POLICY_PATTERN_TOTAL_LENGTH = 32 * 1024

export function policyPath(cwd: string): string {
  return path.join(cwd, POLICY_FILE)
}

export async function loadPolicy(cwd: string): Promise<SecurePolicy> {
  try {
    const file = await workspaceTarget(cwd, POLICY_FILE)
    const stat = await fs.lstat(file)
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('A política de segurança deve ser um arquivo comum dentro do workspace')
    const workspaceRoot = await fs.realpath(cwd)
    const text = (await boundedFile(file, MAX_POLICY_FILE_BYTES, undefined, stat, workspaceRoot)).toString('utf8')
    const parsed: unknown = JSON.parse(text)
    const obj = (parsed ?? {}) as Record<string, unknown>
    return normalizePolicy(obj)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('Não foi possível ler a política de segurança ou ela tem formato inválido; o arquivo original foi preservado: ' + (error instanceof Error ? error.message : String(error)))
    return { ...DEFAULT_POLICY, exclude: [...DEFAULT_POLICY.exclude], ignore: [] }
  }
}

export function normalizePolicy(obj: Record<string, unknown>): SecurePolicy {
  const excludeRaw = Array.isArray(obj.exclude) ? obj.exclude : []
  const ignoreRaw = Array.isArray(obj.ignore) ? obj.ignore : []
  if (excludeRaw.length > MAX_POLICY_EXCLUDES) throw new Error('A lista de exclusões da política de segurança excede o limite de quantidade.')
  if (ignoreRaw.length > MAX_POLICY_IGNORES) throw new Error('A lista de ignorados da política de segurança excede o limite de quantidade.')
  let patternLength = 0
  const checkedPattern = (value: unknown, label: string): string => {
    if (typeof value !== 'string') throw new Error(label + ' deve ser uma string.')
    if (value.length > MAX_POLICY_PATTERN_LENGTH) throw new Error(label + ' excede o limite de comprimento.')
    patternLength += value.length
    if (patternLength > MAX_POLICY_PATTERN_TOTAL_LENGTH) throw new Error('O comprimento total dos globs da política de segurança excede o limite.')
    globToRegex(value)
    return value
  }
  const exclude = excludeRaw.map(value => checkedPattern(value, 'Exclusão da política de segurança'))
  const ignore: PolicyIgnore[] = []
  for (const item of ignoreRaw) {
    if (typeof item !== 'object' || item === null) continue
    const rec = item as Record<string, unknown>
    if (!(typeof rec.ruleId === 'string' && rec.ruleId.trim() !== '') && !(typeof rec.file === 'string' && rec.file.trim() !== '')) throw new Error('Cada regra ignorada precisa informar ruleId ou file; uma regra vazia não pode desativar todas as verificações.')
    ignore.push({
      ruleId: typeof rec.ruleId === 'string' && rec.ruleId !== '' ? rec.ruleId : undefined,
      file: typeof rec.file === 'string' && rec.file !== '' ? checkedPattern(rec.file, 'Padrão de arquivo da política de segurança') : undefined,
      reason: typeof rec.reason === 'string' ? rec.reason : '',
    })
  }
  const failOn = obj.failOn === 'critical' || obj.failOn === 'high' || obj.failOn === 'medium' || obj.failOn === 'low' ? obj.failOn : undefined
  return { version: 1, exclude, ignore, failOn }
}

export async function savePolicy(cwd: string, policy: SecurePolicy, signal?: AbortSignal): Promise<string> {
  signal?.throwIfAborted()
  const contents = JSON.stringify(policy, null, 2) + '\n'
  if (Buffer.byteLength(contents) > MAX_POLICY_FILE_BYTES) throw new Error('A política de segurança excede o limite de 256 KiB; o arquivo original foi preservado.')
  const file = policyPath(cwd)
  const tmp = file + '.tmp-' + randomUUID()
  try { await fs.writeFile(tmp, contents, { flag: 'wx', mode: 0o600, signal }); signal?.throwIfAborted(); await fs.rename(tmp, file) }
  finally { await fs.unlink(tmp).catch(() => {}) }
  return file
}

const GLOB_CACHE_LIMIT = 256
const GLOB_CACHE_MAX_LENGTH = 4096
const globCache = new Map<string, RegExp>()

function globToRegex(glob: string): RegExp {
  if (glob.length > MAX_POLICY_PATTERN_LENGTH) throw new Error('O padrão glob da política de segurança excede o limite de comprimento.')
  const cached = globCache.get(glob)
  if (cached) {
    globCache.delete(glob)
    globCache.set(glob, cached)
    return cached
  }
  let source = ''
  for (let index = 0; index < glob.length; index++) {
    if (glob[index] !== '*') {
      source += /[.*+?^${}()|[\]\\]/.test(glob[index]!) ? '\\' + glob[index] : glob[index]
      continue
    }
    if (glob[index + 1] === '*') { source += '.*'; index++ }
    else source += '[^/]*'
  }
  const regex = new RegExp('(^|/)' + source + '($|/)')
  if (glob.length <= GLOB_CACHE_MAX_LENGTH) {
    if (globCache.size >= GLOB_CACHE_LIMIT) globCache.delete(globCache.keys().next().value!)
    globCache.set(glob, regex)
  }
  return regex
}

export function policyExcludesDir(policy: SecurePolicy, rel: string): boolean {
  return policy.exclude.some((pattern) => globToRegex(pattern).test(rel))
}

export function policyIgnores(policy: SecurePolicy, ruleId: string, file: string): boolean {
  return policy.ignore.some((item) => {
    if (item.ruleId !== undefined && item.ruleId !== ruleId) return false
    if (item.file !== undefined && !globToRegex(item.file).test(file)) return false
    return true
  })
}
