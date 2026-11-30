/**
 * Ponte de `require` para o pacote empacotado em ESM.
 *
 * O plugin e' distribuido como um bundle unico (esbuild, formato ESM) e o ioredis e' CommonJS:
 * dentro do bundle, o `require("events")` do ioredis vira `__require("events")`, que so
 * resolve se `require` existir no escopo global — e em ESM ele nao existe.
 *
 * A ponte usa createRequire: os modulos nativos do Node (events, util, stream, crypto) sao
 * resolvidos por qualquer caminho base, e o resto do ioredis ja vem embutido no bundle.
 * Em uma execucao normal (sem bundle), o `require` global ja existe e nada muda.
 *
 * Este modulo precisa ser avaliado ANTES do ioredis: e por isso que ele e' importado no topo
 * de connection/factory.ts, o unico lugar do pacote que importa o driver.
 *
 * @module mcode-redis/node-require
 */
import { createRequire } from 'node:module'

const scope = globalThis as { require?: unknown }
if (typeof scope.require !== 'function') {
  scope.require = createRequire(import.meta.url)
}

export {}
