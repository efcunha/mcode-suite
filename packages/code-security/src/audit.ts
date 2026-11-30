import fs from 'node:fs/promises'
import path from 'node:path'
import type { ResolvedSecureConfig, SourceEngine } from './config.js'
import { DEFAULT_EXCLUDE_DIRS } from './config.js'
import type { ProcessRunner } from './runner.js'
import type { SecurePolicy } from './policy.js'
import { policyIgnores } from './policy.js'
import { GIT_SAFE_CONFIG_ARGS, parseDiff, runGitDiff, scanDiff } from './diff.js'
import { isExcludedPath, scanPath, scanText, severityRank, type Finding } from './scanner.js'
import { mergeFindings, scanExternal, type EngineCoverage, type ScanDocument } from './engines.js'
import { buildRemoteScanArgv, parseRemoteManifest } from './remote.js'
import { boundedFile } from './workspace.js'

export type ScanScope =
  | { kind: 'scan'; target?: string }
  | { kind: 'diff'; target?: string; base: string; staged: boolean; includeUntracked?: boolean }
  | { kind: 'remote'; container: string; path: string }
const MAX_UNTRACKED_PATHS = 10_000

function countGitPaths(value: string): number {
  let count = 0, start = 0
  for (let index = 0; index < value.length; index++) {
    if (value.charCodeAt(index) !== 0) continue
    if (index > start) count++
    start = index + 1
  }
  if (start < value.length) count++
  return count
}

function* gitPaths(value: string): Generator<string> {
  let start = 0
  for (;;) {
    const end = value.indexOf('\0', start)
    if (end < 0) {
      if (start < value.length) yield value.slice(start)
      return
    }
    if (end > start) yield value.slice(start, end)
    start = end + 1
  }
}

export function sourceEngines(value: unknown, defaults: SourceEngine[]): SourceEngine[] {
  if (value === undefined) return [...defaults]
  if (!Array.isArray(value) || !value.length || value.length > 3 || value.some(e => !['builtin','betterleaks','semgrep'].includes(e)) || new Set(value).size !== value.length) throw new Error('engines deve ser escolhido entre builtin, betterleaks e semgrep, sem repetição e sem vazio.')
  return value as SourceEngine[]
}

