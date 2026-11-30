import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = new URL('../plugin/', import.meta.url)
const manifestUrl = new URL('.minimax-plugin/plugin.json', root)
const serversUrl = new URL('servers.mcp.json', root)

test('o manifesto do MiniMax Plugin tem os campos obrigatorios', () => {
  const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8'))
  assert.equal(manifest.schemaVersion, 1)
  assert.equal(manifest.name, 'mcode-docker')
  assert.match(manifest.name, /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/)
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/)
  assert.ok(manifest.description.length > 0)
  assert.ok(manifest.author.length > 0)
  assert.equal(manifest.category, 'Code')
  assert.ok(Array.isArray(manifest.exampleQueries) && manifest.exampleQueries.length >= 1)
  for (const query of manifest.exampleQueries) assert.ok(query.trim().length > 0)
  assert.deepEqual(manifest.apps, [])
  assert.deepEqual(manifest.mcpServers, ['servers.mcp.json'])
  assert.deepEqual(manifest.skills, ['skills/docker/SKILL.md', 'skills/docker-en/SKILL.md'])
})

test('o manifesto aponta para arquivos que existem no pacote', () => {
  const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8'))
  assert.ok(existsSync(new URL(manifest.icon, root)))
  for (const relative of [...manifest.mcpServers, ...manifest.skills]) {
    assert.ok(existsSync(new URL(relative, root)), 'arquivo ausente: ' + relative)
  }
})

test('o descritor do servidor MCP usa transporte stdio', () => {
  const servers = JSON.parse(readFileSync(serversUrl, 'utf8'))
  assert.equal(servers.schemaVersion, 1)
  const server = servers.mcpServers['mcode-docker']
  assert.ok(server)
  assert.equal(server.type, 'stdio')
  assert.equal(server.command, 'node')
  assert.deepEqual(server.args, ['./server.mjs'])
})

test('o pacote nao carrega o servico de atualizacao do DSH', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', root), 'utf8'))
  assert.equal(pkg.name, 'mcode-docker')
  assert.equal(pkg.dsh, undefined)
  assert.equal(pkg.dependencies, undefined)
})
