#!/usr/bin/env node
// visual-diff.mjs --current <dir> --baseline <dir> --out <dir> [--title <text>] [--tolerance <ratio>]
//
// Compares every PNG in --current with the same file name in --baseline and writes:
//   <out>/report.json   per image: status (unchanged|changed|new|removed), diff pixels,
//                        anomalies (blank, tiny, size jump), edge-tight panels (no inner padding)
//   <out>/index.html    contact sheet: problems first, then before / after / diff per changed image
//   <out>/img/          copies of the images the sheet shows
// --tolerance: share of an image's pixels that may differ before it counts as changed (default
// 0.0002; the nightly automation uses a larger one). Smaller differences are listed as "minor".
// Prints one summary line: VISUAL total=.. unchanged=.. changed=.. new=.. removed=.. anomalies=..
// edge_tight_new=..
// Exit 0: nothing changed, no anomaly, no new edge-tight panel. Exit 1: something to look at.
// Exit 2: usage or unreadable input.
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { decodePng, encodePng } from './png.mjs'
import { compareImages, edgeTightPanels, renderAnomalies } from './analysis.mjs'

export function listPngs(dir) {
  if (!dir || !fs.existsSync(dir)) return []
  return fs.readdirSync(dir).filter((f) => f.endsWith('.png')).sort()
}

const read = (file) => decodePng(fs.readFileSync(file))

/** Pure comparison of two directories; returns the report entries (no files written). */
export function compareDirs(currentDir, baselineDir, opts = {}) {
  const cur = listPngs(currentDir)
  const base = listPngs(baselineDir)
  const names = [...new Set([...cur, ...base])].sort()
  const entries = []
  for (const name of names) {
    const e = { name, status: 'unchanged', anomalies: [], edgeTight: [], baseEdgeTight: 0 }
    const hasCur = cur.includes(name)
    const hasBase = base.includes(name)
    let ci = null
    let bi = null
    try {
      if (hasCur) ci = read(path.join(currentDir, name))
    } catch (err) {
      e.anomalies.push(`unreadable render: ${err.message}`)
    }
    try {
      if (hasBase) bi = read(path.join(baselineDir, name))
    } catch {
      bi = null
    }
    if (!hasCur) e.status = 'removed'
    else if (!hasBase) e.status = 'new'
    if (ci) {
      e.size = `${ci.width}x${ci.height}`
      e.anomalies.push(...renderAnomalies(ci, bi, opts))
      e.edgeTight = edgeTightPanels(ci, opts).map((p) => p.text)
    }
    if (bi) {
      e.baseSize = `${bi.width}x${bi.height}`
      e.baseEdgeTight = edgeTightPanels(bi, opts).length
    }
    if (ci && bi) {
      const d = compareImages(bi, ci, opts)
      e.diffPixels = d.diffPixels
      e.diffRatio = d.diffRatio
      if (d.changed) e.status = 'changed'
      e._diffImage = d.diffImage
    }
    e.newEdgeTight = e.edgeTight.length > e.baseEdgeTight
    entries.push(e)
  }
  return entries
}

export function summarize(entries) {
  const count = (s) => entries.filter((e) => e.status === s).length
  const s = {
    total: entries.length,
    unchanged: count('unchanged'),
    changed: count('changed'),
    new: count('new'),
    removed: count('removed'),
    minor: entries.filter((e) => e.status === 'unchanged' && e.diffPixels > 0).length,
    anomalies: entries.filter((e) => e.anomalies.length).length,
    edge_tight_new: entries.filter((e) => e.newEdgeTight).length
  }
  s.pass = s.changed + s.new + s.removed + s.anomalies + s.edge_tight_new === 0 && s.total > 0
  return s
}

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

