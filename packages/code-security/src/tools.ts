/**
 * Dez ferramentas de revisão de segurança orientadas a modelos:
 * secure_scan / secure_diff / secure_fix_verify / secure_report / secure_export /
 * secure_baseline / secure_deps / secure_policy_show / secure_policy_set / secure_health。
 *
 * @module mcode-code-security/tools
 */

import { writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { optionalString, requiredString, DEFAULT_EXCLUDE_DIRS, type ResolvedSecureConfig, type Severity } from './config.js'
import { scanDeps } from './deps.js'
import { buildExtraTools } from './extra.js'
import { runGitDiff, scanDiff } from './diff.js'
import { loadPolicy, normalizePolicy, POLICY_FILE, savePolicy, type SecurePolicy } from './policy.js'
import { ruleCategory } from './rules.js'
import type { ProcessRunner } from './runner.js'
import { scanPath, type Finding } from './scanner.js'
import { compareFingerprints, countFindings, findingFingerprint, loadState, saveBaseline, saveState, splitByBaseline } from './state.js'
import { runSourceCheck, sourceEngines } from './audit.js'
import { probeEngine, databaseHealth } from './engines.js'
import { buildRemoteScanArgv } from './remote.js'

export interface ContentBlock {
  type: 'text'
  text: string
}

export interface SecureToolDefinition {
  name: string
  description: string
  parameters: { type: 'object'; properties: Record<string, unknown>; required?: string[]; additionalProperties?: boolean }
  output: { schema: Record<string, unknown>; render(args: unknown, value: unknown): ContentBlock[] }
  execute(args: unknown, exec: unknown): Promise<unknown>
  timeoutMs?: number
}

const SEVERITY_ORDER: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1 }
/**
 * Versao do plugin. O package.json fica ao lado de lib/ no pacote instalado, mas o
 * bundle de distribuicao (arquivo unico) nao o encontra; nesse caso o valor literal
 * abaixo mantem o relatorio SARIF identificavel. package-version.test.mjs garante que
 * os dois valores nao se desincronizem.
 */
export const PACKAGE_VERSION_FALLBACK = '0.10.5'

export function readPackageVersion(): string {
  try {
    const parsed = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version?: unknown }
    if (typeof parsed.version === 'string' && parsed.version !== '') return parsed.version
  } catch {
    // Bundle de distribuicao: o package.json nao esta ao lado do arquivo unico.
  }
  return PACKAGE_VERSION_FALLBACK
}

const PACKAGE_VERSION: string = readPackageVersion()

function compileParameters(spec: Record<string, any>): { type: 'object'; properties: Record<string, unknown>; required?: string[] } {
  const properties: Record<string, unknown> = {}
  const required: string[] = []
  for (const [key, prop] of Object.entries(spec)) {
    if (prop?.required === true) required.push(key)
    const node: Record<string, unknown> = {}
    if (typeof prop?.type === 'string') node.type = prop.type
    if (typeof prop?.description === 'string') node.description = prop.description
    if (prop?.enum !== undefined) node.enum = prop.enum
    if (prop?.items !== undefined) node.items = prop.items
    properties[key] = node
  }
  return { type: 'object', properties, ...(required.length > 0 ? { required } : {}) }
}

/** Reject ambiguous scopes before reading files, running git, or replacing scan state. */
export function scanArguments(raw: unknown, allowed: readonly string[] = ['target', 'engines']): Record<string, unknown> {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('O parâmetro de varredura deve ser um objeto. Use { target: "arquivo ou diretório" } para limitar o escopo; passe {} para varrer todo o workspace.')
  }
  const args = raw as Record<string, unknown>
  const unknown = Object.keys(args).filter(key => !allowed.includes(key))
  if (unknown.length > 0) {
    throw new Error('Parâmetros de varredura não suportados: ' + unknown.join(', ') + '. Use target para indicar um arquivo ou diretório; apenas omita target ou use target: "." para varrer todo o workspace.')
  }
  if (Object.hasOwn(args, 'target') && (typeof args.target !== 'string' || args.target.trim() === '')) {
    throw new Error('O parâmetro de varredura target deve ser uma string não vazia de arquivo ou diretório. Para varrer todo o workspace, omita target ou use ".".')
  }
  if (Object.hasOwn(args, 'base') && (typeof args.base !== 'string' || args.base.trim() === '' || args.base.trim().startsWith('-') || args.base.includes('\0'))) {
    throw new Error('O parâmetro de varredura base deve ser um Git ref não vazio, não uma opção de comando do Git.')
  }
  if (Object.hasOwn(args, 'staged') && typeof args.staged !== 'boolean') {
    throw new Error('O parâmetro de varredura staged deve ser booleano true ou false.')
  }
  if (Object.hasOwn(args, 'includeUntracked') && typeof args.includeUntracked !== 'boolean') throw new Error('includeUntracked deve ser booleano')
  return args
}

