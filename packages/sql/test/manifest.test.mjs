import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const pluginRoot = new URL('plugin/', root)
const manifestUrl = new URL('.minimax-plugin/plugin.json', pluginRoot)
const serversUrl = new URL('servers.mcp.json', pluginRoot)

test('o manifesto do MiniMax Plugin tem os campos obrigatorios', () => {
  const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8'))
  assert.equal(manifest.schemaVersion, 1)
  assert.equal(manifest.name, 'mcode-sql')
  assert.match(manifest.name, /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/)
  assert.match(manifest.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/)
  assert.ok(manifest.description.length > 0)
  assert.ok(manifest.author.length > 0)
  assert.equal(manifest.category, 'Code')
  assert.ok(Array.isArray(manifest.exampleQueries) && manifest.exampleQueries.length >= 1)
  for (const query of manifest.exampleQueries) assert.ok(query.trim().length > 0)
  assert.deepEqual(manifest.apps, [])
  assert.deepEqual(manifest.mcpServers, ['servers.mcp.json'])
  assert.deepEqual(manifest.skills, ['skills/sql/SKILL.md', 'skills/sql-en/SKILL.md'])
})

test('a versão do manifesto é a versão do pacote', () => {
  const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8'))
  const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
  assert.equal(manifest.version, pkg.version)
})

test('o manifesto aponta para arquivos que existem no pacote', () => {
  const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8'))
  assert.ok(existsSync(new URL(manifest.icon, pluginRoot)), 'icone ausente: ' + manifest.icon)
  for (const relative of [...manifest.mcpServers, ...manifest.skills]) {
    assert.ok(existsSync(new URL(relative, pluginRoot)), 'arquivo ausente: ' + relative)
  }
})

test('o descritor do servidor MCP usa transporte stdio', () => {
  const servers = JSON.parse(readFileSync(serversUrl, 'utf8'))
  assert.equal(servers.schemaVersion, 1)
  const server = servers.mcpServers['mcode-sql']
  assert.ok(server)
  assert.equal(server.type, 'stdio')
  assert.equal(server.command, 'node')
  assert.deepEqual(server.args, ['./server.mjs'])
})

test('a Skill do plugin tem frontmatter valido', () => {
  const content = readFileSync(new URL('skills/sql/SKILL.md', pluginRoot), 'utf8')
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content)
  assert.ok(match !== null, 'a Skill precisa de frontmatter')
  const name = /^name:\s*(.+)$/m.exec(match[1])?.[1]?.trim()
  const description = /^description:\s*(.+)$/m.exec(match[1])?.[1]?.trim()
  assert.equal(name, 'sql')
  assert.ok(description !== undefined && description.length > 0)
})

test('o pacote nao carrega o servico de atualizacao do DSH', () => {
  const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
  assert.equal(pkg.name, 'mcode-sql')
  assert.equal(pkg.private, true)
  assert.equal(pkg.dsh, undefined)
  assert.equal(pkg.dependencies['@stardustlc/dsh-updates'], undefined)
  assert.ok(pkg.dependencies.pg)
  assert.ok(pkg.dependencies.mysql2)
})
