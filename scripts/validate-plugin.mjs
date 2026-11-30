/**
 * Valida um pacote MiniMax Plugin contra as regras do formato V1.
 *
 * Usa o pacote em plugins/<pacote> (a saida do build) e confere limites de arquivo,
 * regras de caminho, manifesto, icone, descritores MCP, Skills, subagents e Hooks.
 *
 * Uso: node scripts/validate-plugin.mjs [pacote...]
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const all = ['sql', 'redis', 'docker', 'code-security']
const selected = process.argv.slice(2).filter((value) => all.includes(value))
const packages = selected.length > 0 ? selected : all

const LIMITS = {
  entries: 2048,
  files: 1024,
  bytesPerFile: 16 * 1024 * 1024,
  bytesTotal: 64 * 1024 * 1024,
  pathBytes: 512,
  segmentBytes: 128,
  segments: 16,
}
const SEGMENT = /^[A-Za-z0-9._-]+$/
const NAME = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/
const CATEGORIES = ['Office', 'Studio', 'Design & Sites', 'Code', 'Business', 'Sales', 'Productivity', 'Science & Healthcare', 'Education', 'Other']
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/
const MAGIC = {
  '.png': [0x89, 0x50, 0x4e, 0x47],
  '.jpg': [0xff, 0xd8, 0xff],
  '.jpeg': [0xff, 0xd8, 0xff],
  '.webp': [0x57, 0x45, 0x42, 0x50],
}

async function walk(dir, base = dir) {
  const out = []
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    const relative = path.relative(base, full).split(path.sep).join('/')
    out.push({ full, relative, isDirectory: entry.isDirectory(), isFile: entry.isFile() })
    if (entry.isDirectory()) out.push(...await walk(full, base))
  }
  return out
}

function checkPath(relative, problems) {
  if (Buffer.byteLength(relative, 'utf8') > LIMITS.pathBytes) problems.push('caminho longo demais: ' + relative)
  const segments = relative.split('/')
  if (segments.length > LIMITS.segments) problems.push('caminho com mais de ' + LIMITS.segments + ' segmentos: ' + relative)
  for (const segment of segments) {
    if (!SEGMENT.test(segment)) problems.push('segmento invalido em ' + relative + ': ' + segment)
    if (segment === '.' || segment === '..') problems.push('segmento relativo invalido: ' + relative)
    if (segment.endsWith('.')) problems.push('segmento terminado em ponto: ' + relative)
    if (Buffer.byteLength(segment, 'utf8') > LIMITS.segmentBytes) problems.push('segmento longo demais: ' + relative)
  }
}

let failed = 0
for (const pkg of packages) {
  const dir = path.join(root, 'plugins', pkg)
  const problems = []
  let entries
  try {
    entries = await walk(dir)
  } catch {
    console.log(pkg + ': PACOTE AUSENTE (rode o build)')
    failed += 1
    continue
  }
  const files = entries.filter((entry) => entry.isFile)
  let totalBytes = 0

  if (entries.length > LIMITS.entries) problems.push('mais de ' + LIMITS.entries + ' entradas: ' + entries.length)
  if (files.length > LIMITS.files) problems.push('mais de ' + LIMITS.files + ' arquivos: ' + files.length)
  for (const entry of entries) checkPath(entry.relative, problems)
  for (const entry of files) {
    const stat = await fs.stat(entry.full)
    if (stat.size > LIMITS.bytesPerFile) problems.push('arquivo acima de 16 MiB: ' + entry.relative + ' (' + stat.size + ')')
    totalBytes += stat.size
  }
  if (totalBytes > LIMITS.bytesTotal) problems.push('pacote acima de 64 MiB: ' + totalBytes)

  // manifesto
  const manifestPath = path.join(dir, '.minimax-plugin', 'plugin.json')
  let manifest = null
  try {
    manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'))
  } catch (error) {
    problems.push('manifesto invalido ou ausente: ' + error.message)
  }
  if (manifest !== null) {
    for (const field of ['schemaVersion', 'name', 'version', 'description', 'author', 'icon', 'category', 'exampleQueries', 'apps', 'mcpServers', 'skills']) {
      if (manifest[field] === undefined) problems.push('manifesto sem o campo obrigatorio: ' + field)
    }
    if (manifest.schemaVersion !== 1) problems.push('schemaVersion deve ser 1')
    if (typeof manifest.name === 'string' && !NAME.test(manifest.name)) problems.push('nome invalido: ' + manifest.name)
    if (typeof manifest.version === 'string' && !SEMVER.test(manifest.version)) problems.push('versao nao e semver: ' + manifest.version)
    if (typeof manifest.category === 'string' && !CATEGORIES.includes(manifest.category)) problems.push('categoria invalida: ' + manifest.category)
    if (Array.isArray(manifest.exampleQueries) && manifest.exampleQueries.length === 0) problems.push('exampleQueries vazio')
    for (const relative of [manifest.icon, ...(manifest.mcpServers ?? []), ...(manifest.skills ?? []), ...(manifest.agents ?? []), ...(manifest.hooks ?? [])]) {
      if (typeof relative !== 'string') continue
      if (relative.startsWith('/') || relative.includes('\\') || relative.split('/').includes('..')) {
        problems.push('caminho nao relativo/portatil no manifesto: ' + relative)
      }
      try {
        await fs.access(path.join(dir, relative))
      } catch {
        problems.push('arquivo do manifesto ausente: ' + relative)
      }
    }
    // icone: bytes compativel com a extensao
    if (typeof manifest.icon === 'string') {
      const ext = path.extname(manifest.icon).toLowerCase()
      const expected = MAGIC[ext]
      if (expected === undefined) problems.push('extensao de icone nao suportada: ' + manifest.icon)
      else {
        const handle = await fs.open(path.join(dir, manifest.icon), 'r')
        const buffer = Buffer.alloc(12)
        await handle.read(buffer, 0, 12, 0)
        await handle.close()
        const matches = ext === '.webp'
          ? buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP'
          : expected.every((byte, index) => buffer[index] === byte)
        if (!matches) problems.push('bytes do icone nao batem com a extensao: ' + manifest.icon)
      }
    }
    // MCP
    for (const relative of manifest.mcpServers ?? []) {
      const servers = JSON.parse(await fs.readFile(path.join(dir, relative), 'utf8'))
      if (servers.schemaVersion !== 1) problems.push('mcp sem schemaVersion 1: ' + relative)
      for (const [name, server] of Object.entries(servers.mcpServers ?? {})) {
        if (!NAME.test(name)) problems.push('nome de servidor MCP invalido: ' + name)
        if (!['stdio', 'streamable-http', 'sse'].includes(server.type)) problems.push('transporte MCP nao suportado: ' + server.type)
        if (server.auth !== undefined || server.oauth !== undefined) problems.push('campo de autenticacao nao permitido em ' + name)
        if (server.type === 'stdio') {
          if (typeof server.command !== 'string' || server.command.includes('/') || server.command.includes('\\')) {
            problems.push('command do MCP precisa ser um executavel resolvido pelo PATH: ' + server.command)
          }
        }
      }
    }
    // Skills
    for (const relative of manifest.skills ?? []) {
      let content
      try {
        content = await fs.readFile(path.join(dir, relative), 'utf8')
      } catch {
        problems.push('Skill ausente: ' + relative)
        continue
      }
      const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content)
      if (match === null) {
        problems.push('Skill sem frontmatter: ' + relative)
        continue
      }
      const front = match[1]
      const name = /^name:\s*(.+)$/m.exec(front)?.[1]?.trim()
      const description = /^description:\s*(.+)$/m.exec(front)?.[1]?.trim()
      const directory = path.basename(path.dirname(relative))
      if (name === undefined) problems.push('Skill sem name: ' + relative)
      else if (name !== directory) problems.push('name da Skill (' + name + ') difere do diretorio (' + directory + ') em ' + relative)
      if (description === undefined || description === '') problems.push('Skill sem description: ' + relative)
    }
    // subagents
    for (const relative of manifest.agents ?? []) {
      if (!/^agents\/[a-z][a-z0-9_-]*\.md$/.test(relative)) problems.push('caminho de subagent invalido: ' + relative)
      const content = await fs.readFile(path.join(dir, relative), 'utf8')
      const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content)
      if (match === null) problems.push('subagent sem frontmatter: ' + relative)
    }
  }

  const size = (totalBytes / 1024).toFixed(0)
  if (problems.length === 0) {
    console.log(pkg + ': OK  (' + files.length + ' arquivos, ' + size + ' KiB)')
  } else {
    failed += 1
    console.log(pkg + ': ' + problems.length + ' problema(s)')
    for (const problem of problems) console.log('    - ' + problem)
  }
}
process.exit(failed === 0 ? 0 : 1)
