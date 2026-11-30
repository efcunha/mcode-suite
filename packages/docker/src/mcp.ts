/**
 * Ponto de entrada MCP do plugin de Docker.
 *
 * O apply() do host original e' reutilizado sem alteracao: o runtime novo simula o host
 * (registro de ferramentas, execucao de subprocesso e gate de aprovacao) e expoe as
 * sete ferramentas do plugin como servidor MCP stdio.
 *
 * @module mcode-docker/mcp
 */
import { loadConfig } from '../../../runtime/src/config.js'
import { startPlugin } from '../../../runtime/src/start.js'
import { apply } from './index.js'

const { config, error } = loadConfig('docker')
if (error !== undefined) {
  console.error('[mcode-docker] configuracao invalida: ' + error)
}

startPlugin({
  name: 'mcode-docker',
  version: '0.1.0',
  apply,
  config,
  // O gate do DSH pede confirmacao do host nestas duas ferramentas.
  gatedTools: ['docker_exec', 'docker_manage'],
})
