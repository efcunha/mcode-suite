/**
 * Empacota os plugins portados como pacotes MiniMax Plugin.
 *
 * Para cada plugin: copia o template plugin/ para plugins/<pacote>/ e empacota
 * src/mcp.ts em um unico server.js autocontido (esbuild), para que o pacote
 * instalado nao dependa de node_modules externo.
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
    const result = await build({
      entryPoints: [path.join(root, 'packages', pkg, 'src', 'mcp.ts')],
      outfile: path.join(outDir, 'server.mjs'),
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node22',
      external,
      logLevel: 'warning',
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
