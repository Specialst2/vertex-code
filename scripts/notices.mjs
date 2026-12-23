// Copy dependency notices into the desktop bundle without vendoring dependency trees.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const host = execFileSync('rustc', ['-vV'], { encoding: 'utf8' }).match(/^host: (.+)$/m)[1]
const target = process.env.TAURI_ENV_TARGET_TRIPLE || host
const { packages } = JSON.parse(
  execFileSync(
    'cargo',
    [
      'metadata',
      '--locked',
      '--manifest-path',
      'src-tauri/Cargo.toml',
      '--format-version',
      '1',
      '--filter-platform',
      target,
    ],
    { maxBuffer: 32 * 1024 * 1024 },
  ),
)

const notices = new Map()
const entries = []
function include(name, dir, license, source) {
  const references = []
  for (const file of readdirSync(dir, { withFileTypes: true })) {
    if (!file.isFile() || !/^(licen[sc]e|notice|copying|copyright|unlicense)/i.test(file.name)) continue
    const text = readFileSync(join(dir, file.name), 'utf8').trim()
    if (!notices.has(text)) notices.set(text, notices.size + 1)
    references.push('[' + notices.get(text) + ']')
  }
  entries.push(
    [name, license, source, references.join(' ') || 'See accompanying licenses and source'].join('  '),
  )
}
for (const pkg of packages.filter((pkg) => pkg.source)) {
  include(
    pkg.name + ' ' + pkg.version,
    dirname(pkg.manifest_path),
    pkg.license,
    'https://crates.io/crates/' + pkg.name + '/' + pkg.version,
  )
}
// Lockfile entries without dev=true include the runtime dependency graph.
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
for (const [dir, pkg] of Object.entries(lock.packages)) {
  if (!dir || (pkg.dev && dir !== 'node_modules/tailwindcss')) continue
  const name = dir.split('node_modules/').at(-1)
  if (!existsSync(dir)) continue
  include(name + ' ' + pkg.version, dir, pkg.license, 'https://www.npmjs.com/package/' + name)
}
const text = [
  'Vertex Code third-party notices',
  ...entries,
  ...Array.from(notices, ([body, n]) => '\n[' + n + ']\n' + body),
]
writeFileSync('src-tauri/resources/THIRD_PARTY_NOTICES.txt', text.join('\n') + '\n')
