/**
 * Varredura incremental do git diff: apenas as linhas adicionadas do unified
 * diff são interpretadas e mapeadas para os números de linha do arquivo novo.
 *
 * @module mcode-code-security/diff
 */

import path from 'node:path'
import { createHash } from 'node:crypto'
import type { Finding } from './scanner.js'
import type { SecurePolicy } from './policy.js'
import { isExcludedPath, scanLineSet } from './scanner.js'
import type { ProcessRunner } from './runner.js'
import { prepareRawDiff } from './git-safety.js'

export interface DiffLine {
  line: number
  text: string
}

export interface DiffFile {
  file: string
  added: DiffLine[]
  context?: DiffLine[]
}

export interface DiffScanResult {
  base: string
  filesChanged: number
  filesScanned: number
  filesSkipped: number
  addedLines: number
  findings: Finding[]
  diff: string
}

const MAX_DIFF_LINES = 100_000
const MAX_DIFF_FILES = 2_000
const MAX_DIFF_ADDED_LINES = 50_000

function* lines(value: string): Generator<string> {
  let start = 0
  for (;;) {
    const end = value.indexOf('\n', start)
    if (end < 0) {
      if (start < value.length) yield value.slice(start)
      return
    }
    const stop = end > start && value.charCodeAt(end - 1) === 13 ? end - 1 : end
    yield value.slice(start, stop)
    start = end + 1
  }
}

/**
 * Neutraliza os hooks executáveis da configuração do próprio repositório.
 *
 * `-c core.fsmonitor=false`: caso contrário, `git diff` / `git ls-files --others`
 * executariam o comando fsmonitor definido em `.git/config` do repositório
 * varrido.
 */
export const GIT_SAFE_CONFIG_ARGS: readonly string[] = ['-c', 'core.fsmonitor=false', '-c', 'core.untrackedCache=false', '-c', 'core.attributesFile=' + (process.platform === 'win32' ? 'NUL' : '/dev/null')]

/** Executa o git diff (por padrão HEAD, ou seja, mudanças não commitadas do workspace). */
export async function runGitDiff(runner: ProcessRunner, cwd: string, base: string, target?: string, timeoutMs = 30000, staged = false): Promise<string> {
  if (typeof base !== 'string' || base.trim() === '' || base.trim().startsWith('-') || base.includes('\0')) {
    throw new Error('O parâmetro base deve ser um Git ref não vazio, não uma opção de comando do Git.')
  }
  const env = { GIT_ATTR_NOSYSTEM: '1' }
  const isolation = await prepareRawDiff(async args => {
    const result = await runner.run(['git', ...GIT_SAFE_CONFIG_ARGS, ...args], { cwd, timeoutMs: Math.min(timeoutMs, 10000), env })
    if (result.exitCode !== 0) throw new Error('Não foi possível ler os metadados de segurança do Git; a revisão está incompleta')
    return result.stdout
  })
  const argv = ['git', ...GIT_SAFE_CONFIG_ARGS, isolation.option, 'diff']
  if (staged) argv.push('--cached')
  argv.push('--no-ext-diff', '--no-textconv', '--no-color', '--relative',
    '--src-prefix=a/', '--dst-prefix=b/', '--unified=3',
    '--output-indicator-new=+', '--output-indicator-old=-', '--output-indicator-context= ',
    base.trim(), '--')
  if (target !== undefined && target.trim() !== '') argv.push(target.trim())
  const result = await runner.run(argv, { timeoutMs, cwd, env })
  isolation.verify()
  // Never disable attribute isolation on an older or incompatible Git. Doing
  // so can execute a repository's clean filter and accept its altered output.
  if (result.exitCode !== 0 && /attr-source/i.test(result.stderr)) {
    throw new Error('O Git atual não permite ativar o isolamento seguro de atributos (--attr-source); o diff não foi executado sem proteção e a revisão está incompleta. Atualize para um Git que suporte essa opção ou use a varredura completa de arquivos.')
  }
  if (result.exitCode !== 0 && result.exitCode !== 1) {
    throw new Error('O git diff falhou (código de saída ' + String(result.exitCode) + '): ' + result.stderr.trim().split(/\r?\n/).slice(-4).join(' | '))
  }
  if (result.stdout.trim() === '') return ''
  return result.stdout
}

function invalidDiff(): Error {
  return new Error('O git diff está incompleto ou com formato inválido; não é possível confirmar que todas as linhas adicionadas foram revisadas.')
}

function diffLimit(): Error {
  return new Error('O git diff excedeu o limite de análise (100000 linhas, 2000 arquivos, 50000 linhas adicionadas); a revisão está incompleta e o registro existente não foi coberto.')
}

