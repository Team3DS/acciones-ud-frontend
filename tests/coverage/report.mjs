import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import assert from 'node:assert/strict'
import v8toIstanbul from 'v8-to-istanbul'
import libCoverage from 'istanbul-lib-coverage'
import libReport from 'istanbul-lib-report'
import reports from 'istanbul-reports'

const root = path.resolve(fileURLToPath(new URL('../..', import.meta.url)))
const map = libCoverage.createCoverageMap(JSON.parse(await readFile(path.join(root, 'coverage/unit/coverage-final.json'), 'utf8')))
const sourceRoots = ['src', 'scripts', 'public'].map(directory => path.join(root, directory) + path.sep)
let scripts = 0, sessions = 0
for (const filename of await readdir(path.join(root, 'coverage/browser-v8'))) {
  if (!filename.endsWith('.json')) continue
  sessions++
  for (const entry of JSON.parse(await readFile(path.join(root, 'coverage/browser-v8', filename), 'utf8'))) {
    if (!new URL(entry.url).pathname.endsWith('.js')) continue
    const pathname = decodeURIComponent(new URL(entry.url).pathname)
    const generatedFile = pathname.startsWith('/site/')
      ? path.join(root, 'public', pathname)
      : path.join(root, 'coverage/build', pathname)
    assert.equal(entry.source, await readFile(generatedFile, 'utf8'),
      'Browser coverage must match the exact build file being remapped: ' + pathname)
    const converter = v8toIstanbul(generatedFile, 0, { source: entry.source })
    await converter.load()
    converter.applyCoverage(entry.functions)
    for (const [filename, value] of Object.entries(converter.toIstanbul())) {
      if (sourceRoots.some(sourceRoot => path.resolve(filename).startsWith(sourceRoot))) map.addFileCoverage(value)
    }
    scripts++
  }
}
const directory = path.join(root, 'coverage')
await mkdir(directory, { recursive: true })
const context = libReport.createContext({ dir: directory, coverageMap: map })
for (const name of ['json', 'json-summary', 'lcovonly', 'text']) reports.create(name).execute(context)
const perFile = map.files().sort((a, b) => a.localeCompare(b)).map(filename => {
  const item = map.fileCoverageFor(filename), lines = item.getLineCoverage()
  return { file: path.relative(root, filename).replaceAll(path.sep, '/'), ...item.toSummary().data,
    uncoveredLines: Object.entries(lines).filter(([, count]) => count === 0).map(([line]) => Number(line)) }
})
await writeFile(path.join(directory, 'coverage-gaps.json'), JSON.stringify({ sessions, scripts, totals: map.getCoverageSummary().data, files: perFile }, null, 2))
// SonarScanner accepts portable repo-relative source paths on both Linux and Windows.
const lcovPath = path.join(directory, 'lcov.info')
const lcov = (await readFile(lcovPath, 'utf8')).replace(/^SF:(.+)$/gm, (_, filename) =>
  'SF:' + (path.isAbsolute(filename) ? path.relative(root, filename) : filename).replaceAll('\\', '/'))
await writeFile(lcovPath, lcov)
console.log(JSON.stringify({ sessions, scripts, totals: map.getCoverageSummary().data }))
