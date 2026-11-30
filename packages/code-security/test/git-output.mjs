import path from 'node:path'
// Resposta de metadados do runner sintético; os limites de segurança são validados com um repositório Git real.
export function gitOutput(argv, cwd, otherwise = '') {
  if (argv.includes('--show-object-format')) return 'sha1\n'
  if (argv.includes('--git-path')) return path.resolve(cwd, '.git/info/attributes') + '\n'
  return otherwise
}
