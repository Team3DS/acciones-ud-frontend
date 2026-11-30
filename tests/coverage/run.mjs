import { spawn } from 'node:child_process'
import { rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { build, preview } from 'vite'

const root = path.resolve(fileURLToPath(new URL('../..', import.meta.url)))
process.chdir(root)
function run(args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: root, stdio: 'inherit', env })
    child.once('error', reject)
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(args.join(' ') + ' exited ' + code)))
  })
}
// This removes only this task's generated coverage reports under the repository root.
const coverageDirectory = path.resolve(root, 'coverage')
if (!coverageDirectory.startsWith(root + path.sep)) throw new Error('Coverage directory escaped repository root')
await rm(coverageDirectory, { force: true, recursive: true })
await mkdir(coverageDirectory, { recursive: true })
const c8Options = ['--all', '--include', 'src/**', '--include', 'scripts/**', '--include', 'public/**/*.js', '--exclude', 'src/**/*.d.ts',
  '--exclude', 'src/**/*.d.mts', '--extension', '.ts', '--extension', '.tsx', '--extension', '.mjs', '--extension', '.js',
  '--reporter', 'json', '--reporter', 'text', '--reports-dir', 'coverage/unit']
await run(['node_modules/c8/bin/c8.js', ...c8Options,
  process.execPath, '--experimental-strip-types', '--test', 'tests/*.test.mjs'])
const buildEnvironment = { ...process.env, NODE_V8_COVERAGE: path.join(root, 'coverage/unit/tmp') }
await run(['scripts/public-site.mjs'], buildEnvironment)
await run(['scripts/seo-support.mjs'], buildEnvironment)
await run(['node_modules/c8/bin/c8.js', 'report', ...c8Options])
await build({ build: { sourcemap: true, outDir: 'coverage/build' } })
const server = await preview({ build: { outDir: 'coverage/build' }, preview: { host: '127.0.0.1', port: 5189, strictPort: true } })
try {
  await run(['tests/browser/roles.mjs'])
  await run(['tests/browser/trading.mjs'])
  await run(['tests/browser/access.mjs'])
  await run(['tests/browser/chart.mjs'])
  await run(['tests/browser/workflows.mjs'])
  await run(['tests/browser/public.mjs'])
} finally {
  await new Promise(resolve => server.httpServer.close(resolve))
}
await run(['tests/coverage/report.mjs'])