/**
 * Resolve o escopo da varredura remota: { container, path }; por padrão usa
 * remoteContainer / remotePath da configuração do plugin.
 *
 * O nome do contêiner e o caminho são levados para a linha de comando remota,
 * por isso o formato é validado antes: o nome do contêiner usa um conjunto de
 * caracteres restrito e o caminho deve ser absoluto dentro do contêiner, sem
 * .. nem NUL.
 */
export function remoteScope(raw: unknown, cfg: ResolvedSecureConfig): { container: string; path: string } | undefined {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('O parâmetro de varredura remote deve ser um objeto: { container, path }.')
  const record = raw as Record<string, unknown>
  const unknown = Object.keys(record).filter(key => !['container', 'path'].includes(key))
  if (unknown.length > 0) throw new Error('Parâmetros não suportados em remote: ' + unknown.join(', ') + '. Apenas container e path são aceitos.')
  const remote = cfg.remote
  if (!remote) throw new Error('A varredura remota não está configurada: defina remoteHost e remoteContainer na configuração do plugin.')
  const container = optionalString(record, 'container') ?? remote.container
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(container)) throw new Error('Nome de contêiner remoto inválido (deve começar com letra ou dígito e pode conter _ . - depois): ' + container)
  const remotePath = optionalString(record, 'path') ?? remote.path
  if (!remotePath.startsWith('/') || remotePath.includes('\0') || remotePath.split('/').includes('..')) {
    throw new Error('O caminho remoto deve ser absoluto dentro do contêiner e não pode conter .. nem NUL.')
  }
  return { container, path: remotePath }
}

const findingSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' }, ruleId: { type: 'string' }, title: { type: 'string' }, cwe: { type: 'string' },
    severity: { type: 'string' }, confidence: { type: 'string' }, file: { type: 'string' }, line: { type: 'integer' },
    snippet: { type: 'string' }, message: { type: 'string' },
  },
  additionalProperties: true,
}

const countsSchema = {
  type: 'object',
  properties: { critical: { type: 'integer' }, high: { type: 'integer' }, medium: { type: 'integer' }, low: { type: 'integer' } },
  additionalProperties: true,
}

const scanSchema = {
  type: 'object',
  properties: {
    root: { type: 'string' }, filesScanned: { type: 'integer' }, filesSkipped: { type: 'integer' },
    filesChanged: { type: 'integer' }, addedLines: { type: 'integer' },
    findings: { type: 'array', items: findingSchema }, counts: countsSchema, passed: { type: 'boolean' },
    failOn: { type: 'string' }, durationMs: { type: 'integer' },
    newFindings: { type: 'array', items: findingSchema }, newCounts: countsSchema,
    acceptedFindings: { type: 'array', items: findingSchema },
    baseline: { oneOf: [{ type: 'object', additionalProperties: true }, { type: 'null' }] },
  },
  additionalProperties: true,
}

function verdictOf(findings: Finding[], failOn: Severity): boolean {
  const threshold = SEVERITY_ORDER[failOn]
  return !findings.some((finding) => SEVERITY_ORDER[finding.severity] >= threshold)
}

function baselineSummary(value: unknown): { fresh: Finding[]; accepted: Finding[] } {
  const rec = (value ?? {}) as Record<string, unknown>
  return {
    fresh: Array.isArray(rec.newFindings) ? rec.newFindings as Finding[] : [],
    accepted: Array.isArray(rec.acceptedFindings) ? rec.acceptedFindings as Finding[] : [],
  }
}

