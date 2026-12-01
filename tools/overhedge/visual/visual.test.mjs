// node --test tools/overhedge/visual/  (plain node, no dependencies)
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { deflateSync } from 'node:zlib'
import { decodePng, encodePng } from './png.mjs'
import { compareImages, edgeTightPanels, findPanels, renderAnomalies } from './analysis.mjs'
import { compareDirs, summarize, writeReport } from './visual-diff.mjs'

function canvas(w, h, rgb = [20, 20, 20]) {
  const data = new Uint8Array(w * h * 4)
  for (let i = 0; i < w * h; i++) data.set([...rgb, 255], i * 4)
  return { width: w, height: h, data }
}
function rect(img, x0, y0, w, h, rgb) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) img.data.set([...rgb, 255], (y * img.width + x) * 4)
}
/** A bordered panel (1 px border) with a text-like block inside at the given inner margin. */
function panelWithContent(margin) {
  const img = canvas(400, 200)
  rect(img, 100, 40, 220, 120, [70, 70, 70]) // border
  rect(img, 101, 41, 218, 118, [10, 10, 10]) // panel background
  rect(img, 101 + margin, 41 + margin, 120, 14, [230, 230, 230]) // "title"
  rect(img, 101 + margin, 80, 90, 10, [200, 200, 200]) // "body text"
  return img
}

test('png encode/decode round trip keeps every pixel', () => {
  const img = canvas(7, 5, [1, 2, 3])
  img.data.set([250, 128, 0, 77], 4 * 12)
  const back = decodePng(encodePng(img))
  assert.equal(back.width, 7)
  assert.equal(back.height, 5)
  assert.deepEqual(Array.from(back.data), Array.from(img.data))
})

