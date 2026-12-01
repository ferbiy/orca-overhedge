// shots-check.mjs <fixtures:shot --json output> <expected shot count>
// Fails (exit 1) when fixtures:shot reported an error, a fixture failed to render, or the number of
// shots is not the expected one. Console errors on a fixture page are listed but do not fail.
import fs from 'node:fs'

const [file, want] = process.argv.slice(2)
let payload
try {
  payload = JSON.parse(fs.readFileSync(file, 'utf8').trim().split('\n').pop())
} catch (err) {
  console.log(`no JSON from fixtures:shot: ${err.message}`)
  process.exit(1)
}
if (payload.error) {
  console.log(`fixtures:shot: ${payload.error}`)
  process.exit(1)
}
const results = payload.results ?? []
let failed = 0
const pageErrors = new Map()
for (const r of results) {
  if (r.error) {
    failed++
    console.log(`RENDER FAILED ${r.id} [${r.theme}]: ${r.error}`)
  }
  if (r.pageErrors?.length) pageErrors.set(r.id, (pageErrors.get(r.id) ?? 0) + r.pageErrors.length)
}
for (const [id, n] of pageErrors) console.log(`page errors (not failing): ${id}: ${n}`)
console.log(`${results.length} shots, ${failed} failed to render, ${pageErrors.size} fixtures with page errors`)
if (results.length !== Number(want)) {
  console.log(`expected ${want} shots`)
  process.exit(1)
}
process.exit(failed ? 1 : 0)