function renderFindings(_args: unknown, value: unknown): ContentBlock[] {
  const rec = (value ?? {}) as Record<string, unknown>
  const findings = Array.isArray(rec.findings) ? rec.findings as Finding[] : []
  const counts = rec.counts as Record<string, unknown> | undefined
  const split = baselineSummary(value)
  const lines = [
    'Revisão de segurança: ' + (rec.passed === true ? 'aprovada' : 'reprovada'),
    'Arquivos: ' + String(rec.filesScanned ?? 0) + '; problemas encontrados: ' + findings.length + ' (critical ' + String(counts?.critical ?? 0) + ' / high ' + String(counts?.high ?? 0) + ' / medium ' + String(counts?.medium ?? 0) + ' / low ' + String(counts?.low ?? 0) + '); novos fora da linha de base: ' + split.fresh.length + '.',
  ]
  if (typeof rec.filesSkipped === 'number' && rec.filesSkipped > 0) lines.push('Ignorados ' + rec.filesSkipped + ' itens; itens ignorados não contam como arquivos varridos.')
  for (const finding of findings) {
    lines.push('- ' + finding.file + ':' + finding.line + ' [' + finding.severity + '] ' + finding.ruleId + ' ' + finding.title)
  }
  return [{ type: 'text', text: lines.join('\n') }]
}

export function buildSecureTools(cfg: ResolvedSecureConfig, cwd: string, runner: ProcessRunner): SecureToolDefinition[] {
  return buildWorkspaceTools(cfg, cwd, runner).map(tool => ({ ...tool, async execute(args: unknown, exec: unknown) {
    const context = exec as { signal?: AbortSignal; agent?: { session?: { header?: { cwd?: string } } } } | undefined
    const signal = context?.signal
    signal?.throwIfAborted()
    const workspace = context?.agent?.session?.header?.cwd || cwd
    const resolved = { ...cfg, stateDir: cfg.stateDirRelative ? path.resolve(workspace, cfg.stateDirRelative) : cfg.stateDir }
    const scopedRunner: ProcessRunner = { run: (argv, options) => runner.run(argv, { ...options, cwd: options?.cwd ?? workspace, signal: options?.signal && signal ? AbortSignal.any([options.signal, signal]) : options?.signal ?? signal }) }
    const selected = buildWorkspaceTools(resolved, workspace, scopedRunner, signal).find(row => row.name === tool.name)!
    return selected.execute(args, exec)
  } }))
}