test('png decoder handles RGB rows with sub/up/average/paeth filters', () => {
  // 3x2 RGB, row 0 filter 1 (sub), row 1 filter 4 (paeth): build raw by hand.
  const px = [
    [10, 20, 30, 40, 50, 60, 70, 80, 90],
    [11, 21, 31, 41, 51, 61, 71, 81, 91]
  ]
  const sub = px[0].map((v, i) => (i >= 3 ? (v - px[0][i - 3]) & 255 : v))
  const paethRow = px[1].map((v, i) => {
    const a = i >= 3 ? px[1][i - 3] : 0
    const b = px[0][i]
    const c = i >= 3 ? px[0][i - 3] : 0
    const p = a + b - c
    const pr = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c
    return (v - pr) & 255
  })
  const raw = Buffer.from([1, ...sub, 4, ...paethRow])
  const enc = encodePng(canvas(1, 1)) // reuse chunk writer via a real file, then swap header/IDAT
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(3, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 2
  const chunk = (k, b) => {
    const h = Buffer.alloc(8); h.writeUInt32BE(b.length, 0); h.write(k, 4, 'latin1')
    return Buffer.concat([h, b, Buffer.alloc(4)]) // CRC is not checked by the reader
  }
  const png = Buffer.concat([enc.subarray(0, 8), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
  const img = decodePng(png)
  assert.deepEqual(Array.from(img.data.subarray(0, 4)), [10, 20, 30, 255])
  assert.deepEqual(Array.from(img.data.subarray(20, 24)), [71, 81, 91, 255])
})

test('decoder refuses what is not a PNG', () => {
  assert.throws(() => decodePng(Buffer.from('hello world')), /not a PNG/)
})

test('compareImages: identical, small noise and a real change', () => {
  const a = panelWithContent(20)
  assert.equal(compareImages(a, panelWithContent(20)).changed, false)
  const noisy = panelWithContent(20)
  noisy.data.set([30, 30, 30, 255], 0) // 10 levels: under the threshold
  assert.equal(compareImages(a, noisy).diffPixels, 0)
  const moved = panelWithContent(0)
  const d = compareImages(a, moved)
  assert.equal(d.changed, true)
  assert.ok(d.diffPixels > 100)
  assert.equal(d.diffImage.width, 400)
})

test('compareImages: a different size is a change', () => {
  const d = compareImages(canvas(10, 10), canvas(12, 10))
  assert.equal(d.sizeChanged, true)
  assert.equal(d.changed, true)
  assert.equal(d.diffPixels, 20) // the two extra columns
  assert.equal(d.diffImage.width, 12)
})

test('renderAnomalies flags blank, tiny and size jumps, not normal renders', () => {
  assert.match(renderAnomalies(canvas(300, 100)).join(), /blank render/)
  assert.match(renderAnomalies(canvas(10, 100)).join(), /tiny render/)
  assert.deepEqual(renderAnomalies(panelWithContent(20)), [])
  assert.match(renderAnomalies(panelWithContent(20), canvas(1000, 600)).join(), /size jump/)
})

test('a padded panel is found and not flagged; content on the border is flagged', () => {
  const padded = panelWithContent(20)
  assert.equal(findPanels(padded).length, 1)
  assert.deepEqual(edgeTightPanels(padded), [])
  const tight = panelWithContent(0)
  const flags = edgeTightPanels(tight)
  assert.equal(flags.length, 1)
  assert.match(flags[0].text, /edge-tight panel/)
  assert.equal(flags[0].margins.left, 0)
})

test('full-width separators inside a panel do not count as content touching the border', () => {
  const img = panelWithContent(20)
  rect(img, 101, 100, 218, 1, [70, 70, 70])
  assert.deepEqual(edgeTightPanels(img), [])
})

test('compareDirs + writeReport: statuses, contact sheet and pass/fail', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vis-'))
  const base = path.join(tmp, 'base')
  const cur = path.join(tmp, 'cur')
  fs.mkdirSync(base); fs.mkdirSync(cur)
  const w = (dir, name, img) => fs.writeFileSync(path.join(dir, name), encodePng(img))
  w(base, 'same.light.png', panelWithContent(20)); w(cur, 'same.light.png', panelWithContent(20))
  let s = summarize(compareDirs(cur, base))
  assert.equal(s.pass, true)
  w(base, 'pop.dark.png', panelWithContent(20)); w(cur, 'pop.dark.png', panelWithContent(0))
  w(cur, 'blank.dark.png', canvas(300, 100))
  w(base, 'gone.light.png', panelWithContent(20))
  const entries = compareDirs(cur, base)
  s = writeReport(entries, { currentDir: cur, baselineDir: base, outDir: path.join(tmp, 'out'), title: 't' })
  assert.equal(s.pass, false)
  const by = Object.fromEntries(entries.map((e) => [e.name, e]))
  assert.equal(by['pop.dark.png'].status, 'changed')
  assert.equal(by['pop.dark.png'].newEdgeTight, true)
  assert.equal(by['blank.dark.png'].status, 'new')
  assert.match(by['blank.dark.png'].anomalies.join(), /blank/)
  assert.equal(by['gone.light.png'].status, 'removed')
  const html = fs.readFileSync(path.join(tmp, 'out', 'index.html'), 'utf8')
  assert.match(html, /img\/pop\.dark\.diff\.png/)
  assert.ok(fs.existsSync(path.join(tmp, 'out', 'report.json')))
  fs.rmSync(tmp, { recursive: true, force: true })
})

test('a larger tolerance turns a small change into a minor one', () => {
  const a = panelWithContent(20)
  const b = panelWithContent(20)
  rect(b, 300, 20, 10, 10, [255, 255, 255]) // 100 px of 80000 = 0.125%
  assert.equal(compareImages(a, b).changed, true)
  assert.equal(compareImages(a, b, { minChangedRatio: 0.003 }).changed, false)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vis-'))
  fs.mkdirSync(path.join(tmp, 'b')); fs.mkdirSync(path.join(tmp, 'c'))
  fs.writeFileSync(path.join(tmp, 'b', 'x.png'), encodePng(a))
  fs.writeFileSync(path.join(tmp, 'c', 'x.png'), encodePng(b))
  const s = summarize(compareDirs(path.join(tmp, 'c'), path.join(tmp, 'b'), { minChangedRatio: 0.003 }))
  assert.equal(s.pass, true)
  assert.equal(s.minor, 1)
  fs.rmSync(tmp, { recursive: true, force: true })
})

test('an empty baseline means every render is new (needs an accept)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vis-'))
  fs.writeFileSync(path.join(tmp, 'a.png'), encodePng(panelWithContent(20)))
  const s = summarize(compareDirs(tmp, path.join(tmp, 'missing')))
  assert.equal(s.new, 1)
  assert.equal(s.pass, false)
  fs.rmSync(tmp, { recursive: true, force: true })
})
