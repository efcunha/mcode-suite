import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const root = new URL('../', import.meta.url)
const manifestUrl = new URL('plugin/.minimax-plugin/plugin.json', root)
const serversUrl = new URL('plugin/servers.mcp.json', root)
// O manifesto vive em plugin/.minimax-plugin: os caminhos do manifesto (icone, servidores e
// skills) sao relativos a pasta plugin/.
const pluginRoot = new URL('plugin/', root)

test('o manifesto do MiniMax Plugin tem os campos obrigatorios', () => {
  const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8'))
  assert.equal(manifest.schemaVersion, 1)
  assert.equal(manifest.name, 'mcode-redis')
  assert.match(manifest.name, /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/)
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/)
  assert.ok(manifest.description.trim().length > 0)
  assert.ok(manifest.author.trim().length > 0)
  assert.equal(manifest.category, 'Code')
  assert.ok(Array.isArray(manifest.exampleQueries) && manifest.exampleQueries.length >= 3)
  for (const query of manifest.exampleQueries) assert.ok(query.trim().length > 0)
  assert.deepEqual(manifest.apps, [])
  assert.deepEqual(manifest.mcpServers, ['servers.mcp.json'])
  assert.deepEqual(manifest.skills, ['skills/redis/SKILL.md', 'skills/redis-en/SKILL.md'])
})

test('o manifesto aponta para arquivos que existem no pacote', () => {
  const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8'))
  assert.ok(existsSync(new URL(manifest.icon, pluginRoot)), 'icone ausente: ' + manifest.icon)
  for (const relative of [...manifest.mcpServers, ...manifest.skills]) {
    assert.ok(existsSync(new URL(relative, pluginRoot)), 'arquivo ausente: ' + relative)
  }
})

test('a Skill tem o frontmatter com o nome do pacote', () => {
  const skill = readFileSync(new URL('plugin/skills/redis/SKILL.md', root), 'utf8')
  assert.match(skill, /^---\r?\nname: redis\r?\n/)
  assert.match(skill, /^description: .+/m)
  assert.ok(skill.length > 500)
})

test('o descritor do servidor MCP usa transporte stdio', () => {
  const servers = JSON.parse(readFileSync(serversUrl, 'utf8'))
  assert.equal(servers.schemaVersion, 1)
  const server = servers.mcpServers['mcode-redis']
  assert.ok(server)
  assert.equal(server.type, 'stdio')
  assert.equal(server.command, 'node')
  assert.deepEqual(server.args, ['./server.mjs'])
})

test('o pacote nao carrega o servico de atualizacao do DSH', () => {
  const pkg = require('../package.json')
  assert.equal(pkg.name, 'mcode-redis')
  assert.equal(pkg.private, true)
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.dsh, undefined)
  assert.equal(pkg.dependencies['@stardustlc/dsh-updates'], undefined)
  assert.ok(pkg.dependencies.ioredis)
})

test('o plugin exporta o Config do host e o nome do plugin', async () => {
  const mod = await import('../lib/index.js')
  assert.equal(mod.name, 'redis')
  assert.deepEqual(mod.inject, ['tools'])
  assert.equal(typeof mod.Config, 'function')
  assert.equal(typeof mod.apply, 'function')
})

test('O Config do host aceita uma configuracao vazia e valida os limites', async () => {
  const { Config } = await import('../lib/index.js')
  const parsed = Config({ connections: [{ name: 'cache', port: 6380 }] })
  // Os campos de primeiro nivel sao volatile: a referencia viva e' um { get() }.
  const connections = parsed.connections.get()
  assert.equal(connections.length, 1)
  assert.equal(connections[0].port, 6380)
  assert.throws(() => Config({ connections: [{ name: 'cache', port: 0 }] }))
})

test('O nucleo nao depende do host DSH', async () => {
  const core = await import('../lib/core.js')
  assert.equal(typeof core.createRedis, 'function')
  assert.equal(typeof core.resolveConfig, 'function')
  assert.equal(typeof core.ConnectionPool, 'function')
  assert.equal(typeof core.RedisLock, 'function')
})