function buildWorkspaceTools(cfg: ResolvedSecureConfig, cwd: string, runner: ProcessRunner, signal?: AbortSignal): SecureToolDefinition[] {
  const stateDir = cfg.stateDir

  const secureScan: SecureToolDefinition = {
    name: 'secure_scan',
    description: 'Varrer o workspace (ou um arquivo/diretório específico) usando regras determinísticas para detectar injeção, criptografia fraca, chaves codificadas no código-fonte, configurações perigosas e problemas afins. Use a string target para limitar o escopo; parâmetros como paths/files não são aceitos; {} significa todo o workspace. Passe remote: { container, path } para varrer o código de um contêiner em um host remoto (mutuamente exclusivo com target). O resultado é gravado no estado .code-security para comparação pelo secure_fix_verify.',
    parameters: { ...compileParameters({
      target: { type: 'string', description: 'Arquivo ou diretório a varrer (opcional; por padrão, todo o workspace).' },
      engines: { type: 'array', items: { type: 'string', enum: ['builtin','betterleaks','semgrep'] }, description: 'Motores opcionais; por padrão usa a configuração (inicialmente apenas builtin).' },
      remote: { type: 'object', description: 'Código em contêineres de um host remoto (mutuamente exclusivo com target): { container, path }; por padrão usa remoteContainer / remotePath da configuração.' },
    }), additionalProperties: false },
    output: { schema: scanSchema, render: renderFindings },
    async execute(rawArgs: unknown) {
      const args = scanArguments(rawArgs, ['target', 'engines', 'remote'])
      const target = optionalString(args, 'target')
      const remote = remoteScope(args.remote, cfg)
      if (target !== undefined && remote !== undefined) throw new Error('Informe apenas um entre target e remote: target varre o workspace local, remote varre um contêiner remoto.')
      const policy = await loadPolicy(cwd)
      const failOn = policy.failOn ?? cfg.failOn
      const engines = sourceEngines(args.engines, cfg.engines)
      const scope = remote
        ? { kind: 'remote' as const, container: remote.container, path: remote.path }
        : { kind: 'scan' as const, ...(target ? { target } : {}) }
      const result = await runSourceCheck(scope, cfg, cwd, runner, engines, policy, signal)
      const state = await loadState(stateDir)
      const counts = countFindings(result.findings)
      const split = splitByBaseline(result.findings, state.baseline)
      const label = remote ? remote.container + ':' + remote.path : target ?? '.'
      const entry = {
        mode: remote ? 'remote:' + label : target === undefined ? 'scan' : 'scan:' + target,
        target: label,
        time: new Date().toISOString(),
        filesScanned: result.filesScanned,
        findings: result.findings,
        fingerprints: result.findings.map(findingFingerprint),
        counts,
        complete: result.complete, coverage: result.coverage, engines, scope: result.scope,
      }
      const stateFile = await saveState(stateDir, entry, signal)
      return { ...result, counts, newFindings: split.fresh, newCounts: countFindings(split.fresh), acceptedFindings: split.accepted, baseline: state.baseline, passed: result.complete && verdictOf(split.fresh, failOn), failOn, stateFile }
    },
    timeoutMs: 120000,
  }

  const secureDiff: SecureToolDefinition = {
    name: 'secure_diff',
    description: 'Revisar o git diff com um pouco de contexto, reportando apenas problemas que envolvem linhas adicionadas (por padrão HEAD, ou seja, mudanças não commitadas). base aceita um Git ref; staged=true revisa as alterações já preparadas na área de stage; target pode restringir os arquivos. O escopo e os caminhos são relativos ao workspace da sessão atual e respeitam a política de exclusão do projeto. O resultado também é gravado no estado.',
    parameters: { ...compileParameters({
      base: { type: 'string', description: 'Linha de base do git (por padrão HEAD).' },
      target: { type: 'string', description: 'Caminho de arquivo a restringir (opcional).' },
      staged: { type: 'boolean', description: 'Revisar alterações já preparadas na área de stage (git diff --cached; por padrão false).' },
      includeUntracked: { type: 'boolean', description: 'Verificar também arquivos novos não rastreados (por padrão false; o modo staged não os inclui).' },
      engines: { type: 'array', items: { type: 'string', enum: ['builtin','betterleaks','semgrep'] }, description: 'Motores de análise opcionais; também reportam apenas problemas que envolvem linhas adicionadas.' },
    }), additionalProperties: false },
    output: { schema: scanSchema, render: renderFindings },
    async execute(rawArgs: unknown) {
      const args = scanArguments(rawArgs, ['base', 'target', 'staged', 'engines', 'includeUntracked'])
      const base = optionalString(args, 'base') ?? 'HEAD'
      const target = optionalString(args, 'target')
      const policy = await loadPolicy(cwd)
      const failOn = policy.failOn ?? cfg.failOn
      const engines = sourceEngines(args.engines, cfg.engines)
      const result = await runSourceCheck({ kind: 'diff', base, staged: args.staged === true, ...(args.includeUntracked === true ? { includeUntracked: true } : {}), ...(target ? { target } : {}) }, cfg, cwd, runner, engines, policy, signal)
      const state = await loadState(stateDir)
      const counts = countFindings(result.findings)
      const split = splitByBaseline(result.findings, state.baseline)
      const entry = {
        mode: 'diff:' + base,
        target: target ?? '.',
        time: new Date().toISOString(),
        filesScanned: result.filesScanned,
        findings: result.findings,
        fingerprints: result.findings.map(findingFingerprint),
        counts,
        complete: result.complete, coverage: result.coverage, engines, scope: result.scope,
      }
      await saveState(stateDir, entry, signal)
      return { ...result, counts, newFindings: split.fresh, newCounts: countFindings(split.fresh), acceptedFindings: split.accepted, baseline: state.baseline, passed: result.complete && verdictOf(split.fresh, failOn), failOn }
    },
    timeoutMs: 60000,
  }

  const secureFixVerify: SecureToolDefinition = {
    name: 'secure_fix_verify',
    description: 'Reverificar no mesmo escopo e com os mesmos motores da última execução, informando o que foi fechado, o que permanece e o que é novo. Somente uma reverificação completa atualiza o estado e confirma o fechamento; a regra não voltar a ocorrer não equivale aos testes relevantes passarem.',
    parameters: { ...compileParameters({
      target: { type: 'string', description: 'Arquivo ou diretório a reverificar (opcional; por padrão varre todo o workspace).' },
      engines: { type: 'array', items: { type: 'string', enum: ['builtin','betterleaks','semgrep'] }, description: 'Reutiliza os motores da última varredura; devem ser os mesmos, para não alegar uma correção sem executar a verificação.' },
    }), additionalProperties: false },
    output: {
      schema: {
        type: 'object',
        properties: {
          baselineMissing: { type: 'boolean' }, baselineTime: { type: 'string' },
          closedCount: { type: 'integer' }, remainingCount: { type: 'integer' }, freshCount: { type: 'integer' },
          closed: { type: 'array', items: findingSchema }, remaining: { type: 'array', items: findingSchema }, fresh: { type: 'array', items: findingSchema },
          passed: { type: 'boolean' },
        },
        additionalProperties: true,
      },
      render: (_args, value) => {
        const rec = (value ?? {}) as Record<string, unknown>
        return [{ type: 'text', text: 'Verificação de correções: fechadas ' + String(rec.closedCount ?? 0) + ', ainda presentes ' + String(rec.remainingCount ?? 0) + ', novas ' + String(rec.freshCount ?? 0) + '.' }]
      },
    },
    async execute(rawArgs: unknown) {
      const args = scanArguments(rawArgs)
      const target = optionalString(args, 'target')
      const policy = await loadPolicy(cwd)
      const state = await loadState(stateDir)
      const engines = sourceEngines(args.engines, state.last?.engines ?? cfg.engines)
      if (state.last && !state.last.scope && state.last.mode.startsWith('diff:')) throw new Error('O registro incremental antigo não tem o escopo completo; execute secure_diff novamente para atualizar este registro legado antes de reverificar')
      const scope = state.last?.scope ?? { kind: 'scan' as const, ...(state.last?.target && state.last.target !== '.' ? { target: state.last.target } : {}) }
      if (scope.kind === 'remote' && target !== undefined) throw new Error('A reverificação remota não aceita o parâmetro local target; omita target para reverificar o mesmo escopo remoto.')
      const scopeTarget = scope.kind === 'remote' ? undefined : scope.target
      if (target !== undefined && path.resolve(cwd, target) !== path.resolve(cwd, scopeTarget ?? '.')) throw new Error('O escopo da reverificação deve ser o mesmo da última varredura; execute secure_scan no novo escopo primeiro')
      if (state.last?.engines && [...engines].sort().join() !== [...state.last.engines].sort().join()) throw new Error('Os motores da reverificação devem ser os mesmos da última varredura')
      const result = await runSourceCheck(scope, cfg, cwd, runner, engines, policy, signal)
      if (state.last === null) {
        return { baselineMissing: true, baselineTime: '', closedCount: 0, remainingCount: 0, freshCount: result.findings.length, closed: [], remaining: [], fresh: result.findings, passed: false }
      }
      const current = result.findings.map(findingFingerprint)
      const cmp = compareFingerprints(state.last.findings.map(findingFingerprint), current)
      const byFingerprint = new Map(result.findings.map((finding) => [findingFingerprint(finding), finding]))
      const closed = result.complete ? cmp.closed.map((fp) => state.last!.findings.find((finding) => findingFingerprint(finding) === fp)).filter((x): x is Finding => x !== undefined) : []
      const remaining = cmp.remaining.map((fp) => byFingerprint.get(fp)).filter((x): x is Finding => x !== undefined)
      const fresh = cmp.fresh.map((fp) => byFingerprint.get(fp)).filter((x): x is Finding => x !== undefined)
      if (result.complete) await saveState(stateDir, {
        ...state.last, time: new Date().toISOString(), mode: 'verify:' + scope.kind,
        filesScanned: result.filesScanned, findings: result.findings,
        fingerprints: current, counts: countFindings(result.findings),
        complete: true, coverage: result.coverage, engines, scope,
      }, signal)
      return {
        baselineMissing: false,
        baselineTime: state.last.time,
        closedCount: closed.length,
        remainingCount: remaining.length,
        freshCount: fresh.length,
        complete: result.complete, coverage: result.coverage,
        unverified: result.complete ? [] : state.last.findings,
        closed, remaining, fresh,
        passed: result.complete && fresh.length === 0 && remaining.length === 0,
      }
    },
    timeoutMs: 120000,
  }

  const secureReport: SecureToolDefinition = {
    name: 'secure_report',
    description: 'Resumir o estado e a política da última varredura: agrega por severidade/regra/arquivo e retorna a conclusão do gate e a tendência histórica.',
    parameters: compileParameters({}),
    output: {
      schema: {
        type: 'object',
        properties: {
          hasScan: { type: 'boolean' }, stateFile: { type: 'string' }, policy: { type: 'object', additionalProperties: true },
          counts: countsSchema, byRule: { type: 'array', items: { type: 'object', additionalProperties: true } },
          byFile: { type: 'array', items: { type: 'object', additionalProperties: true } },
          passed: { type: 'boolean' }, historyCount: { type: 'integer' },
        },
        additionalProperties: true,
      },
      render: (_args, value) => {
        const rec = (value ?? {}) as Record<string, unknown>
        return [{ type: 'text', text: 'Relatório de segurança: ' + (rec.hasScan === true ? 'a última varredura contém ' + String((rec.counts as Record<string, unknown> | null)?.critical ?? 0) + ' critical.' : 'ainda não há registro de varredura; execute secure_scan primeiro.') }]
      },
    },
    async execute() {
      const state = await loadState(stateDir)
      const policy = await loadPolicy(cwd)
      if (state.last === null) {
        return { hasScan: false, stateFile: '', policy, counts: { critical: 0, high: 0, medium: 0, low: 0 }, byRule: [], byFile: [], passed: false, historyCount: state.history.length }
      }
      const last = state.last
      const byRule = new Map<string, number>()
      const byFile = new Map<string, number>()
      for (const finding of last.findings) {
        byRule.set(finding.ruleId, (byRule.get(finding.ruleId) ?? 0) + 1)
        byFile.set(finding.file, (byFile.get(finding.file) ?? 0) + 1)
      }
      const failOn = policy.failOn ?? cfg.failOn
      const split = splitByBaseline(last.findings, state.baseline)
      return {
        hasScan: true,
        time: last.time, target: last.target, mode: last.mode, scope: last.scope, engines: last.engines ?? ['builtin'],
        stateFile: stateDir,
        policy,
        counts: last.counts,
        baseline: state.baseline,
        newCounts: countFindings(split.fresh),
        acceptedCounts: countFindings(split.accepted),
        byRule: [...byRule.entries()].sort((a, b) => b[1] - a[1]).map(([rule, count]) => ({ rule, count, category: ruleCategory(rule) })),
        byFile: [...byFile.entries()].sort((a, b) => b[1] - a[1]).slice(0, 50).map(([file, count]) => ({ file, count })),
        passed: last.complete !== false && verdictOf(split.fresh, failOn),
        complete: last.complete !== false, coverage: last.coverage ?? [], findings: last.findings,
        newFindings: split.fresh, acceptedFindings: split.accepted,
        historyCount: state.history.length,
      }
    },
    timeoutMs: 10000,
  }

  const policyShow: SecureToolDefinition = {
    name: 'secure_policy_show',
    description: 'Ver a política .code-security.json do projeto atual: diretórios excluídos, regras ignoradas e limiar do gate.',
    parameters: compileParameters({}),
    output: {
      schema: { type: 'object', properties: { file: { type: 'string' }, policy: { type: 'object', additionalProperties: true } }, additionalProperties: true },
      render: (_args, value) => {
        const rec = (value ?? {}) as Record<string, unknown>
        return [{ type: 'text', text: 'Arquivo de política: ' + String(rec.file ?? '') }]
      },
    },
    async execute() {
      const policy = await loadPolicy(cwd)
      return { file: path.join(cwd, POLICY_FILE), policy }
    },
    timeoutMs: 10000,
  }

  const policySet: SecureToolDefinition = {
    name: 'secure_policy_set',
    description: 'Gravar uma nova política .code-security.json (texto JSON). Substitui por completo a política atual; a escrita exige aprovação por padrão.',
    parameters: compileParameters({
      policy: { type: 'string', required: true, description: 'Texto JSON completo da política (obrigatório).' },
    }),
    output: {
      schema: { type: 'object', properties: { file: { type: 'string' }, policy: { type: 'object', additionalProperties: true } }, additionalProperties: true },
      render: (_args, value) => {
        const rec = (value ?? {}) as Record<string, unknown>
        return [{ type: 'text', text: 'Política gravada: ' + String(rec.file ?? '') }]
      },
    },
    async execute(rawArgs: unknown) {
      const args = (rawArgs ?? {}) as Record<string, unknown>
      const text = requiredString(args, 'policy', 'JSON da política')
      let parsed: unknown
      try {
        parsed = JSON.parse(text)
      } catch {
        throw new Error('O parâmetro policy não é um JSON válido.')
      }
      const policy = normalizePolicy((parsed ?? {}) as Record<string, unknown>)
      const file = await savePolicy(cwd, policy, signal)
      return { file, policy }
    },
    timeoutMs: 10000,
  }

  const secureExport: SecureToolDefinition = {
    name: 'secure_export',
    description: 'Exportar o resultado da última varredura como SARIF 2.1.0 ou Markdown. path é opcional: quando informado, o arquivo é gravado (a escrita exige aprovação).',
    parameters: compileParameters({
      format: { type: 'string', enum: ['sarif', 'markdown'], description: 'Formato de exportação (por padrão sarif).' },
      path: { type: 'string', description: 'Caminho do arquivo de saída (opcional; por padrão apenas o texto é retornado).' },
    }),
    output: {
      schema: {
        type: 'object',
        properties: { format: { type: 'string' }, path: { type: 'string' }, text: { type: 'string' }, findingCount: { type: 'integer' } },
        additionalProperties: true,
      },
      render: (_args, value) => {
        const rec = (value ?? {}) as Record<string, unknown>
        return [{ type: 'text', text: 'Foram exportadas ' + String(rec.findingCount ?? 0) + ' constatações (' + String(rec.format ?? '') + ').' }]
      },
    },
    async execute(rawArgs: unknown) {
      const args = (rawArgs ?? {}) as Record<string, unknown>
      const format = args.format === 'markdown' ? 'markdown' : 'sarif'
      const target = optionalString(args, 'path')
      const state = await loadState(stateDir)
      if (state.last === null) throw new Error('Ainda não há resultado de varredura; execute secure_scan ou secure_diff primeiro.')
      const text = format === 'sarif' ? buildSarif(state.last.findings, cwd) : buildMarkdown(state.last.findings, state.last.target)
      signal?.throwIfAborted()
      const destination = target === undefined ? undefined : path.resolve(cwd, target)
      if (destination !== undefined) await writeFile(destination, text, { encoding: 'utf8', mode: 0o600, signal })
      return { format, path: destination ?? '', text, findingCount: state.last.findings.length }
    },
    timeoutMs: 30000,
  }

  const secureHealth: SecureToolDefinition = {
    name: 'secure_health',
    description: 'Autoverificação da segurança de código: resume a configuração de varredura (limites de arquivos/tamanho, gate de severidade, diretório de estado) e confirma que o diretório de trabalho está disponível. Ao encontrar problemas, execute esta ferramenta primeiro para localizá-los.',
    parameters: compileParameters({}),
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args: unknown, value: unknown): ContentBlock[] => {
        const rec = (value ?? {}) as Record<string, unknown>
        const rawChecks = Array.isArray(rec.checks) ? rec.checks : []
        const lines = ['Autoverificação da segurança de código' + (rec.ok === true ? ': normal.' : ': problemas encontrados.')]
        for (const item of rawChecks) {
          const c = (item ?? {}) as Record<string, unknown>
          lines.push('- ' + String(c.name) + ': ' + (c.ok === true ? '✅ ' + String(c.detail ?? '') : '❌ ' + String(c.detail ?? '')))
        }
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute(rawArgs: unknown): Promise<unknown> {
      const checks: Array<Record<string, unknown>> = []
      checks.push({ name: 'Limite de varredura', ok: true, detail: 'maxFiles=' + cfg.maxFiles + ', maxFileBytes=' + cfg.maxFileBytes })
      checks.push({ name: 'Gate de severidade', ok: true, detail: 'failOn=' + cfg.failOn })
      checks.push({ name: 'Diretório de estado', ok: true, detail: cfg.stateDir })
      checks.push({ name: 'Diretório de trabalho', ok: cwd !== '', detail: cwd })
      if (cfg.remote) {
        try {
          const probe = await runner.run(buildRemoteScanArgv(cfg.remote, {
            container: cfg.remote.container,
            path: cfg.remote.path,
            maxFiles: 1,
            maxBytes: 65536,
            skip: DEFAULT_EXCLUDE_DIRS,
          }), { timeoutMs: cfg.engineTimeoutMs })
          const reachable = probe.exitCode === 0
          checks.push({
            name: 'Conexão remota',
            ok: reachable,
            detail: reachable
              ? 'SSH acessível: é possível ler ' + cfg.remote.path + ' no contêiner ' + cfg.remote.container
              : probe.stderr.trim().split(/\r?\n/).slice(-3).join(' | ') || 'código de saída ' + String(probe.exitCode),
          })
        } catch (error) {
          checks.push({ name: 'Conexão remota', ok: false, detail: error instanceof Error ? error.message : String(error) })
        }
      } else {
        checks.push({ name: 'Conexão remota', ok: true, detail: 'não configurado (apenas o workspace local é varrido)' })
      }
      const engines = await Promise.all((['osv','betterleaks','semgrep'] as const).map(engine => probeEngine(engine, cfg, runner)))
      return { ok: true, plugin: 'dsh-code-security', checks, engines, configuredEngines: cfg.engines, database: await databaseHealth(cfg) }
    },
  }

  return [secureScan, secureDiff, secureFixVerify, secureReport, secureExport, ...buildExtraTools(cfg, cwd, signal, runner), policyShow, policySet, secureHealth]
}

