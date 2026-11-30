/**
 * Ponto de entrada MCP do plugin de code-security.
 *
 * O apply() do host original e' reutilizado sem alteracao: o runtime novo simula o host
 * (registro de ferramentas, execucao de subprocesso e gate de aprovacao) e expoe as
 * dez ferramentas do plugin como servidor MCP stdio.
 *
 * @module mcode-code-security/mcp
 */
// Primeiro import: as dependencias CommonJS do plugin (proper-lockfile, @babel/*)
// sao inicializadas antes do corpo deste modulo e precisam do require global.
import './cjs-interop.js'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { configHome, loadConfig } from '../../../runtime/src/config.js'
import { startPlugin } from '../../../runtime/src/start.js'
import { apply } from './index.js'
import { readPackageVersion } from './tools.js'

const { config, error } = loadConfig('code-security')
if (error !== undefined) {
  console.error('[mcode-code-security] configuracao invalida: ' + error)
}

/**
 * Diretorio de estado padrao: fica na pasta do usuario, nunca dentro do pacote
 * instalado. O plugin e' iniciado com um diretorio de trabalho proprio (o
 * servidor MCP pode ser carregado a partir do pacote instalado), e o estado
 * relativo herdado (.code-security) cairia nesse diretorio. Cada workspace recebe
 * uma pasta propria, derivada do diretorio de trabalho do processo.
 */
function defaultStateDir(): string {
  const workspace = process.cwd()
  const slug = path.basename(workspace).replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 40) || 'workspace'
  const key = createHash('sha256').update(workspace).digest('hex').slice(0, 8)
  return path.join(configHome(), 'code-security-state', slug + '-' + key)
}

const hasStateDir = typeof config.stateDir === 'string' && config.stateDir.trim() !== ''
const pluginConfig = hasStateDir ? config : { ...config, stateDir: defaultStateDir() }

/**
 * Raiz autorizada da varredura.
 *
 * O cliente MCP do MiniMax Code expoe apenas a pasta do usuario como raiz, e
 * essa pasta guarda credenciais (.ssh, .aws). Por isso o plugin aceita uma
 * raiz explicita na configuracao: e' a escolha do usuario sobre o que pode
 * ser varrido. Sem ela, vale a raiz do cliente.
 */
const workspaceRoot = typeof (config as { workspaceRoot?: unknown }).workspaceRoot === 'string'
  && (config as { workspaceRoot: string }).workspaceRoot.trim() !== ''
  ? (config as { workspaceRoot: string }).workspaceRoot.trim()
  : undefined

startPlugin({
  name: 'mcode-code-security',
  version: readPackageVersion(),
  apply,
  config: pluginConfig,
  // inject: 'absent' remove ctx.inject do contexto entregue ao apply(). Sem essa
  // funcao o SecurityWorkbench do DSH nao e' criado e o plugin nao escreve o indice
  // de workspaces em ~/.dsh/plugins/dsh-code-security (estado do host original que nao
  // pertence ao MiniMax Code).
  inject: 'absent',
  workspace: workspaceRoot,
  // O gate do DSH pede confirmacao do usuario nestas tres ferramentas.
  gatedTools: ['secure_policy_set', 'secure_baseline', 'secure_export'],
})
