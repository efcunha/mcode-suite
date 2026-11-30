/**
 * Isole as transformações de atributos antes de ler as mudanças brutas do
 * Git; info/attributes tem prioridade sobre --attr-source.
 */
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'

function assertInfoAttributes(file: string): void {
  let stat
  try { stat = lstatSync(file) }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 64 * 1024) throw new Error('Não é possível isolar com segurança o Git info/attributes; a revisão está incompleta')
  const content = readFileSync(file)
  // As regras de espaço em branco do Git diferem do trim do JS; NBSP e afins
  // não podem ser tratados como espaço antes de um comentário.
  if (content.length > 64 * 1024 || content.toString('utf8').split(/\r?\n/).some(line => !/^[ \t]*(?:#.*)?$/.test(line))) {
    throw new Error('O Git info/attributes contém regras de atributo que podem alterar o conteúdo revisado; este diff não foi executado — remova a regra ou use a varredura completa de arquivos')
  }
}

export async function prepareRawDiff(read: (args: string[]) => Promise<string>): Promise<{ option: string; verify(): void }> {
  const format = (await read(['rev-parse', '--show-object-format'])).trim()
  if (format !== 'sha1' && format !== 'sha256') throw new Error('Não foi possível confirmar o formato de objeto do Git; a revisão está incompleta')
  const file = (await read(['rev-parse', '--path-format=absolute', '--git-path', 'info/attributes'])).trim()
  if (!isAbsolute(file) || file.length > 4096 || /[\x00-\x1f]/.test(file)) throw new Error('Não foi possível confirmar o caminho do arquivo de atributos do Git; a revisão está incompleta')
  assertInfoAttributes(file)
  return {
    option: '--attr-source=' + createHash(format).update('tree 0\u0000').digest('hex'),
    verify: () => assertInfoAttributes(file),
  }
}
