/**
 * Construtor de argv para a docker CLI: funções puras, array de argv, sem shell.
 *
 * @module mcode-docker/args
 */

/** Lista contêineres (formato JSON, todos ou filtrados por nome). */
export function psArgs(docker: string, all: boolean, filter?: string): string[] {
  const argv = [docker, 'ps', all ? '--all' : '', '--format', 'json'].filter((item) => item !== '')
  if (filter !== undefined && filter !== '') argv.push('--filter', 'name=' + filter)
  return argv
}

/** Verifica os logs (tail limitado). */
export function logsArgs(docker: string, container: string, tail: number, follow: boolean): string[] {
  return [docker, 'logs', follow ? '--follow' : '', '--tail', String(tail), container].filter((item) => item !== '')
}

/** Lista imagens (formato JSON; dangling=true lista só as imagens pendentes). */
export function imagesArgs(docker: string, dangling = false): string[] {
  const argv = [docker, 'images', '--format', 'json']
  if (dangling) argv.push('--filter', 'dangling=true')
  return argv
}

/** Verifica os detalhes (JSON nativo do docker inspect). */
export function inspectArgs(docker: string, container: string): string[] {
  return [docker, 'inspect', container]
}

/** Executa um comando dentro do contêiner. */
export function execArgs(docker: string, container: string, command: string[]): string[] {
  return [docker, 'exec', container, ...command]
}

/** Gerenciamento do ciclo de vida: start/stop/restart/rm. */
export function manageArgs(docker: string, action: 'start' | 'stop' | 'restart' | 'rm', container: string): string[] {
  const flags = action === 'rm' ? ['rm', '--force'] : [action]
  return [docker, ...flags, container]
}

/** Divide a string de comando do exec (por espaços em branco, com suporte a aspas). */
export function splitCommand(command: string): string[] {
  if (command.length > 32768 || command.includes('\0')) throw new Error('O comando excede 32768 caracteres ou contém NUL; verifique a entrada.')
  const parts: string[] = []
  let token = '', started = false, quote = ''
  for (let i = 0; i < command.length; i++) {
    const ch = command[i]!
    if (quote === "'") { if (ch === "'") quote = ''; else token += ch; continue }
    if (ch === '\\' && quote !== "'") {
      const next = command[i + 1]
      if (next === undefined) throw new Error('O escape no final do comando está incompleto; use argv para passar os argumentos brutos.')
      if (quote === '"' && !['"', '\\', '$', '`', '\n'].includes(next)) token += ch
      else { i++; if (next !== '\n') token += next }
      started = true; continue
    }
    if (quote === '"') { if (ch === '"') quote = ''; else token += ch; continue }
    if (ch === '"' || ch === "'") { quote = ch; started = true; continue }
    if (/\s/.test(ch)) { if (started) { parts.push(token); token = ''; started = false }; continue }
    token += ch; started = true
  }
  if (quote) throw new Error('As aspas do comando não foram fechadas; corrija ou use o array de argumentos argv.')
  if (started) parts.push(token)
  return parts
}
