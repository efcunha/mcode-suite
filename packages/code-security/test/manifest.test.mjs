import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const root = new URL('../plugin/', import.meta.url)
const manifestUrl = new URL('.minimax-plugin/plugin.json', root)
const serversUrl = new URL('servers.mcp.json', root)
const pkg = JSON.parse(readFileSync(new URL('../package.json', root), 'utf8'))

test('o manifesto do MiniMax Plugin tem os campos obrigatorios', () => {
  const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8'))
  assert.equal(manifest.schemaVersion, 1)
  assert.equal(manifest.name, 'mcode-code-security')
  assert.match(manifest.name, /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/)
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/)
  assert.equal(manifest.version, pkg.version, 'a versao do manifesto e a versao do pacote')
  assert.ok(manifest.description.length > 0)
  assert.ok(manifest.author.length > 0)
  assert.equal(manifest.category, 'Code')
  assert.ok(Array.isArray(manifest.exampleQueries) && manifest.exampleQueries.length >= 1)
  for (const query of manifest.exampleQueries) assert.ok(query.trim().length > 0)
  assert.deepEqual(manifest.apps, [])
  assert.deepEqual(manifest.mcpServers, ['servers.mcp.json'])
  assert.deepEqual(manifest.skills, ['skills/code-security/SKILL.md', 'skills/code-security-en/SKILL.md'])
})

test('o manifesto aponta para arquivos que existem no pacote', () => {
  const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8'))
  assert.ok(existsSync(new URL(manifest.icon, root)))
  for (const relative of [...manifest.mcpServers, ...manifest.skills]) {
    assert.ok(existsSync(new URL(relative, root)), 'arquivo ausente: ' + relative)
  }
})

test('o descritor do servidor MCP usa transporte stdio e o arquivo gerado pelo build', () => {
  const servers = JSON.parse(readFileSync(serversUrl, 'utf8'))
  assert.equal(servers.schemaVersion, 1)
  const server = servers.mcpServers['mcode-code-security']
  assert.ok(server)
  assert.equal(server.type, 'stdio')
  assert.equal(server.command, 'node')
  // scripts/build-plugins.mjs empacota src/mcp.ts em server.mjs dentro do pacote.
  assert.deepEqual(server.args, ['./server.mjs'])
})

test('o pacote nao carrega o servico de atualizacao do DSH nem o perfil do host', () => {
  assert.equal(pkg.name, 'mcode-code-security')
  assert.equal(pkg.private, true)
  assert.equal(pkg.dsh, undefined)
  assert.equal(pkg.dependencies['@stardustlc/dsh-updates'], undefined)
  assert.deepEqual(
    Object.keys(pkg.dependencies).sort(),
    ['@babel/parser', '@babel/traverse', '@babel/types', 'proper-lockfile', 'smol-toml'],
  )
})