function sheet(entries, summary, title) {
  const card = (e) => {
    const imgs = []
    if (e.status !== 'new' && e.baseImg) imgs.push(['before (baseline)', e.baseImg])
    if (e.curImg) imgs.push([e.status === 'new' ? 'new' : 'after', e.curImg])
    if (e.diffImg) imgs.push(['diff (red = changed, magenta = only in one size)', e.diffImg])
    const notes = [
      ...e.anomalies.map((a) => `<li class="bad">${esc(a)}</li>`),
      ...e.edgeTight.map((a) => `<li class="${e.newEdgeTight ? 'bad' : 'warn'}">${esc(a)}${e.newEdgeTight ? '' : ' (also in baseline)'}</li>`)
    ].join('')
    const stats = e.diffPixels != null ? ` · ${e.diffPixels} px differ (${(e.diffRatio * 100).toFixed(3)}%)` : ''
    const size = e.baseSize && e.size && e.baseSize !== e.size ? ` · size ${e.baseSize} → ${e.size}` : e.size ? ` · ${e.size}` : ''
    return `<section class="card ${e.status}" id="${esc(e.name)}">
<h3><span class="tag">${e.status}</span> ${esc(e.name.replace(/\.png$/, ''))}<small>${esc(stats + size)}</small></h3>
${notes ? `<ul>${notes}</ul>` : ''}
<div class="row">${imgs.map(([l, src]) => `<figure><figcaption>${esc(l)}</figcaption><a href="${esc(src)}"><img src="${esc(src)}" alt="${esc(l)}"></a></figure>`).join('')}</div>
</section>`
  }
  const problems = entries.filter((e) => e.status !== 'unchanged' || e.anomalies.length || e.newEdgeTight)
  const fine = entries.filter((e) => !problems.includes(e))
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Visual gate</title>
<style>
:root{--bg:#fff;--fg:#1a1a1a;--muted:#666;--line:#ddd;--card:#f7f7f7;--bad:#b3261e;--warn:#8a5a00;--ok:#1b6e3a}
@media (prefers-color-scheme: dark){:root{--bg:#121212;--fg:#eee;--muted:#aaa;--line:#333;--card:#1c1c1c;--bad:#ff8a80;--warn:#ffcc66;--ok:#81c995}}
body{background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,sans-serif;margin:0;padding:16px}
h1{font-size:20px;margin:0 0 4px}.meta{color:var(--muted);margin:0 0 16px}
.sum span{display:inline-block;margin-right:14px}.sum b.bad{color:var(--bad)}.sum b.ok{color:var(--ok)}
.card{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:12px;margin:12px 0}
.card h3{font-size:14px;margin:0 0 8px;word-break:break-all}.card small{color:var(--muted);font-weight:normal}
.tag{font-size:11px;text-transform:uppercase;border:1px solid var(--line);border-radius:4px;padding:1px 5px;margin-right:6px}
.changed .tag,.removed .tag{color:var(--bad)}.new .tag{color:var(--warn)}
li.bad{color:var(--bad)}li.warn{color:var(--warn)}
.row{display:flex;gap:10px;flex-wrap:wrap}figure{margin:0;flex:1 1 300px;min-width:0}
figcaption{color:var(--muted);font-size:12px}img{max-width:100%;border:1px solid var(--line);background:repeating-conic-gradient(#8882 0 25%,transparent 0 50%) 0 0/16px 16px}
details{margin-top:16px}
</style></head><body>
<h1>${esc(title)}</h1>
<p class="meta">Generated ${esc(new Date().toISOString())}</p>
<p class="sum">${Object.entries(summary).map(([k, v]) => `<span>${esc(k)}: <b class="${k === 'pass' ? (v ? 'ok' : 'bad') : ''}">${esc(v)}</b></span>`).join('')}</p>
${problems.length ? `<h2>Needs a look (${problems.length})</h2>${problems.map(card).join('\n')}` : '<p>No visual change.</p>'}
<details><summary>Unchanged (${fine.length})</summary>${fine.map(card).join('\n')}</details>
</body></html>
`
}

export function writeReport(entries, { currentDir, baselineDir, outDir, title }) {
  const img = path.join(outDir, 'img')
  fs.rmSync(outDir, { recursive: true, force: true })
  fs.mkdirSync(img, { recursive: true })
  for (const e of entries) {
    const stem = e.name.replace(/\.png$/, '')
    if (fs.existsSync(path.join(currentDir, e.name))) {
      fs.copyFileSync(path.join(currentDir, e.name), path.join(img, `${stem}.cur.png`))
      e.curImg = `img/${stem}.cur.png`
    }
    if (baselineDir && fs.existsSync(path.join(baselineDir, e.name))) {
      fs.copyFileSync(path.join(baselineDir, e.name), path.join(img, `${stem}.base.png`))
      e.baseImg = `img/${stem}.base.png`
    }
    if (e._diffImage && e.status === 'changed') {
      fs.writeFileSync(path.join(img, `${stem}.diff.png`), encodePng(e._diffImage))
      e.diffImg = `img/${stem}.diff.png`
    }
    delete e._diffImage
  }
  const summary = summarize(entries)
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify({ summary, entries }, null, 1))
  fs.writeFileSync(path.join(outDir, 'index.html'), sheet(entries, summary, title))
  return summary
}

function main() {
  const { values } = parseArgs({
    options: {
      current: { type: 'string' },
      baseline: { type: 'string' },
      out: { type: 'string' },
      title: { type: 'string', default: 'Visual gate' },
      tolerance: { type: 'string' }
    }
  })
  if (!values.current || !values.out) {
    console.error('usage: visual-diff.mjs --current <dir> --baseline <dir> --out <dir> [--title <text>]')
    process.exit(2)
  }
  if (!listPngs(values.current).length) {
    console.error(`no PNGs in ${values.current}`)
    process.exit(2)
  }
  const opts = {}
  if (values.tolerance) {
    const t = Number(values.tolerance)
    if (!(t >= 0 && t < 1)) {
      console.error(`bad --tolerance ${values.tolerance}`)
      process.exit(2)
    }
    opts.minChangedRatio = t
  }
  const entries = compareDirs(values.current, values.baseline, opts)
  const s = writeReport(entries, {
    currentDir: values.current,
    baselineDir: values.baseline,
    outDir: values.out,
    title: values.title
  })
  for (const e of entries) {
    if (e.status !== 'unchanged' || e.anomalies.length || e.newEdgeTight) {
      const why = [...e.anomalies, ...(e.newEdgeTight ? e.edgeTight : [])].join('; ')
      console.log(`  ${e.status.toUpperCase()} ${e.name}${e.diffPixels != null ? ` (${e.diffPixels} px)` : ''}${why ? ` — ${why}` : ''}`)
    }
  }
  const { pass, ...rest } = s
  console.log(`TOLERANCE=${opts.minChangedRatio ?? 0.0002}`)
  console.log(`VISUAL ${Object.entries(rest).map(([k, v]) => `${k}=${v}`).join(' ')} result=${pass ? 'pass' : 'fail'}`)
  console.log(`CONTACT_SHEET=${path.resolve(values.out, 'index.html')}`)
  process.exit(pass ? 0 : 1)
}

if (import.meta.url === `file://${process.argv[1]}`) main()
