/**
 * Empacota os plugins portados como pacotes MiniMax Plugin.
 *
 * Para cada plugin: copia o template plugin/ para plugins/<pacote>/, empacota
 * src/mcp.ts em um server.mjs autocontido (esbuild) e emite os arquivos que o
 * plugin carrega por URL relativa em tempo de execucao.
 *
 * O pacote sai com um package.json {"type":"module"} porque o Node fork-a
 * arquivos .js como ESM quando o package.json mais proximo declara isso.
 *
 * Uso: node scripts/build-plugins.mjs
 */
import { build } from 'esbuild'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const packages = ['sql', 'redis', 'docker', 'code-security']

/** Dependencias opcionais que nao fazem parte do pacote e ficam de fora do bundle. */
const external = ['pg-native', 'betterleaks', 'semgrep', 'osv-scanner', '@stardustlc/dsh-updates']

/**
 * Arquivos que o plugin carrega em tempo de execucao, por URL relativa ao bundle.
 * O plugin de SQL forka './sqlite-process.js', que por sua vez sobe o worker
 * './sqlite-thread.js': no bundle eles precisam existir como arquivos ao lado.
 */
const extraEntries = {
  sql: ['sqlite-process.ts', 'sqlite-thread.ts'],
}

/**
 * Ponte CommonJS: o bundle e' ESM, mas as dependencias CJS (pg, mysql2, ioredis,
 * @babel, proper-lockfile) chamam require(), __dirname ou __filename em tempo de
 * execucao.
 */
const BANNER = [
  "import { createRequire as __mcodeCreateRequire } from 'node:module';",
  "import { fileURLToPath as __mcodeFileURLToPath } from 'node:url';",
  "import { dirname as __mcodeDirname } from 'node:path';",
  "const require = __mcodeCreateRequire(import.meta.url);",
  "const __filename = __mcodeFileURLToPath(import.meta.url);",
  "const __dirname = __mcodeDirname(__filename);",
].join('\n')

const common = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external,
  banner: { js: BANNER },
  logLevel: 'warning',
}

async function copyDir(from, to) {
  await fs.mkdir(to, { recursive: true })
  for (const entry of await fs.readdir(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name)
    const destination = path.join(to, entry.name)
    if (entry.isDirectory()) await copyDir(source, destination)
    else await fs.copyFile(source, destination)
  }
}

let failed = 0
for (const pkg of packages) {
  const templateDir = path.join(root, 'packages', pkg, 'plugin')
  const outDir = path.join(root, 'plugins', pkg)
  try {
    await fs.rm(outDir, { recursive: true, force: true })
    await copyDir(templateDir, outDir)
    await fs.writeFile(
      path.join(outDir, 'package.json'),
      JSON.stringify({ type: 'module', private: true }, null, 2) + '\n',
      'utf8',
    )
    for (const entry of extraEntries[pkg] ?? []) {
      await build({
        ...common,
        entryPoints: [path.join(root, 'packages', pkg, 'src', entry)],
        outdir: outDir,
        entryNames: '[name]',
      })
    }
    const result = await build({
      ...common,
      entryPoints: [path.join(root, 'packages', pkg, 'src', 'mcp.ts')],
      outfile: path.join(outDir, 'server.mjs'),
      metafile: true,
    })
    const bytes = Object.values(result.metafile.outputs)[0]?.bytes ?? 0
    console.log(pkg + ': ' + path.relative(root, outDir) + ' (' + Math.round(bytes / 1024) + ' KiB)')
  } catch (error) {
    failed += 1
    console.error(pkg + ': FALHA no build - ' + (error instanceof Error ? error.message : String(error)))
  }
}
process.exit(failed === 0 ? 0 : 1)