/** Git quotes unusual path bytes using C escapes, including octal UTF-8. */
function decodeGitPath(value: string): string {
  if (!value.startsWith('"')) return value.replace(/\t.*$/, '')
  const chunks: Buffer[] = []
  const escapes: Record<string, number> = { a: 7, b: 8, f: 12, n: 10, r: 13, t: 9, v: 11, '\\': 92, '"': 34 }
  let literal = ''
  for (let index = 1; index < value.length; index++) {
    const char = value[index]!
    if (char === '"') {
      if (!/^(?:\t.*)?$/.test(value.slice(index + 1))) throw invalidDiff()
      chunks.push(Buffer.from(literal))
      try { return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)) }
      catch { throw invalidDiff() }
    }
    if (char !== '\\') { literal += char; continue }
    chunks.push(Buffer.from(literal))
    literal = ''
    const octal = /^[0-7]{1,3}/.exec(value.slice(index + 1))
    if (octal !== null) {
      const byte = Number.parseInt(octal[0], 8)
      if (byte > 255) throw invalidDiff()
      chunks.push(Buffer.from([byte]))
      index += octal[0].length
    } else {
      const byte = escapes[value[++index]!]
      if (byte === undefined) throw invalidDiff()
      chunks.push(Buffer.from([byte]))
    }
  }
  throw invalidDiff()
}

/** Analisa o unified diff e devolve, por arquivo, as linhas adicionadas e seus novos números de linha. */
export function parseDiff(diff: string, cwd: string): DiffFile[] {
  const files: DiffFile[] = []
  let current: DiffFile | null = null
  let newLine = 0
  let oldRemaining = 0
  let newRemaining = 0
  let hasFileHeader = false
  let lineCount = 0
  let addedLineCount = 0
  for (const raw of lines(diff)) {
    if (++lineCount > MAX_DIFF_LINES) throw diffLimit()
    // Interpret hunk bodies before headers: source text may itself start "+++".
    if (oldRemaining > 0 || newRemaining > 0) {
      if (raw.startsWith('\\')) continue
      if (raw.startsWith('+') && newRemaining > 0) {
        if (++addedLineCount > MAX_DIFF_ADDED_LINES) throw diffLimit()
        current?.added.push({ line: newLine, text: raw.slice(1) })
        newRemaining--
        newLine++
      } else if (raw.startsWith('-') && oldRemaining > 0) {
        oldRemaining--
      } else if (raw.startsWith(' ') && oldRemaining > 0 && newRemaining > 0) {
        if (current !== null) (current.context ??= []).push({ line: newLine, text: raw.slice(1) })
        oldRemaining--
        newRemaining--
        newLine++
      } else {
        throw invalidDiff()
      }
      continue
    }
    if (raw.startsWith('diff --git ')) {
      current = null
      hasFileHeader = false
      continue
    }
    if (raw.startsWith('+++ ')) {
      const file = decodeGitPath(raw.slice(4))
      if (file !== '/dev/null' && (!file.startsWith('b/') || file.length <= 2)) throw invalidDiff()
      current = file === '/dev/null' ? null : { file: file.slice(2), added: [] }
      if (current !== null) {
        if (files.length >= MAX_DIFF_FILES) throw diffLimit()
        files.push(current)
      }
      hasFileHeader = true
      newLine = 0
      continue
    }
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(raw)
    if (hunk !== null) {
      if (!hasFileHeader) throw invalidDiff()
      oldRemaining = Number(hunk[2] ?? 1)
      newRemaining = Number(hunk[4] ?? 1)
      newLine = Number(hunk[3])
      if (![oldRemaining, newRemaining, newLine].every(Number.isSafeInteger) || newRemaining > 0 && newLine < 1) throw invalidDiff()
      continue
    }
    if (raw.startsWith('@@') || raw.startsWith('+') || raw.startsWith('-') && !raw.startsWith('--- ')) throw invalidDiff()
  }
  if (oldRemaining > 0 || newRemaining > 0) throw invalidDiff()
  return files
}

function makeDiffId(ruleId: string, file: string, line: number, snippet: string): string {
  const hash = createHash('sha256').update('diff|' + ruleId + '|' + file + '|' + line + '|' + snippet.slice(0, 80)).digest('hex').slice(0, 10)
  return 'SRD-' + hash
}

/** Aplica as regras de varredura às linhas adicionadas do diff. */
export function scanDiff(diff: string, cwd: string, policy: SecurePolicy): DiffScanResult {
  const parsed = parseDiff(diff, cwd)
  const findings: Finding[] = []
  let addedLines = 0
  let filesSkipped = 0
  for (const file of parsed) {
    const rel = path.isAbsolute(file.file) ? path.relative(cwd, file.file) : file.file
    if (isExcludedPath(rel, policy)) { filesSkipped++; continue }
    addedLines += file.added.length
    const entries = [...(file.context ?? []), ...file.added].sort((a, b) => a.line - b.line)
    findings.push(...scanLineSet(entries, rel, policy, new Set(file.added.map(line => line.line))).map((finding) => ({ ...finding, id: makeDiffId(finding.ruleId, rel, finding.line, finding.snippet) })))
  }
  findings.sort((a, b) => severityOrder(b.severity) - severityOrder(a.severity) || a.file.localeCompare(b.file) || a.line - b.line)
  return { base: 'HEAD', filesChanged: parsed.length, filesScanned: parsed.length - filesSkipped, filesSkipped, addedLines, findings, diff }
}

function severityOrder(severity: string): number {
  return severity === 'critical' ? 4 : severity === 'high' ? 3 : severity === 'medium' ? 2 : 1
}
