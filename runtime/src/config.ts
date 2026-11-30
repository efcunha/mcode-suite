/**
 * Carregamento da configuracao de um plugin.
 *
 * No DSH Harness a configuracao vem do cordis.patch.yml do profile. No MiniMax Code
 * nao existe profile: a configuracao e' lida de um arquivo JSON do usuario, fora do
 * pacote do plugin, para que nenhuma credencial entre no repositorio.
 *
 * Ordem de resolucao:
 *  1. MCODESUITE_<PLUGIN>_CONFIG  -> caminho de um arquivo JSON
 *  2. MCODESUITE_HOME/<plugin>.json  (padrao: ~/.mcode-suite/<plugin>.json)
 *
 * @module mcode-suite/runtime/config
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export interface LoadedConfig {
  /** Configuracao efetivamente usada (objeto vazio quando nao ha arquivo). */
  config: Record<string, unknown>
  /** Caminho do arquivo lido, quando houve. */
  file?: string
  /** Erro de leitura/parsing, quando houve. */
  error?: string
}

/** Pasta de configuracao do usuario. */
export function configHome(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env.MCODESUITE_HOME?.trim()
  if (explicit !== undefined && explicit !== '') return explicit
  return path.join(os.homedir(), '.mcode-suite')
}

/** Caminho do arquivo de configuracao de um plugin. */
export function configPath(plugin: string, env: NodeJS.ProcessEnv = process.env): string {
  const key = 'MCODESUITE_' + plugin.toUpperCase().replace(/[^A-Z0-9]+/g, '_') + '_CONFIG'
  const explicit = env[key]?.trim()
  if (explicit !== undefined && explicit !== '') return explicit
  return path.join(configHome(env), plugin + '.json')
}

/**
 * Le a configuracao do plugin. Nunca lanca: uma configuracao invalida vira um erro
 * reportado ao usuario, e o plugin sobe sem configuracao em vez de derrubar o servidor.
 */
export function loadConfig(plugin: string, env: NodeJS.ProcessEnv = process.env): LoadedConfig {
  const file = configPath(plugin, env)
  try {
    if (!fs.existsSync(file)) return { config: {}, file }
    const raw = fs.readFileSync(file, 'utf8')
    const parsed = JSON.parse(raw) as unknown
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { config: {}, file, error: 'O arquivo de configuracao precisa ser um objeto JSON.' }
    }
    return { config: parsed as Record<string, unknown>, file }
  } catch (error) {
    return { config: {}, file, error: error instanceof Error ? error.message : String(error) }
  }
}
