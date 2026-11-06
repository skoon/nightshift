/**
 * Runs the simulation test suite through the Vite already in the project.
 *
 * The dependency list is restricted (three, optional inkjs/howler), so adding a
 * test runner is not an option. Vite already resolves TypeScript, JSON imports
 * and path aliases, and its SSR loader executes modules in Node — exactly what a
 * headless suite needs. This also enforces the `sim/` boundary: the suite cannot
 * pass if the simulation reaches for the renderer or the DOM.
 */

import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const testsDir = join(root, 'tests')
const simDir = join(root, 'src', 'sim')

/** Imports that would mean the simulation is no longer headless. */
const FORBIDDEN_IMPORTS = ['three', '/render/', '/ui/', '/world/', '/narrative/']
/** Globals that only exist in a browser (or that break reproducibility). */
const FORBIDDEN_GLOBALS = /\b(window|document|localStorage|requestAnimationFrame|cancelAnimationFrame)\b|performance\.|Math\.random/

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
}

async function scanBoundary() {
  const files = (await readdir(simDir)).filter((file) => file.endsWith('.ts')).sort()
  const violations = []
  for (const file of files) {
    const source = stripComments(await readFile(join(simDir, file), 'utf8'))
    for (const match of source.matchAll(/from\s+'([^']+)'/g)) {
      const specifier = match[1] ?? ''
      if (FORBIDDEN_IMPORTS.some((forbidden) => specifier === forbidden || specifier.includes(forbidden))) {
        violations.push(`${file} imports ${specifier}`)
      }
    }
    const forbiddenGlobal = FORBIDDEN_GLOBALS.exec(source)
    if (forbiddenGlobal !== null) violations.push(`${file} touches ${forbiddenGlobal[0]}`)
  }
  return { files: files.length, violations }
}

const binary = (await readdir(testsDir)).filter((file) => file.endsWith('.test.ts')).sort()
if (binary.length === 0) {
  console.error('NIGHTSHIFT: no *.test.ts files found')
  process.exit(1)
}

const boundary = await scanBoundary()
console.log(`NIGHTSHIFT simulation suite — ${binary.length} files, ${boundary.files} sim modules`)
if (boundary.violations.length === 0) {
  console.log('  ok   sim/ boundary: no render, ui, world, three or DOM access\n')
} else {
  console.log('  FAIL sim/ boundary')
  for (const violation of boundary.violations) console.log(`         ${violation}`)
  console.log('')
}

const server = await createServer({
  root,
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true },
})

let failures = 0
try {
  const harness = await server.ssrLoadModule('/tests/harness.ts')
  for (const file of binary) {
    await server.ssrLoadModule(`/tests/${file}`)
  }
  failures = await harness.runRegistered()
} finally {
  await server.close()
}

process.exit(boundary.violations.length > 0 || failures > 0 ? 1 : 0)
