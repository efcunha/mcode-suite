/**
 * Ponto de entrada MCP do plugin de Redis.
 *
 * O apply() do host original e' reutilizado sem alteracao: o runtime novo simula o host
 * (registro de ferramentas, gate de aprovacao e ciclo de vida) e expoe as treze
 * ferramentas do plugin como servidor MCP stdio.
 *
 * A configuracao vem de loadConfig('redis'): o arquivo JSON do usuario em
 * ~/.mcode-suite/redis.json ou o caminho apontado por MCODESUITE_REDIS_CONFIG.
 * Erro de configuracao vai para stderr, porque stdout carrega o JSON-RPC.
 *
 * @module mcode-redis/mcp
 */
import { loadConfig } from '../../../runtime/src/config.js'
import { startPlugin } from '../../../runtime/src/start.js'
import { apply } from './index.js'
import { redisToolKind } from './tools.js'

const { config, error } = loadConfig('redis')
if (error !== undefined) {
  console.error('[mcode-redis] configuracao invalida: ' + error)
}

/**
 * apply() que nao derruba o servidor.
 *
 * O apply herdado falha de forma explicita quando a configuracao e' invalida: no host DSH isso
 * parava o processo, e num servidor MCP mataria o servidor inteiro. Aqui a falha vira uma
 * mensagem em stderr e o servidor sobe sem as ferramentas do plugin.
 */
const safeApply = (ctx: any, cfg: any): void => {
  try {
    apply(ctx, cfg)
  } catch (applyError) {
    console.error('[mcode-redis] configuracao invalida: ' + (applyError instanceof Error ? applyError.message : String(applyError)))
  }
}

startPlugin({
  name: 'mcode-redis',
  version: '0.1.0',
  apply: safeApply,
  config,
  /**
   * A classificacao de leitura/escrita vem do proprio plugin: toda ferramenta que nao e' de
   * leitura recebe o parametro `confirm` e pode pedir aprovacao ao usuario.
   */
  gatedTools: (tools) => [...tools.keys()].filter((name) => redisToolKind(name) !== 'read'),
})