export async function runSourceCheck(scope: ScanScope, cfg: ResolvedSecureConfig, cwd: string, runner: ProcessRunner, engines: SourceEngine[], policy: SecurePolicy, signal?: AbortSignal) {
  const workspaceRoot = await fs.realpath(cwd)
  const documents: ScanDocument[] = []; let documentBytes = 0, truncated = false
  const collect = (doc: ScanDocument) => { const size = Buffer.byteLength(doc.text); if (documentBytes + size > 64 * 1024 * 1024) { truncated = true; return }; documentBytes += size; documents.push(doc) }
  let result
  if (scope.kind === 'scan') result = await scanPath({ cwd, target: scope.target, maxFiles: cfg.maxFiles, maxFileBytes: cfg.maxFileBytes, policy, signal, ...(engines.some(e => e !== 'builtin') ? { onDocument: collect } : {}) })
  else if (scope.kind === 'remote') {
    // Coleta remota: uma chamada SSH traz o código-fonte do contêiner como
    // manifesto JSON e o mesmo motor de regras faz a avaliação.
    const remote = cfg.remote
    if (!remote) throw new Error('A varredura remota não está configurada: defina remoteHost e remoteContainer na configuração do plugin.')
    const run = await runner.run(buildRemoteScanArgv(remote, {
      container: scope.container,
      path: scope.path,
      maxFiles: cfg.maxFiles,
      maxBytes: cfg.maxFileBytes,
      skip: DEFAULT_EXCLUDE_DIRS,
    }), { timeoutMs: cfg.engineTimeoutMs, signal })
    if (run.exitCode !== 0) {
      const tail = run.stderr.trim().split(/\r?\n/).slice(-6).join(' | ')
      throw new Error('A coleta remota falhou (código de saída ' + String(run.exitCode) + '): ' + (tail || 'sem saída de erro') + '. Confirme se o nome do contêiner, o caminho dentro do contêiner, a chave SSH e o prefixo do comando remoto estão corretos.')
    }
    const manifest = parseRemoteManifest(run.stdout)
    const prefix = scope.container + ':' + scope.path.replace(/\/+$/, '')
    const remoteFindings: Finding[] = []
    let filesScanned = 0
    let filesSkipped = manifest.skipped
    const wantsExternal = engines.some(engine => engine !== 'builtin')
    for (const file of manifest.files) {
      signal?.throwIfAborted()
      const rel = prefix + '/' + file.path
      if (isExcludedPath(rel, policy)) { filesSkipped += 1; continue }
      filesScanned += 1
      if (wantsExternal) collect({ file: rel, text: file.text })
      remoteFindings.push(...scanText(file.text, rel, rel, policy))
    }
    remoteFindings.sort((a, b) => severityRank(b.severity) - severityRank(a.severity) || a.file.localeCompare(b.file) || a.line - b.line)
    result = {
      root: prefix,
      filesScanned,
      filesSkipped,
      findings: remoteFindings,
      durationMs: 0,
      complete: !manifest.truncated,
      warnings: manifest.truncated ? ['O limite de quantidade de arquivos remotos foi atingido; a varredura não cobriu todos os arquivos'] : [],
    }
  }
  else {
    const diff = await runGitDiff(runner, cwd, scope.base, scope.target, 30000, scope.staged)
    const scanned = scanDiff(diff, cwd, policy)
    result = { root: scope.base, ...scanned, durationMs: 0, complete: true, warnings: [] as string[] }
    if (engines.some(e => e !== 'builtin')) {
      for (const file of parseDiff(diff, cwd)) {
        signal?.throwIfAborted(); if (isExcludedPath(file.file, policy) || !file.added.length) continue
        if (documents.length >= cfg.maxFiles) { truncated = true; break }
        const absolute = path.resolve(cwd, file.file), rel = path.relative(cwd, absolute)
        if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('O arquivo incremental está fora do workspace atual')
        let text: string
        if (scope.staged) {
          const shown = await runner.run(['git', ...GIT_SAFE_CONFIG_ARGS, 'show', ':./' + file.file], { cwd, timeoutMs: 30000, signal })
          if (shown.exitCode !== 0) throw new Error('Não foi possível ler o arquivo da área de stage; atualize e tente de novo')
          text = shown.stdout
        } else {
          const stat = await fs.lstat(absolute)
          if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('O arquivo incremental não é um arquivo comum dentro do workspace')
          if (stat.size > cfg.maxFileBytes) { truncated = true; continue }
          try { text = (await boundedFile(absolute, cfg.maxFileBytes, signal, stat, workspaceRoot)).toString('utf8') }
          catch (error) {
            if (['SCAN_FILE_CHANGED', 'SCAN_FILE_OUTSIDE_WORKSPACE'].includes(String((error as NodeJS.ErrnoException).code))) throw new Error('O arquivo incremental mudou durante a varredura ou saiu do workspace; atualize e tente de novo')
            throw error
          }
        }
        if (Buffer.byteLength(text) > cfg.maxFileBytes) { truncated = true; continue }
        const lines = text.split(/\r?\n/)
        if (file.added.some(line => lines[line.line - 1] !== line.text)) throw new Error('O arquivo mudou durante a varredura; execute a varredura de novo — o registro existente não foi coberto')
        collect({ file: file.file, text, selectedLines: new Set(file.added.map(line => line.line)) })
      }
      if (await runGitDiff(runner, cwd, scope.base, scope.target, 30000, scope.staged) !== diff) throw new Error('As mudanças do Git mudaram durante a varredura; tente de novo')
    }
    if (scope.includeUntracked && !scope.staged) {
      const untracked = await runner.run(['git', ...GIT_SAFE_CONFIG_ARGS, 'ls-files', '--others', '--exclude-standard', '-z', '--', scope.target ?? '.'], { cwd, signal, timeoutMs: 30000 })
      if (untracked.exitCode !== 0) throw new Error('Não foi possível ler a lista de arquivos não rastreados')
      if (untracked.stdout && !untracked.stdout.endsWith('\0')) throw new Error('A lista de arquivos não rastreados está incompleta; o registro existente não foi coberto')
      if (countGitPaths(untracked.stdout) > MAX_UNTRACKED_PATHS) throw new Error('A lista de arquivos não rastreados excedeu o limite de análise (10000 arquivos); a revisão está incompleta e o registro existente não foi coberto.')
      for (const name of gitPaths(untracked.stdout)) {
        signal?.throwIfAborted()
        if (result.filesScanned >= cfg.maxFiles) { result.complete = false; result.warnings.push('O limite de quantidade de arquivos foi atingido'); break }
        if (path.isAbsolute(name) || name.split(/[\\/]/).includes('..')) throw new Error('O arquivo não rastreado está fora do workspace atual')
        let added = 0
        const extra = await scanPath({ cwd, target: name, maxFiles: 1, maxFileBytes: cfg.maxFileBytes, policy, signal, onDocument(doc) { added = doc.text.split(/\r?\n/).length; if (engines.some(e => e !== 'builtin')) collect(doc) } })
        result.filesChanged++; result.filesScanned += extra.filesScanned; result.filesSkipped += extra.filesSkipped
        result.addedLines += added; result.findings.push(...extra.findings); result.complete &&= extra.complete; result.warnings.push(...extra.warnings)
      }
    }
  }
  const coverage: EngineCoverage[] = engines.includes('builtin') ? [{ engine: 'builtin', status: result.complete ? 'completed' : 'partial', findingsCount: result.findings.length, ...(result.complete ? {} : { reason: 'incomplete-coverage' }) }] : []
  let findings = engines.includes('builtin') ? result.findings : []
  const external = await Promise.all(engines.filter((e): e is 'betterleaks' | 'semgrep' => e !== 'builtin').map(e => scanExternal(e, documents, cfg, runner, signal)))
  for (const checked of external) {
    findings.push(...checked.findings.filter(f => !policyIgnores(policy, f.ruleId, f.file)))
    coverage.push(truncated && checked.coverage.status === 'completed' ? { ...checked.coverage, status: 'partial', reason: 'snapshot-size-limit' } : checked.coverage)
  }
  if (engines.length > 1) findings = mergeFindings(findings)
  const { diff: _privateDiff, base: _base, ...publicResult } = result as typeof result & { diff?: string; base?: string }
  return { ...publicResult, findings, engines, coverage, complete: result.complete && !truncated && coverage.every(c => c.status === 'completed' || c.status === 'not-run' && c.reason === 'no-eligible-files'), scope }
}
