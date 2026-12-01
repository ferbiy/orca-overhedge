// Image checks for the release gate's visual step: pixel diff against a baseline, blank / size
// anomalies, and bordered panels whose content touches the border (no inner padding).
// All functions take RGBA images {width, height, data} as returned by png.mjs.

export const DEFAULTS = {
  // A pixel differs when any channel differs by more than this (0-255).
  pixelThreshold: 32,
  // An image "changed" when more pixels than max(minChangedPixels, minChangedRatio * area) differ.
  minChangedPixels: 8,
  minChangedRatio: 0.0002,
  // Blank: this share of pixels is within blankTolerance of the dominant colour.
  blankShare: 0.997,
  blankTolerance: 12,
  // Smallest plausible fixture render (device pixels).
  minSide: 16,
  // A size change by more than this factor (area) is an anomaly, not just a change.
  areaFactor: 2,
  // Panels: border lines at least this long; panels at least this big; content closer to the
  // border than this is "edge-tight".
  minLine: 48,
  minPanelW: 100,
  minPanelH: 48,
  minPadding: 3
}

const at = (img, x, y) => (y * img.width + x) * 4

function maxDelta(a, i, b, j) {
  return Math.max(
    Math.abs(a[i] - b[j]),
    Math.abs(a[i + 1] - b[j + 1]),
    Math.abs(a[i + 2] - b[j + 2]),
    Math.abs(a[i + 3] - b[j + 3])
  )
}

/**
 * Pixel diff on the union of both sizes, top-left aligned: baseline dimmed to grey, differing
 * pixels red, area only one image covers magenta. A different size is always a change.
 */
export function compareImages(base, cur, opts = {}) {
  const o = { ...DEFAULTS, ...opts }
  const sizeChanged = base.width !== cur.width || base.height !== cur.height
  const w = Math.max(base.width, cur.width)
  const h = Math.max(base.height, cur.height)
  const diff = new Uint8Array(w * h * 4)
  let count = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = (y * w + x) * 4
      const inBase = x < base.width && y < base.height
      const inCur = x < cur.width && y < cur.height
      if (!inBase || !inCur) {
        count++
        diff[d] = 220; diff[d + 1] = 0; diff[d + 2] = 220; diff[d + 3] = 255
        continue
      }
      const i = at(base, x, y)
      const j = at(cur, x, y)
      if (maxDelta(base.data, i, cur.data, j) > o.pixelThreshold) {
        count++
        diff[d] = 255; diff[d + 1] = 0; diff[d + 2] = 0; diff[d + 3] = 255
      } else {
        const g = Math.round((base.data[i] * 0.3 + base.data[i + 1] * 0.59 + base.data[i + 2] * 0.11) * 0.35 + 140)
        diff[d] = diff[d + 1] = diff[d + 2] = g; diff[d + 3] = 255
      }
    }
  }
  const n = w * h
  const limit = Math.max(o.minChangedPixels, Math.ceil(o.minChangedRatio * n))
  return {
    sizeChanged,
    changed: sizeChanged || count > limit,
    diffPixels: count,
    diffRatio: count / n,
    diffImage: { width: w, height: h, data: diff }
  }
}

/** Most common colour (quantised to 4 bits/channel) of the given pixel offsets. */
function dominant(img, offsets) {
  const counts = new Map()
  let best = null
  let bestN = -1
  for (const i of offsets) {
    const d = img.data
    const k = ((d[i] >> 4) << 12) | ((d[i + 1] >> 4) << 8) | ((d[i + 2] >> 4) << 4) | (d[i + 3] >> 4)
    const n = (counts.get(k)?.n ?? 0) + 1
    counts.set(k, { n, i: counts.get(k)?.i ?? i })
    if (n > bestN) { bestN = n; best = counts.get(k).i }
  }
  return best
}

function* allOffsets(img) {
  for (let i = 0; i < img.width * img.height * 4; i += 4) yield i
}

/** Anomalies that mean "this render is broken", independent of the baseline. */
export function renderAnomalies(img, base, opts = {}) {
  const o = { ...DEFAULTS, ...opts }
  const out = []
  if (img.width < o.minSide || img.height < o.minSide) {
    out.push(`tiny render ${img.width}x${img.height}`)
  }
  const dom = dominant(img, allOffsets(img))
  let same = 0
  for (const i of allOffsets(img)) if (maxDelta(img.data, i, img.data, dom) <= o.blankTolerance) same++
  const share = same / (img.width * img.height)
  if (share >= o.blankShare) out.push(`blank render (${(share * 100).toFixed(2)}% one colour)`)
  if (base) {
    const ratio = (img.width * img.height) / (base.width * base.height)
    if (ratio > o.areaFactor || ratio < 1 / o.areaFactor) {
      out.push(`size jump ${base.width}x${base.height} -> ${img.width}x${img.height}`)
    }
  }
  return out
}

const close = (img, i, j, tol) => maxDelta(img.data, i, img.data, j) <= tol

/**
 * Horizontal border lines: runs of one colour (>= minLine long, <= 3 px thick) whose rows above
 * and below are a different colour along most of the run.
 */