function buildMarkdown(findings: Finding[], target: string): string {
  const lines = ['# Relatório de revisão de segurança', '', 'Alvo: ' + target, '', '| Severidade | Regra | CWE | Arquivo:linha | Descrição |', '| :-- | :-- | :-- | :-- | :-- |']
  for (const finding of findings) {
    lines.push('| ' + finding.severity + ' | ' + finding.ruleId + ' | ' + finding.cwe + ' | ' + finding.file + ':' + finding.line + ' | ' + finding.message + ' |')
  }
  return lines.join('\n') + '\n'
}

function buildSarif(findings: Finding[], cwd: string): string {
  const rules = new Map<string, { id: string; name: string; shortDescription: { text: string } }>()
  const results = findings.map((finding, index) => {
    rules.set(finding.ruleId, { id: finding.ruleId, name: finding.title, shortDescription: { text: finding.title } })
    return {
      ruleId: finding.ruleId,
      level: finding.severity === 'critical' || finding.severity === 'high' ? 'error' : finding.severity === 'medium' ? 'warning' : 'note',
      message: { text: finding.message },
      locations: [{ physicalLocation: { artifactLocation: { uri: finding.file.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/'), uriBaseId: 'ROOTPATH' }, region: { startLine: finding.line } } }],
      partialFingerprints: { primaryLocationLineHash: finding.id + ':' + String(index) },
    }
  })
  return JSON.stringify({
    version: '2.1.0',
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    runs: [{
      tool: { driver: { name: 'dsh-code-security', version: PACKAGE_VERSION, informationUri: 'https://github.com/STARDUSTLC666/dsh-code-security', rules: [...rules.values()] } },
      originalUriBaseIds: { ROOTPATH: { uri: pathToFileURL(path.resolve(cwd) + path.sep).href } },
      results,
    }],
  }, null, 2)
}
