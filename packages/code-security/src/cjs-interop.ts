/**
 * Interoperabilidade CommonJS dentro do bundle ESM.
 *
 * O plugin e' empacotado em um unico arquivo ESM (esbuild). As dependencias
 * proper-lockfile e @babel/* sao CommonJS e chamam require() de modulos nativos
 * (path, fs) no momento em que sao inicializadas; o esbuild converte essas
 * chamadas em require dinamico, que so funciona se o bundle expor um require
 * global. Este modulo cria esse require antes de qualquer dependencia CommonJS
 * ser inicializada - por isso ele precisa ser o primeiro import do ponto de
 * entrada.
 *
 * @module mcode-code-security/cjs-interop
 */
import { createRequire } from 'node:module'

const globals = globalThis as unknown as { require?: NodeRequire }
if (globals.require === undefined) {
  globals.require = createRequire(import.meta.url)
}

export {}
