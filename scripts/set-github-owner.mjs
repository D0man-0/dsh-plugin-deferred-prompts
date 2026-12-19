#!/usr/bin/env node
/**
 * Fill the GitHub account into this repository's links.
 *
 * Rewrites the repository links in package.json, README.md, README.ru.md, and
 * PUBLISHING.md to the given GitHub login. Running it again with another login
 * replaces the previous owner of this repository as well; links to other
 * repositories keep their owner.
 *
 * Usage: node scripts/set-github-owner.mjs <github-login>
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const login = process.argv[2]
if (login === undefined || !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(login)) {
  console.error('Usage: node scripts/set-github-owner.mjs <github-login>')
  process.exit(1)
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const files = ['package.json', 'README.md', 'README.ru.md', 'PUBLISHING.md']
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const previous = /github\.com[:/]([^/]+)\//.exec(pkg.repository?.url ?? '')?.[1]
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
for (const name of files) {
  const path = join(root, name)
  const before = readFileSync(path, 'utf8')
  let after = before.replace(/OWNER\//g, `${login}/`)
  if (previous !== undefined && previous !== 'OWNER' && previous !== login) {
    // Only this package's own links move; links to other repositories keep
    // their owner.
    const own = new RegExp(
      `github\\.com([:/])${escape(previous)}/${escape(pkg.name)}(?![A-Za-z0-9_-])`,
      'g',
    )
    after = after.replace(own, `github.com$1${login}/${pkg.name}`)
  }
  if (after !== before) writeFileSync(path, after)
  console.log(`${after === before ? 'unchanged' : 'updated  '} ${name}`)
}
