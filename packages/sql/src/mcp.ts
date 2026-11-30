/**
 * Ponto de entrada MCP do plugin de banco de dados.
 *
 * O apply() do host original e' reutilizado sem alteracao: o runtime novo simula o host
 * (registro de ferramentas, execucao de subprocesso e gate de aprovacao) e expoe as
 * seis ferramentas do plugin como servidor MCP stdio.
 *
 * @module mcode-sql/mcp
 */
import { loadConfig } from '../../../runtime/src/config.js'
import { startPlugin } from '../../../runtime/src/start.js'
import { provideApprovalFallback } from './approval.js'
import { apply } from './index.js'

const { config, error } = loadConfig('sql')
if (error !== undefined) {
  console.error('[mcode-sql] configuracao invalida: ' + error)
}

startPlugin({
  name: 'mcode-sql',
  version: '0.9.6-ptbr.1',
  apply: (ctx, pluginConfig) => {
    // O host do runtime MCP nao publica o servico 'approval' do host original; sem ele o
    // gate de sql_exec negaria a operacao em vez de pedir a confirmacao do usuario.
    provideApprovalFallback(ctx)
    apply(ctx, pluginConfig)
  },
  config,
  // O gate do DSH pede confirmacao do host apenas nesta ferramenta.
  gatedTools: ['sql_exec'],
})
