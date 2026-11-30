import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PACKAGE_VERSION_FALLBACK, readPackageVersion } from '../lib/tools.js'

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

test('a versao do plugin e' + ' a do package.json e o fallback literal nao se desincroniza', () => {
  assert.equal(PACKAGE_VERSION_FALLBACK, pkg.version)
  assert.equal(readPackageVersion(), pkg.version)
})
