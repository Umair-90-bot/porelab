// Runs every logic test headlessly (no browser): `npm run test:logic`
// Each test is bundled with Vite (so JSX and the project's imports work) and executed in Node.
import { build } from 'vite'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
const dir = path.resolve('tests'), out = path.resolve('.test-out')
const files = fs.readdirSync(dir).filter((f) => /\.test\.(jsx?|mjs)$/.test(f)).filter((f) => !process.argv[2] || f.includes(process.argv[2])).sort()
let failed = 0
for (const f of files) {
  console.log(`\n━━ ${f} ━━`)
  await build({ logLevel: 'error', configFile: false, plugins: [], mode: 'development', define: { 'process.env.NODE_ENV': '"development"' }, build: { ssr: path.join(dir, f), outDir: out, emptyOutDir: true, minify: false, rollupOptions: { output: { entryFileNames: '[name].mjs' } } }, esbuild: { jsx: 'automatic' }, oxc: { jsx: { runtime: 'automatic' } } })
  const r = spawnSync('node', [path.join(out, f.replace(/\.(jsx?|mjs)$/, '') + '.mjs')], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', timeout: 280000, env: { ...process.env, NODE_ENV: 'development' } })
  const keep = (r.stdout + '\n' + (r.status ? r.stderr : '')).split('\n').filter((l) => !/THREE|CJS|require\(|Replace|trace-dep|act\(|Deprecation|DeprecationWarning|^$/.test(l))
  console.log(keep.join('\n'))
  if (r.status !== 0) { failed++; console.log(`✗ ${f} FAILED`) } else console.log(`✓ ${f}`)
}
fs.rmSync(out, { recursive: true, force: true })
console.log(failed ? `\n${failed} test file(s) failed` : '\nAll logic tests passed')
process.exit(failed ? 1 : 0)