export function horizontalLines(img, opts = {}) {
  const o = { ...DEFAULTS, ...opts }
  const tol = 10
  const lines = []
  for (let y = 1; y < img.height - 1; y++) {
    let x = 0
    while (x < img.width) {
      const start = x
      const ref = at(img, x, y)
      while (x + 1 < img.width && close(img, at(img, x + 1, y), ref, tol)) x++
      const end = x
      x++
      if (end - start + 1 < o.minLine) continue
      const samples = []
      for (let k = 0; k < 12; k++) samples.push(start + Math.round(((end - start) * (k + 0.5)) / 12))
      const rowSame = (yy) => samples.filter((sx) => close(img, at(img, sx, yy), ref, tol)).length
      if (rowSame(y - 1) > samples.length * 0.2) continue // not the first row of the line
      let t = 1
      while (y + t < img.height && t <= 3 && rowSame(y + t) >= samples.length * 0.9) t++
      if (t > 3 || y + t >= img.height) continue
      if (rowSame(y + t) > samples.length * 0.2) continue // a filled area, not a line
      lines.push({ y, t, x0: start, x1: end, ref })
    }
  }
  return lines
}

function verticalEdge(img, x, y0, y1, ref, tol) {
  let hit = 0
  for (let y = y0; y <= y1; y++) if (close(img, at(img, x, y), ref, tol)) hit++
  return hit >= (y1 - y0 + 1) * 0.97
}

/** Bordered rectangles: a top and a bottom line of the same colour joined by two vertical edges. */
export function findPanels(img, opts = {}) {
  const o = { ...DEFAULTS, ...opts }
  const tol = 10
  const lines = horizontalLines(img, o)
  const panels = []
  for (const top of lines) {
    const bottom = lines.find(
      (b) =>
        b.y - top.y >= o.minPanelH &&
        Math.abs(b.x0 - top.x0) <= 3 &&
        Math.abs(b.x1 - top.x1) <= 3 &&
        close(img, b.ref, top.ref, tol)
    )
    if (!bottom) continue
    const ym0 = top.y + top.t + 24
    const ym1 = bottom.y - 24
    if (ym1 <= ym0) continue
    // Rounded corners shorten the horizontal run; the vertical edge sits up to 24 px outside it.
    let xl = -1
    for (let x = top.x0; x >= Math.max(0, top.x0 - 24); x--) {
      if (verticalEdge(img, x, ym0, ym1, top.ref, tol)) { xl = x; break }
    }
    let xr = -1
    for (let x = top.x1; x <= Math.min(img.width - 1, top.x1 + 24); x++) {
      if (verticalEdge(img, x, ym0, ym1, top.ref, tol)) { xr = x; break }
    }
    if (xl < 0 || xr < 0 || xr - xl < o.minPanelW) continue
    // Two stacked cards are not one panel: no line of the same span may sit between top and bottom.
    const nested = lines.some(
      (l) =>
        l.y > top.y + top.t &&
        l.y < bottom.y &&
        Math.abs(l.x0 - top.x0) <= 3 &&
        Math.abs(l.x1 - top.x1) <= 3 &&
        close(img, l.ref, top.ref, tol)
    )
    if (nested) continue
    if (panels.some((p) => p.x0 === xl && p.y0 === top.y)) continue
    panels.push({ x0: xl, y0: top.y, x1: xr, y1: bottom.y + bottom.t - 1, border: top.t })
  }
  return panels
}

/**
 * Inner margins of a panel's content. Ignores the corner squares (anti-aliased rounded corners)
 * and rows / columns that are mostly content (separators, header bands, a nested border such as a
 * focus ring).
 */
export function panelPadding(img, p) {
  const tol = 24
  const b = p.border
  // Thickness of the vertical edges can exceed the horizontal one by a pixel (anti-aliasing).
  const ix0 = p.x0 + b + 1
  const iy0 = p.y0 + b
  const ix1 = p.x1 - b - 1
  const iy1 = p.y1 - b
  if (ix1 - ix0 < 8 || iy1 - iy0 < 8) return null
  const offs = []
  for (let y = iy0; y <= iy1; y += 2) for (let x = ix0; x <= ix1; x += 2) offs.push(at(img, x, y))
  const bg = dominant(img, offs)
  const corner = 16
  const w = ix1 - ix0 + 1
  const h = iy1 - iy0 + 1
  const rowHits = new Array(h).fill(0)
  const colHits = new Array(w).fill(0)
  const mask = new Uint8Array(w * h)
  for (let y = iy0; y <= iy1; y++) {
    for (let x = ix0; x <= ix1; x++) {
      const inCorner = (x - ix0 < corner || ix1 - x < corner) && (y - iy0 < corner || iy1 - y < corner)
      if (inCorner) continue
      if (!close(img, at(img, x, y), bg, tol)) {
        mask[(y - iy0) * w + (x - ix0)] = 1
        rowHits[y - iy0]++
        colHits[x - ix0]++
      }
    }
  }
  let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1
  for (let y = 0; y < h; y++) {
    if (rowHits[y] >= w * 0.6) continue
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x] || colHits[x] >= h * 0.6) continue
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  if (maxX < 0) return null
  return { left: minX, top: minY, right: w - 1 - maxX, bottom: h - 1 - maxY }
}

/** Panels whose content comes closer than minPadding to the border on some side. */
export function edgeTightPanels(img, opts = {}) {
  const o = { ...DEFAULTS, ...opts }
  const out = []
  for (const p of findPanels(img, o)) {
    const m = panelPadding(img, p)
    if (!m) continue
    const min = Math.min(m.left, m.top, m.right, m.bottom)
    if (min < o.minPadding) {
      out.push({
        ...p,
        margins: m,
        text: `edge-tight panel at ${p.x0},${p.y0} ${p.x1 - p.x0 + 1}x${p.y1 - p.y0 + 1} (inner margins l${m.left} t${m.top} r${m.right} b${m.bottom} px)`
      })
    }
  }
  return out
}
