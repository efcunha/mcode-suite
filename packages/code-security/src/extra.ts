/**
 * Ferramentas extras: secure_baseline (aceitação de linha de base) e
 * secure_deps (SBOM-lite).
 *
 * @module mcode-code-security/extra
 */

import path from 'node:path'
import { workspaceTarget } from './workspace.js'
import { optionalString, requiredString, type ResolvedSecureConfig } from './config.js'
import { scanDeps } from './deps.js'
import { findingFingerprint, loadState, saveBaseline } from './state.js'
import type { SecureToolDefinition } from './tools.js'
import { scanArguments } from './tools.js'
import type { ProcessRunner } from './runner.js'
import { auditDependencies, type ScanDocument } from './engines.js'
import { loadPolicy } from './policy.js'
import fs from 'node:fs/promises'

function compileParameters(spec: Record<string, any>): { type: 'object'; properties: Record<string, unknown>; required?: string[] } {
  const properties: Record<string, unknown> = {}
  const required: string[] = []
  for (const [key, prop] of Object.entries(spec)) {
    if (prop?.required === true) required.push(key)
    const node: Record<string, unknown> = {}
    if (typeof prop?.type === 'string') node.type = prop.type
    if (typeof prop?.description === 'string') node.description = prop.description
    if (prop?.enum !== undefined) node.enum = prop.enum
    properties[key] = node
  }
  return { type: 'object', properties, ...(required.length > 0 ? { required } : {}) }
}

export function buildExtraTools(cfg: ResolvedSecureConfig, cwd: string, signal?: AbortSignal, runner?: ProcessRunner): SecureToolDefinition[] {
  const stateDir = cfg.stateDir

  const secureBaseline: SecureToolDefinition = {
    name: 'secure_baseline',
    description: 'Marcar todas as constatações da última varredura como linha de base aceita. Depois disso, secure_scan / secure_diff / secure_report avaliam o gate apenas com as constatações novas fora da linha de base. A escrita exige aprovação.',
    parameters: compileParameters({
      reason: { type: 'string', required: true, description: 'Motivo para aceitar estes problemas conhecidos (é gravado no estado, por exemplo: legado histórico, com correção prevista na v1.2).' },
    }),
    output: {
      schema: { type: 'object', properties: { file: { type: 'string' }, acceptedCount: { type: 'integer' }, baseline: { type: 'object', additionalProperties: true } }, additionalProperties: true },
      render: (_args, value) => {
        const rec = (value ?? {}) as Record<string, unknown>
        return [{ type: 'text', text: 'Linha de base aceita: ' + String(rec.acceptedCount ?? 0) + ' problemas conhecidos (' + String(rec.file ?? '') + ').' }]
      },
    },
    async execute(rawArgs: unknown) {
      const args = (rawArgs ?? {}) as Record<string, unknown>
      const reason = requiredString(args, 'reason', 'Motivo da aceitação')
      const state = await loadState(stateDir)
      if (state.last === null) throw new Error('Ainda não há resultado de varredura; execute secure_scan ou secure_diff primeiro.')
      const baseline = {
        time: new Date().toISOString(),
        target: state.last.target,
        reason,
        findings: state.last.findings,
        fingerprints: state.last.findings.map(findingFingerprint),
        counts: state.last.counts,
      }
      const file = await saveBaseline(stateDir, baseline, signal)
      return { file, acceptedCount: baseline.findings.length, baseline }
    },
    timeoutMs: 10000,
  }

  const secureDeps: SecureToolDefinition = {
    name: 'secure_deps',
    description: 'Analisar manifestos de dependências e arquivos de lock. Por padrão, apenas o inventário offline; audit=offline usa o banco de dados local do OSV e audit=online permite explicitamente consultar o OSV com nome/versão do pacote. Não executa gerenciadores de pacotes nem scripts de instalação. Um inventário não equivale a uma auditoria de vulnerabilidades conhecidas.',
    parameters: compileParameters({
      target: { type: 'string', description: 'Diretório raiz da varredura (opcional; por padrão, o workspace atual).' },
      audit: { type: 'string', enum: ['none','offline','online'], description: 'Por padrão none. offline exige um banco de vulnerabilidades local; online consulta o OSV com informações de dependência, sem enviar o código-fonte.' },
    }),
    output: {
      schema: {
        type: 'object',
        properties: {
          root: { type: 'string' }, filesScanned: { type: 'integer' }, riskyCount: { type: 'integer' },
          dependencies: { type: 'array', items: { type: 'object', additionalProperties: true } },
          warnings: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: true,
      },
      render: (_args, value) => {
        const rec = (value ?? {}) as Record<string, unknown>
        const deps = Array.isArray(rec.dependencies) ? rec.dependencies : []
        const lines = ['Inventário de dependências: ' + deps.length + ' dependências, ' + String(rec.riskyCount ?? 0) + ' itens de risco.']
        for (const dep of deps) {
          const row = (dep ?? {}) as Record<string, unknown>
          if (row.risk !== 'exact' && row.risk !== 'range') lines.push('- ' + String(row.name ?? '') + ' [' + String(row.risk ?? '') + '] ' + String(row.file ?? ''))
        }
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute(rawArgs: unknown) {
      const args = scanArguments(rawArgs, ['target', 'audit'])
      const mode = args.audit ?? 'none'
      if (!['none','offline','online'].includes(String(mode))) throw new Error('audit aceita apenas none, offline e online')
      const target = optionalString(args, 'target')
      const workspaceRoot = await fs.realpath(cwd)
      const root = await workspaceTarget(cwd, target ?? '.')
      const documents: ScanDocument[] = []; let bytes = 0, truncated = false
      const rootDir = (await fs.lstat(root)).isDirectory() ? root : path.dirname(root)
      const inventory = await scanDeps(root, { maxFiles: cfg.maxFiles, maxFileBytes: cfg.maxFileBytes, signal, policy: await loadPolicy(cwd), workspaceRoot,
        ...(mode === 'none' ? {} : { onDocument(doc: ScanDocument) { if (bytes + Buffer.byteLength(doc.text) > 64 * 1024 * 1024) { truncated = true; return }; bytes += Buffer.byteLength(doc.text); documents.push({ file: path.relative(cwd, path.join(rootDir, doc.file)).split(path.sep).join('/'), text: doc.text }) } }) })
      if (mode === 'none') return { ...inventory, audited: false, audit: null }
      if (!runner) throw new Error('A auditoria OSV exige o serviço subprocess do host')
      const audit = await auditDependencies(documents, mode as 'offline' | 'online', cfg, runner, signal)
      if (truncated && audit.coverage.status === 'completed') audit.coverage = { ...audit.coverage, status: 'partial', reason: 'snapshot-size-limit' }
      return { ...inventory, audited: audit.coverage.status === 'completed', audit, passed: inventory.complete && audit.coverage.status === 'completed' && audit.vulnerabilities.length === 0 }
    },
    timeoutMs: 30000,
  }

  return [secureBaseline, secureDeps]
}
