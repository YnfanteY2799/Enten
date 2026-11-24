/**
 * Easter-egg helpers for <AsciiSharks />: the Kagurabachi blade list, kanji bitmaps → fish targets / ink cells,
 * and the themed border effects drawn in ASCII tiles around the screen edges while a blade's kanji is formed.
 * Pure functions: everything is written into plain typed arrays that the component's cell pass reads.
 * Blade names, kanji and motifs: see study/kagurabachi-blades.md (Kagurabachi Wiki / Kagurabachi Archive).
 */
import { KANJI_SANS, KANJI_SERIF, KANJI_SIZE } from './kanjiBitmaps'

type RGB = readonly [number, number, number]

export type BladeId = 'enten' | 'kuregumo' | 'magatsumi' | 'kumeyuri' | 'tobimune' | 'koyoi' | 'rokuhira'
export interface Blade {
  id: BladeId
  kanji: string
  name: string
  /** short line under the name */
  note: string
  /** colour of the faint ink under the fish and of the caption */
  ink: RGB
}
/** The enchanted blades (妖刀) of Kagurabachi, in the order the egg cycles through them. */
export const BLADES: Blade[] = [
  { id: 'enten', kanji: '淵天', name: 'Enten', note: 'the seventh blade · goldfish: Kuro, Aka, Nishiki', ink: [214, 52, 46] },
  { id: 'kuregumo', kanji: '刳雲', name: 'Kuregumo · Cloud Gouger', note: 'lightning, ice and mist: Mei, Yui, Kou', ink: [150, 196, 255] },
  { id: 'magatsumi', kanji: '勾罪', name: 'Magatsumi · Shinuchi', note: 'spider, insects and Malediction flowers', ink: [196, 40, 70] },
  { id: 'kumeyuri', kanji: '酌揺', name: 'Kumeyuri', note: 'Banquet hallucinations and Play', ink: [190, 120, 236] },
  { id: 'tobimune', kanji: '飛宗', name: 'Tobimune', note: 'Crow feathers, Owl eyes, Suzaku flames', ink: [240, 150, 50] },
  { id: 'koyoi', kanji: '枯夜', name: 'Koyoi', note: 'the prototype tanto · lilies and mimosa', ink: [226, 222, 250] },
]

/**
 * 六平 Rokuhira: the family name of the swordsmith Kunishige Rokuhira (六平国重), who forged the blades, and his son
 * Chihiro (六平千鉱). Not a blade: the kanji egg's ending, after a minute of idle.
 */
export const ROKUHIRA: Blade = { id: 'rokuhira', kanji: '六平', name: 'Rokuhira', note: 'Kunishige and Chihiro Rokuhira, the swordsmiths', ink: [255, 156, 72] }

export function resolveBlades(list?: readonly string[]): Blade[] {
  if (!list?.length) return BLADES
  const want = list.map((s) => s.toLowerCase())
  const out = BLADES.filter((b) => want.some((w) => w === b.id || w === b.kanji || b.name.toLowerCase().includes(w)))
  return out.length ? out : BLADES
}

// ---------------------------------------------------------------- kanji bitmaps

const bmCache = new Map<string, Uint8Array>()
/** 64×64 bitmap (1 = ink) of a kanji; serif = the brush-like Mincho used by the Enten finale */
export function kanjiBitmap(ch: string, serif = false): Uint8Array {
  const key = (serif ? 's' : 'g') + ch
  let bm = bmCache.get(key)
  if (bm) return bm
  const src = (serif ? KANJI_SERIF : KANJI_SANS)[ch] ?? KANJI_SANS[ch] ?? KANJI_SERIF[ch]
  bm = new Uint8Array(KANJI_SIZE * KANJI_SIZE)
  if (src) {
    const bin = atob(src)
    for (let i = 0; i < bm.length; i++) bm[i] = (bin.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1
  }
  bmCache.set(key, bm)
  return bm
}

export interface KanjiTarget {
  x: number
  y: number
  /** stroke direction (radians), so a fish lies along the stroke */
  th: number
}

/**
 * Exactly n fish targets spread evenly over the strokes of `chars` stacked vertically, each char `size` px square,
 * the column's top-left at (x0, y0). Centre-of-stroke points first, then a Poisson-style spacing, then farthest-point fill.
 */
export function kanjiTargets(chars: string, n: number, x0: number, y0: number, size: number, seed = 1): { pts: KanjiTarget[]; spacing: number } {
  const N = KANJI_SIZE
  const k = size / N
  type C = { x: number; y: number; d: number; th: number }
  const cands: C[] = []
  ;[...chars].forEach((ch, ci) => {
    const bm = kanjiBitmap(ch)
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= N || y >= N ? 0 : bm[y * N + x])
    // distance to the nearest background pixel (small, so a 4-step check is enough)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        if (!at(x, y)) continue
        let d = 1
        while (d < 6 && at(x + d, y) && at(x - d, y) && at(x, y + d) && at(x, y - d)) d++
        // stroke direction from the local structure tensor of the bitmap's gradient
        let sxx = 0
        let syy = 0
        let sxy = 0
        for (let yy = -3; yy <= 3; yy++)
          for (let xx = -3; xx <= 3; xx++) {
            const gx = at(x + xx + 1, y + yy) - at(x + xx - 1, y + yy)
            const gy = at(x + xx, y + yy + 1) - at(x + xx, y + yy - 1)
            sxx += gx * gx
            syy += gy * gy
            sxy += gx * gy
          }
        // dominant gradient angle; the stroke runs across it
        const g = 0.5 * Math.atan2(2 * sxy, sxx - syy)
        cands.push({ x: x0 + (x + 0.5) * k, y: y0 + ci * size + (y + 0.5) * k, d, th: g + Math.PI / 2 })
      }
  })
  let s = seed >>> 0
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
  // centre-of-stroke first, shuffled within each depth
  cands.forEach((c) => (c.d += rnd() * 0.9))
  cands.sort((a, b) => b.d - a.d)
  const pick = (minD: number) => {
    const cell = minD
    const grid = new Map<number, C[]>()
    const out: C[] = []
    for (const c of cands) {
      const gx = Math.floor(c.x / cell)
      const gy = Math.floor(c.y / cell)
      let ok = true
      for (let yy = -1; yy <= 1 && ok; yy++)
        for (let xx = -1; xx <= 1 && ok; xx++) {
          const l = grid.get((gx + xx) * 73856093 ^ (gy + yy) * 19349663)
          if (l) for (const o of l) if ((o.x - c.x) ** 2 + (o.y - c.y) ** 2 < minD * minD) { ok = false; break }
        }
      if (!ok) continue
      out.push(c)
      const key = gx * 73856093 ^ gy * 19349663
      const l = grid.get(key)
      if (l) l.push(c)
      else grid.set(key, [c])
    }
    return out
  }
  let lo = k * 0.5
  let hi = size * 0.25
  let best = pick(hi)
  for (let it = 0; it < 16; it++) {
    const mid = (lo + hi) / 2
    const r = pick(mid)
    if (r.length > n) lo = mid
    else {
      hi = mid
      best = r
    }
  }
  const spacing = hi
  // fill up to exactly n with farthest-point picks
  const chosen = best.slice(0, n)
  if (chosen.length < n && cands.length) {
    const dmin = cands.map((c) => Math.min(...chosen.map((o) => (o.x - c.x) ** 2 + (o.y - c.y) ** 2), 1e12))
    while (chosen.length < n) {
      let bi = 0
      for (let i = 1; i < cands.length; i++) if (dmin[i] > dmin[bi]) bi = i
      const c = cands[bi]
      chosen.push(c)
      for (let i = 0; i < cands.length; i++) dmin[i] = Math.min(dmin[i], (cands[i].x - c.x) ** 2 + (cands[i].y - c.y) ** 2)
    }
  }
  return { pts: chosen.map((c) => ({ x: c.x, y: c.y, th: c.th })), spacing }
}

/**
 * Rasterise kanji onto the cell grid: per cell a 4-bit mask of which quarter-cells are ink (2×2 samples),
 * written into `mask` (0 = none). Returns nothing; `colour` gets `colourId` for every touched cell.
 */
export function inkCells(
  chars: string, serif: boolean, x0: number, y0: number, size: number, gap: number,
  cols: number, rows: number, cw: number, ch: number,
  mask: Uint8Array, colour: Uint8Array | null, colourId: number, order: Float32Array | null, orderBase: number, orderSpan: number,
) {
  const N = KANJI_SIZE
  const list = [...chars]
  const total = list.length * size + (list.length - 1) * gap
  const c0 = Math.max(0, Math.floor(x0 / cw))
  const c1 = Math.min(cols - 1, Math.ceil((x0 + size) / cw))
  const r0 = Math.max(0, Math.floor(y0 / ch))
  const r1 = Math.min(rows - 1, Math.ceil((y0 + total) / ch))
  list.forEach((chr, ci) => {
    const bm = kanjiBitmap(chr, serif)
    const top = y0 + ci * (size + gap)
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        let m = 0
        for (let q = 0; q < 4; q++) {
          const px = (c + 0.25 + 0.5 * (q & 1)) * cw
          const py = (r + 0.25 + 0.5 * (q >> 1)) * ch
          const bx = Math.floor(((px - x0) / size) * N)
          const by = Math.floor(((py - top) / size) * N)
          if (bx >= 0 && by >= 0 && bx < N && by < N && bm[by * N + bx]) m |= 1 << q
        }
        if (!m) continue
        const i = r * cols + c
        mask[i] |= m
        if (colour) colour[i] = colourId
        // brush order: down the column, stroke by stroke-ish (a little noise so the edge is ragged)
        if (order) {
          const v = ((r * ch + ch / 2 - y0) / total)
          const h = Math.sin(i * 12.9898) * 43758.5453
          order[i] = orderBase + orderSpan * Math.min(1, Math.max(0, v + (h - Math.floor(h) - 0.5) * 0.06))
        }
      }
  })
}

// ---------------------------------------------------------------- border effects

/** ink colours the border effects use (appended to the component's glyph atlas) */
export const FX_INKS = [
  'rgb(232,72,58)', // 0 goldfish red
  'rgb(120,20,26)', // 1 dark red ink
  'rgb(240,236,226)', // 2 pale white
  'rgb(150,200,255)', // 3 lightning blue
  'rgb(225,240,255)', // 4 lightning white
  'rgb(150,214,232)', // 5 ice
  'rgb(130,150,170)', // 6 mist
  'rgb(176,160,196)', // 7 web lavender
  'rgb(255,58,58)', // 8 spider eye red
  'rgb(236,96,120)', // 9 flower pink
  'rgb(200,120,240)', // 10 purple
  'rgb(240,90,190)', // 11 magenta
  'rgb(246,204,92)', // 12 gold
  'rgb(90,210,200)', // 13 teal
  'rgb(160,160,176)', // 14 feather grey
  'rgb(255,190,60)', // 15 owl amber
  'rgb(255,130,40)', // 16 flame orange
  'rgb(255,226,120)', // 17 flame yellow
  'rgb(176,196,255)', // 18 star blue
  'rgb(250,226,70)', // 19 mimosa yellow
  'rgb(170,220,255)', // 20 water drop
  'rgb(255,120,40)', // 21 ember
  'rgb(255,238,176)', // 22 spark
  'rgb(140,162,190)', // 23 steel
  'rgb(22,20,18)', // 24 lacquer black
  'rgb(214,182,104)', // 25 dull gold
  'rgb(252,252,255)', // 26 bright white (Enten's tsuka diamonds, hamon)
  'rgb(92,96,106)', // 27 dark pewter
  'rgb(176,182,194)', // 28 silver
] as const
/** extra glyphs the effects need in the atlas */
export const FX_CHARS = 'UCDn^v<>/\\|-~*+x·.,:o@%#=\'`"(){}sSXWMmw[]_&8'

export interface FxBuf {
  cols: number
  rows: number
  /** packed tile colour (r | g << 8 | b << 16), or -1 for none */
  tile: Int32Array
  ch: string[]
  ink: Uint8Array
  a: Float32Array
  touched: number[]
}
export function makeFxBuf(cols: number, rows: number): FxBuf {
  const n = cols * rows
  return { cols, rows, tile: new Int32Array(n).fill(-1), ch: new Array<string>(n).fill(''), ink: new Uint8Array(n), a: new Float32Array(n), touched: [] }
}
export function clearFx(b: FxBuf) {
  for (const i of b.touched) {
    b.tile[i] = -1
    b.ch[i] = ''
    b.a[i] = 0
  }
  b.touched.length = 0
}

const fract = (x: number) => x - Math.floor(x)
const h1 = (n: number) => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453)
const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)
const pack = (r: number, g: number, b: number) => (Math.round(sat(r / 255) * 255) | (Math.round(sat(g / 255) * 255) << 8) | (Math.round(sat(b / 255) * 255) << 16))

/**
 * Paint one blade's border effect for this frame. k = 0..1 overall strength (fades with the kanji).
 * cw / ch = cell size in px; t = seconds.
 */
export function paintBorder(id: BladeId, b: FxBuf, cw: number, ch: number, t: number, k: number) {
  if (k <= 0.01) return
  const { cols, rows } = b
  const W = cols * cw
  const H = rows * ch
  const band = Math.max(50, Math.min(130, Math.min(W, H) * 0.11))
  const put = (c: number, r: number, g: string, ink: number, a: number, tile?: readonly [number, number, number] | null) => {
    if (c < 0 || r < 0 || c >= cols || r >= rows || a <= 0.02) return
    const i = r * cols + c
    if (b.a[i] >= a) return
    if (b.a[i] === 0 && b.tile[i] === -1) b.touched.push(i)
    b.ch[i] = g
    b.ink[i] = ink
    b.a[i] = Math.min(1, a)
    if (tile) b.tile[i] = pack(tile[0] * Math.min(1, a), tile[1] * Math.min(1, a), tile[2] * Math.min(1, a))
  }
  const putPx = (x: number, y: number, g: string, ink: number, a: number, tile?: readonly [number, number, number] | null) => put(Math.floor(x / cw), Math.floor(y / ch), g, ink, a, tile)
  /** how deep into the border band a point is: 1 at the edge, 0 at the band's inner side */
  const edgeK = (x: number, y: number) => sat(1 - Math.min(x, y, W - x, H - y) / band)
  // the band's centre line as a loop: arclength → point + tangent (clockwise)
  const m = band * 0.42
  const pw = W - 2 * m
  const ph = H - 2 * m
  const P = 2 * (pw + ph)
  const perim = (s: number) => {
    s = ((s % P) + P) % P
    if (s < pw) return { x: m + s, y: m, a: 0 }
    s -= pw
    if (s < ph) return { x: W - m, y: m + s, a: Math.PI / 2 }
    s -= ph
    if (s < pw) return { x: W - m - s, y: H - m, a: Math.PI }
    s -= pw
    return { x: m, y: H - m - s, a: -Math.PI / 2 }
  }
  const dirGlyph = (a: number) => {
    const u = ((((a % Math.PI) + Math.PI) % Math.PI) / Math.PI) * 4
    return u < 0.5 || u >= 3.5 ? '-' : u < 1.5 ? '\\' : u < 2.5 ? '|' : '/'
  }
  /** rasterise a small shape: every cell within R px of p, in local coords (u along angle a, v across) */
  const shape = (px: number, py: number, a: number, R: number, fn: (u: number, v: number, c: number, r: number) => void) => {
    const ca = Math.cos(a)
    const sa = Math.sin(a)
    for (let r = Math.floor((py - R) / ch); r <= Math.ceil((py + R) / ch); r++)
      for (let c = Math.floor((px - R) / cw); c <= Math.ceil((px + R) / cw); c++) {
        const dx = (c + 0.5) * cw - px
        const dy = (r + 0.5) * ch - py
        fn(dx * ca + dy * sa, -dx * sa + dy * ca, c, r)
      }
  }
  const S = band / 55
  // iterate the band's cells (only those; the middle of the screen is never touched)
  const bandCells = (fn: (c: number, r: number, x: number, y: number, e: number) => void) => {
    const bc = Math.ceil(band / cw)
    const br = Math.ceil(band / ch)
    for (let r = 0; r < rows; r++) {
      const inRow = r < br || r >= rows - br
      for (let c = 0; c < cols; c++) {
        if (!inRow && c >= bc && c < cols - bc) {
          c = cols - bc - 1
          continue
        }
        const x = (c + 0.5) * cw
        const y = (r + 0.5) * ch
        const e = edgeK(x, y)
        if (e > 0) fn(c, r, x, y, e)
      }
    }
  }

  switch (id) {
    case 'enten': {
      // black (Kuro 涅), red (Aka 猩) and tri-colour (Nishiki 錦) goldfish swimming round the edge, trailing ink
      const n = 9
      const speed = 62
      bandCells((c, r, x, y, e) => {
        // faint drifting water droplets in the band (Enten manifests droplets and goldfish)
        const hh = h1(c * 7.1 + r * 13.7)
        if (hh < 0.012 * e) put(c, r, 'o', 20, 0.35 * k * (0.5 + 0.5 * Math.sin(t * 2 + hh * 50)))
        void x
        void y
      })
      for (let j = 0; j < n; j++) {
        const s = (j / n) * P + t * speed * (0.9 + 0.2 * h1(j))
        const kind = j % 3
        const p0 = perim(s)
        const wob = Math.sin(t * 1.3 + j * 2.1) * band * 0.16
        const px = p0.x + Math.cos(p0.a + Math.PI / 2) * wob
        const py = p0.y + Math.sin(p0.a + Math.PI / 2) * wob
        const a = p0.a + Math.cos(t * 1.3 + j * 2.1) * 0.3
        // a trail of ink (Kuro) or red (Aka) or colour streaks (Nishiki) behind it
        for (let d = 30 * S; d < 190 * S; d += 6) {
          const q = perim(s - d)
          const w2 = Math.sin(t * 1.3 + j * 2.1 - d * 0.02) * band * 0.16
          const fa = (1 - d / (190 * S)) * 0.7 * k
          const tile: readonly [number, number, number] = kind === 0 ? [70, 12, 16] : kind === 1 ? [120, 26, 20] : d % 18 < 6 ? [120, 30, 24] : [90, 90, 96]
          putPx(q.x + Math.cos(q.a + Math.PI / 2) * w2, q.y + Math.sin(q.a + Math.PI / 2) * w2, d % 12 < 6 ? '~' : '-', kind === 2 ? 2 : 0, fa, tile)
        }
        const flutter = Math.sin(t * 6 + j * 1.7)
        shape(px, py, a, 36 * S, (u, v, c, r) => {
          const bu = u / (17 * S)
          const bv = v / (8.5 * S)
          if (bu * bu + bv * bv < 1) {
            // body
            let tile: readonly [number, number, number] = kind === 0 ? [46, 40, 48] : kind === 1 ? [232, 70, 46] : [240, 236, 228]
            if (kind === 2) {
              const m = Math.sin(u * 0.22 / S + v * 0.31 / S + j)
              if (m > 0.25) tile = [228, 66, 44]
              else if (m < -0.55) tile = [40, 36, 42]
            }
            const eye = u > 8 * S && Math.abs(Math.abs(v) - 4.5 * S) < 2.6 * S
            put(c, r, eye ? 'o' : kind === 0 ? '%' : '@', eye ? 2 : kind === 0 ? 6 : 1, 0.95 * k, eye ? [16, 12, 14] : tile)
            return
          }
          // the fan tail, fluttering
          const tu = -u - 13 * S
          if (tu > 0 && tu < 22 * S) {
            const vv = v - flutter * tu * 0.35
            if (Math.abs(vv) < 3 * S + tu * 0.85 && Math.abs(vv) > tu * 0.25 - 2 * S) {
              const tile: readonly [number, number, number] = kind === 0 ? [34, 30, 38] : kind === 1 ? [200, 56, 44] : [210, 206, 204]
              put(c, r, Math.abs(vv) > tu * 0.6 ? (vv > 0 ? '\\' : '/') : '~', kind === 1 ? 0 : kind === 0 ? 6 : 2, (0.85 - (tu / (22 * S)) * 0.4) * k, tile)
            }
          }
        })
      }
      break
    }
    case 'kuregumo': {
      // mist drifting in the band, frost creeping in from the corners, lightning (Mei 鳴) flashing from the edges
      bandCells((c, r, x, y, e) => {
        const n = Math.sin(x * 0.012 + t * 0.6) + Math.sin(y * 0.017 - t * 0.45) + Math.sin((x + y) * 0.006 + t * 0.3)
        if (n > 1.1) put(c, r, n > 1.9 ? '~' : '-', 6, (n - 1.1) * 0.5 * e * k)
        // frost
        const cx = Math.min(x, W - x)
        const cy = Math.min(y, H - y)
        const cd = Math.hypot(cx, cy) / (band * 2.6)
        const hh = h1(c * 3.3 + r * 7.7)
        if (cd < 1 && hh < (1 - cd) * 0.42 * k) put(c, r, hh < 0.06 ? '*' : hh < 0.16 ? '+' : hh < 0.26 ? 'x' : '·', 5, (0.35 + 0.5 * (1 - cd)) * k, hh < 0.05 ? [70, 110, 130] : null)
      })
      for (let lane = 0; lane < 3; lane++) {
        const period = 1.15 + lane * 0.37
        const idx = Math.floor((t + lane * 0.5) / period)
        const age = (t + lane * 0.5) - idx * period
        if (age > 0.45) continue
        const seed = idx * 31 + lane * 7
        const s0 = h1(seed) * P
        const p0 = perim(s0)
        // start at the outer edge, crawl along and into the band
        let x = p0.x + Math.cos(p0.a - Math.PI / 2) * band * 0.4
        let y = p0.y + Math.sin(p0.a - Math.PI / 2) * band * 0.4
        const fade = Math.exp(-age * 7) * k
        let dir = p0.a + (h1(seed + 1) < 0.5 ? 0 : Math.PI)
        for (let st = 0; st < 22; st++) {
          const turn = (h1(seed + st * 3.1) - 0.5) * 1.6
          const inward = p0.a + Math.PI / 2
          const a = dir + turn + Math.sin(st) * 0.2
          const ax = Math.cos(a) * 0.75 + Math.cos(inward) * 0.25 * (st < 10 ? 1 : -0.5)
          const ay = Math.sin(a) * 0.75 + Math.sin(inward) * 0.25 * (st < 10 ? 1 : -0.5)
          x += ax * cw * 1.1
          y += ay * ch * 0.9
          putPx(x, y, dirGlyph(Math.atan2(ay, ax)), age < 0.1 ? 4 : 3, fade, age < 0.12 ? [150, 190, 255] : null)
          if (st === 9 && h1(seed + 9) < 0.7) dir += 0.9
        }
      }
      break
    }
    case 'magatsumi': {
      // Spider 蛛: cobwebs in the corners with four groups of four red eyes; Malediction 蠱: crimson flowers along the edges
      const R = band * 2.5
      const corners = [[0, 0, 0], [W, 0, Math.PI / 2], [W, H, Math.PI], [0, H, -Math.PI / 2]] as const
      bandCells((c, r, x, y) => {
        for (const [qx, qy, base] of corners) {
          const dx = x - qx
          const dy = y - qy
          const d = Math.hypot(dx, dy)
          if (d > R || d < 6) continue
          const ang = Math.atan2(dy, dx) - base
          const u = ((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
          if (u > Math.PI / 2 + 0.05) continue
          const spokes = 7
          const sp = (u / (Math.PI / 2)) * (spokes - 1)
          const near = Math.abs(sp - Math.round(sp)) * (Math.PI / 2 / (spokes - 1)) * d
          const grow = sat(k * 1.6 - d / R * 0.8)
          if (near < 5) put(c, r, dirGlyph(Math.atan2(dy, dx)), 7, 0.55 * grow)
          else {
            // sagging rings between the spokes
            const ringStep = R / 5
            const sag = Math.sin((sp - Math.floor(sp)) * Math.PI) * ringStep * 0.18
            const rr = (d + sag) / ringStep
            if (Math.abs(rr - Math.round(rr)) * ringStep < 3.2 && Math.round(rr) > 0) put(c, r, '·', 7, 0.5 * grow)
          }
        }
      })
      corners.forEach(([qx, qy, base], g) => {
        const ex = qx + Math.cos(base + Math.PI / 4) * band * 0.95
        const ey = qy + Math.sin(base + Math.PI / 4) * band * 0.95
        for (let q = 0; q < 4; q++) {
          const blink = Math.sin(t * 0.9 + g * 1.7) > 0.93 ? 0.15 : 1
          putPx(ex + ((q & 1) - 0.5) * cw * 1.6, ey + ((q >> 1) - 0.5) * ch * 1.1, 'o', 8, 0.95 * k * blink, [70, 6, 10])
        }
      })
      for (let j = 0; j < 20; j++) {
        const s = h1(j * 5.3) * P
        const p = perim(s)
        const bloom = sat(k * 1.5 - (j % 7) * 0.08) * (0.85 + 0.15 * Math.sin(t * 0.8 + j))
        if (bloom < 0.1) continue
        const off = (h1(j * 9.1) - 0.5) * band * 0.5
        const cx = p.x + Math.cos(p.a + Math.PI / 2) * off
        const cy = p.y + Math.sin(p.a + Math.PI / 2) * off
        putPx(cx, cy, '@', 1, bloom, [140, 14, 30])
        // spider-lily: thin curling petals and long stamens
        const nP = 6
        for (let q = 0; q < nP; q++) {
          const a = (q / nP) * Math.PI * 2 + t * 0.1 + j
          for (let d = 1; d <= 2; d++) putPx(cx + Math.cos(a) * cw * d * bloom * 1.1, cy + Math.sin(a) * ch * d * 0.75 * bloom, d === 1 ? '%' : dirGlyph(a), 9, bloom * (d === 1 ? 0.95 : 0.7), d === 1 ? [210, 40, 66] : null)
          putPx(cx + Math.cos(a + 0.3) * cw * 3.3 * bloom, cy + Math.sin(a + 0.3) * ch * 2.4 * bloom, '·', 9, 0.6 * bloom)
        }
      }
      break
    }
    case 'kumeyuri': {
      // Banquet 宴: a woozy, colour-shifting haze; Play 遊: sake cups and petals floating and tumbling round the edge
      bandCells((c, r, x, y, e) => {
        const n = Math.sin(x * 0.02 + t * 1.2 + Math.sin(y * 0.03 + t * 0.7) * 1.5) + Math.sin(y * 0.025 - t * 0.9 + Math.sin(x * 0.01 + t * 0.5))
        if (n > 0.95) {
          const hue = Math.floor(fract(n * 0.3 + t * 0.15 + x * 0.0015) * 4)
          put(c, r, n > 1.5 ? '~' : '-', [10, 11, 12, 13][hue], (n - 0.95) * 0.6 * e * k)
        }
      })
      const cups = 14
      for (let j = 0; j < cups; j++) {
        const s = h1(j * 2.7) * P + t * (24 + 30 * h1(j)) * (j % 2 ? 1 : -1)
        const p = perim(s)
        const bob = Math.sin(t * 1.6 + j) * band * 0.22
        const x = p.x + Math.cos(p.a + Math.PI / 2) * bob
        const y = p.y + Math.sin(p.a + Math.PI / 2) * bob
        const spin = Math.floor((t * (0.8 + h1(j + 3)) + j) % 4)
        if (j % 3 === 2) {
          putPx(x, y, '*', 11, 0.85 * k)
          putPx(x + cw, y, '·', 11, 0.5 * k)
        } else {
          putPx(x, y, 'UCnD'[spin], 0, 0.95 * k, [236, 226, 196])
          putPx(x + cw, y, spin % 2 ? ')' : '(' , 12, 0.6 * k)
          // a drop of sake spilling as it tumbles
          if (spin === 2) putPx(x, y + ch, '·', 12, 0.7 * k)
        }
      }
      break
    }
    case 'tobimune': {
      // Crow 鴉: dark feathers drifting; Owl 梟: two great eyes opening in the top band; Suzaku 雀: flames along the bottom
      const fl = band * 1.05
      for (let c = 0; c < cols; c++) {
        const x = (c + 0.5) * cw
        const hgt = fl * (0.35 + 0.35 * Math.sin(x * 0.03 + t * 3.1) * Math.sin(x * 0.011 - t * 1.7) + 0.3 * h1(c + Math.floor(t * 9)))
        const black = Math.sin(x * 0.004 + t * 0.2) > 0.55 // patches of Samura's black flames
        for (let r = rows - 1; r >= 0; r--) {
          const y = (r + 0.5) * ch
          const up = H - y
          if (up > hgt) break
          const u = up / Math.max(1, hgt)
          const tile: [number, number, number] = black ? [30 + 40 * (1 - u), 14, 18] : u < 0.35 ? [255, 214, 110] : u < 0.7 ? [250, 128, 36] : [200, 50, 24]
          put(c, r, u > 0.85 ? '^' : u > 0.6 ? "'" : '^', black ? 16 : 17, (1 - u * 0.6) * k * 0.8, tile)
        }
      }
      // owl eyes: amber irises with a dark rim, big black pupils that drift, a white glint; a slow blink
      const open = sat(k * 1.4 - 0.2) * (Math.sin(t * 0.7) > 0.96 ? 0.15 : 1)
      for (const fx of [0.4, 0.6]) {
        const ex = W * fx
        const ey = band * 0.52
        const rx = band * 0.7
        const ry = band * 0.42 * open
        if (ry < 3) continue
        const look = Math.sin(t * 0.4) * rx * 0.22
        for (let r = Math.floor((ey - ry) / ch); r <= Math.ceil((ey + ry) / ch); r++)
          for (let c = Math.floor((ex - rx) / cw); c <= Math.ceil((ex + rx) / cw); c++) {
            const x = (c + 0.5) * cw
            const y = (r + 0.5) * ch
            const d = Math.hypot((x - ex) / rx, (y - ey) / ry)
            if (d > 1.08) continue
            if (d > 0.9) {
              put(c, r, d > 1 ? (y < ey ? '-' : '~') : '%', 15, 0.8 * k, d > 1 ? null : [110, 60, 12])
              continue
            }
            const pd = Math.hypot((x - ex - look) / (rx * 0.3), (y - ey) / Math.max(ry * 0.78, 1))
            const glint = Math.hypot(x - (ex + look - rx * 0.1), y - (ey - ry * 0.3)) < Math.max(cw, ch) * 0.7
            if (glint) put(c, r, '@', 2, k, [250, 246, 230])
            else if (pd < 1) put(c, r, '', 0, k, [6, 4, 2])
            else put(c, r, d > 0.7 ? '%' : '', 0, 0.95 * k, d > 0.7 ? [214, 140, 26] : [250, 190, 50])
          }
      }
      // feathers
      for (let j = 0; j < 10; j++) {
        const s = h1(j * 4.1) * P + t * (18 + 12 * h1(j + 1))
        const p = perim(s)
        if (p.y > H - band * 0.9 || (p.y < band && Math.abs(p.x / W - 0.5) < 0.22)) continue
        const sway = Math.sin(t * 1.1 + j) * band * 0.25
        const x0 = p.x + Math.cos(p.a + Math.PI / 2) * sway
        const y0 = p.y + Math.sin(p.a + Math.PI / 2) * sway
        const a = t * 0.4 + j * 1.3 + Math.sin(t * 1.4 + j) * 0.5
        const len = 26 * S
        shape(x0, y0, a, len + 4, (u, v, c, r) => {
          if (u < -len || u > len) return
          const w = 8 * S * Math.pow(Math.sin(((u + len) / (2 * len)) * Math.PI), 0.7) * (u > 0 ? 1 : 0.85)
          if (Math.abs(v) < 1.6 * S && u > -len - 6 * S) put(c, r, dirGlyph(a), 14, 0.95 * k, [70, 70, 82])
          else if (Math.abs(v) < w) put(c, r, v > 0 ? '/' : '\\', 14, 0.8 * k, (c + r) % 3 ? [30, 30, 40] : [38, 44, 66])
        })
      }
      break
    }
    case 'rokuhira': {
      // the Rokuhira forge: a bed of glowing coals along the bottom, sparks flying from the hammer's strikes,
      // and the flowing grain of folded steel (or water: Enten's) drifting through the top and side bands
      bandCells((c, r, x, y, e) => {
        if (y > H - band * 0.62) {
          // coals: a dark bed with glowing cracks that breathe
          const n1 = Math.sin(x * 0.045 + t * 0.9) * Math.sin(x * 0.017 - t * 0.6 + r)
          const glow = sat(0.45 + 0.55 * n1 + 0.25 * Math.sin(t * 2.3 + h1(c * 7 + r) * 20))
          const deep = (H - y) / (band * 0.62)
          const g = glow * (1 - deep * 0.55)
          const crack = h1(c * 3.1 + r * 17.7) > 0.72
          const tile: [number, number, number] = crack ? [255 * g, 150 * g * g, 50 * g * g] : [90 * g + 26, 26 * g + 8, 10]
          put(c, r, crack ? (g > 0.6 ? '*' : '~') : g > 0.5 ? ',' : '.', crack ? 22 : 21, (0.55 + 0.45 * e) * k, tile)
          return
        }
        // folded-steel grain / water lines
        const v = Math.sin(x * 0.03 + Math.sin(y * 0.08 + t * 0.35) * 2.2 + t * 0.5) * Math.cos(y * 0.11 - x * 0.006 + t * 0.2)
        if (Math.abs(v) > 0.86) put(c, r, v > 0 ? '~' : '-', 23, (0.25 + 0.5 * e) * k * (Math.abs(v) - 0.8) * 4)
      })
      // hammer strikes, left and right in turn: a flash on the coals and a spray of sparks
      const period = 1.7
      for (let j = 0; j < 2; j++) {
        const ph = fract(t / period + j * 0.5)
        const sx = W * (j ? 0.78 : 0.22) + Math.sin(Math.floor(t / period) * 3.7 + j) * W * 0.06
        const sy = H - band * 0.42
        if (ph < 0.12) {
          const f = 1 - ph / 0.12
          shape(sx, sy, 0, 3.2 * cw, (u, v, c, r) => {
            const d = Math.hypot(u / (3 * cw), v / (1.6 * ch))
            if (d < 1) put(c, r, d < 0.4 ? '@' : '*', 22, f * k, [255, 240 - 80 * d, 180 - 140 * d])
          })
        }
        const u = ph
        for (let q = 0; q < 22; q++) {
          const a = -Math.PI / 2 + (h1(q * 5.3 + j * 50 + Math.floor(t / period)) - 0.5) * 2.4
          const sp = band * (5 + 6 * h1(q * 2.2 + j))
          const tt = u * period
          const x = sx + Math.cos(a) * sp * tt
          const y = sy + Math.sin(a) * sp * tt + 0.5 * band * 14 * tt * tt
          const life = 1 - u
          if (life <= 0 || y > H) continue
          putPx(x, y, q % 4 ? '*' : "'", 22, life * k, null)
          putPx(x - Math.cos(a) * cw * 0.8, y - (Math.sin(a) * sp * 0.04 - band * 0.2 * tt), '.', 21, life * 0.7 * k)
        }
      }
      // embers drifting up from the coals
      for (let j = 0; j < 26; j++) {
        const life = 3 + 2 * h1(j)
        const u = fract(t / life + h1(j * 9.1))
        const x = h1(j * 4.4) * W + Math.sin(t * 1.3 + j) * cw * 1.5
        const y = H - band * 0.5 - u * band * 2.2
        putPx(x, y, u < 0.5 ? '*' : '.', u < 0.4 ? 22 : 21, (1 - u) * 0.9 * k, null)
      }
      break
    }
    case 'koyoi': {
      // Withering night: a night-blue band with stars; Yuri 百: white lilies drifting; Mimosa 金: puffs bursting into pollen
      bandCells((c, r, _x, _y, e) => {
        const hh = h1(c * 1.7 + r * 9.3)
        if (hh < 0.05 * e) put(c, r, '·', 18, (0.3 + 0.5 * (0.5 + 0.5 * Math.sin(t * 1.5 + hh * 90))) * k)
        else if (e > 0.55 && hh > 0.985) put(c, r, '.', 18, 0.3 * k, [10, 12, 30])
      })
      for (let j = 0; j < 9; j++) {
        const s = h1(j * 6.6) * P + t * 16
        const p = perim(s)
        const bob = Math.sin(t * 0.9 + j) * band * 0.2
        const x = p.x + Math.cos(p.a + Math.PI / 2) * bob
        const y = p.y + Math.sin(p.a + Math.PI / 2) * bob
        const op = sat(k * 1.3 - (j % 4) * 0.1)
        const R = 20 * S * op
        const rot = t * 0.25 + j
        shape(x, y, rot, R + 2, (u, v, c, r) => {
          const d = Math.hypot(u, v * 1.15)
          const th = Math.atan2(v, u)
          const petal = R * (0.35 + 0.65 * Math.pow(Math.abs(Math.cos(th * 3)), 1.6))
          if (d < R * 0.22) put(c, r, '*', 12, op, [250, 210, 90])
          else if (d < petal) put(c, r, d > petal * 0.7 ? dirGlyph(th) : '%', 2, op * 0.95, d > petal * 0.75 ? [200, 196, 220] : [244, 242, 252])
        })
      }
      for (let j = 0; j < 7; j++) {
        const p = perim(h1(j * 8.8 + 1) * P)
        const period = 3.2 + h1(j) * 1.5
        const ph = fract(t / period + h1(j * 3))
        if (ph < 0.45) {
          const g = sat(ph / 0.3) * k
          for (let q = 0; q < 7; q++) {
            const a = (q / 7) * Math.PI * 2
            putPx(p.x + Math.cos(a) * cw * g, p.y + Math.sin(a) * ch * 0.7 * g, '%', 19, 0.9 * g, [236, 200, 50])
          }
          putPx(p.x, p.y, '@', 19, g, [250, 222, 70])
        } else {
          // the burst: pollen drifting out and fading
          const u = (ph - 0.45) / 0.55
          for (let q = 0; q < 16; q++) {
            const a = (q / 16) * Math.PI * 2 + j
            const d = (0.6 + 2.6 * u) * (0.7 + 0.5 * h1(q + j * 16))
            putPx(p.x + Math.cos(a) * cw * d * 1.4, p.y + Math.sin(a) * ch * d, q % 3 ? '·' : '.', 19, (1 - u) * 0.85 * k)
          }
        }
      }
      break
    }
  }
}

// ---------------------------------------------------------------- Enten (淵天), drawn in cells for the finale

export interface SwordCell {
  /** cell index */
  i: number
  /** tile colour, or null for a glyph drawn straight over the water (anti-aliased edges) */
  tile: readonly [number, number, number] | null
  ch: string
  /** FX ink index of the glyph */
  ink: number
  /** 0 handle, 1 blade, 2 silver fittings (tsuba, habaki, fuchi, kashira) */
  part: 0 | 1 | 2
  /** 0..1 the order it is inked in (the hilt first; the blade slides out after, by `draw`) */
  ord: number
  /** 0..1 from the habaki to the tip (blade cells): where the glint is */
  along: number
}
export interface SwordLayout {
  cells: SwordCell[]
  /** where the pheasant perches: just above the end of the tsuka (the kashira) */
  perchX: number
  perchY: number
  tipX: number
  tipY: number
  /** a point on the cutting edge (the hamon side), u = 0 at the habaki .. 1 at the tip */
  edgeAt: (u: number) => readonly [number, number]
  /** unit vector out of the edge, into the water (down-right) */
  outX: number
  outY: number
  /** unit vector along the blade, towards the tip */
  alongX: number
  alongY: number
}

// materials: tile colour, glyph ink (FX ink index), part
type Mat = readonly [readonly [number, number, number], number, 0 | 1 | 2]
const M_ITO: Mat = [[26, 26, 32], 27, 0]
const M_DIAMOND: Mat = [[238, 238, 234], 26, 0]
const M_SILVER: Mat = [[192, 196, 206], 28, 2]
const M_TSUBA: Mat = [[104, 108, 118], 27, 2]
const M_RIM: Mat = [[170, 174, 184], 28, 2]
const M_HABAKI: Mat = [[218, 222, 230], 28, 2]
const M_STEEL: Mat = [[150, 158, 174], 23, 1]
const M_STEEL_HI: Mat = [[168, 176, 192], 23, 1]
const M_TEETH: Mat = [[248, 250, 254], 26, 1]
const M_SPINE: Mat = [[60, 66, 78], 28, 1]
/** quadrant mask (1 TL, 2 TR, 4 BL, 8 BR) -> glyph, same table as the component's */
const QUAD = ['', '`', "'", '"', ',', ':', '/', '/', '.', '\\', ':', '\\', '_', '_', '_', 'o']

/**
 * Enten, drawn (no saya), after the user's reference photo: a long slender sword lying on a diagonal across the
 * ring, hilt at the upper right, tip at the lower left. Drawn as a smooth rotated shape sampled 4×4 per cell.
 * A small silver kashira, a long tsuka (28%) in black ito with dense white diamonds, a silver fuchi, a small oval
 * dark-silver tsuba with a bright rim (about twice the tsuka's width), a silver habaki, then a slim, gently curved
 * blade: mirror-grey, a thin dark back, and a saw-tooth hamon of small white teeth along the whole cutting edge,
 * the edge sweeping up to the point.
 * cx, cy = the ring's centre; R = the free radius inside the koi; draw = 0..1 how far the blade is out
 * (the blade slides out from the habaki, the point leading).
 */
export function entenSword(cx: number, cy: number, R: number, draw: number, cw: number, ch: number, cols: number, rows: number): SwordLayout {
  const TH = (37 * Math.PI) / 180
  const ax = -Math.cos(TH) // a: along the sword, towards the tip (down-left)
  const ay = Math.sin(TH)
  const nx = Math.sin(TH) // n: across it, towards the edge (down-right)
  const ny = Math.cos(TH)
  const L = R * 1.74 // the sword, end to end
  const wB = L / 14 // blade width (the photo: about 12× along its length)
  const hB = wB / 2
  const hT = wB * 0.54 // tsuka half width
  const SORI = L * 0.03
  const S_TSUKA = 0.022 * L
  const S_FUCHI = 0.28 * L
  const S_TSUBA = 0.29 * L
  const S_HABAKI = 0.322 * L
  const S_BLADE = 0.342 * L
  const Lb = L - S_BLADE
  // sword handle end (s = 0): the same place as when it lay beside its saya, a little up-left of the centre
  const shift = L * 0.03
  const off = wB * 1.125 - R * 0.2
  const ox = cx + nx * off - ax * (L * 0.5 - shift)
  const oy = cy + ny * off - ay * (L * 0.5 - shift)
  const curve = (s: number, len: number) => {
    const u = Math.min(1, Math.max(0, s / len))
    return SORI * 4 * u * (1 - u)
  }
  const TEETH = Math.max(cw * 2.2, Lb / 30)
  const tri = (q: number) => 1 - (((q / TEETH) % 1) + 1) % 1 // saw-tooth: steep on one side
  const swordMat = (px: number, py: number): { m: Mat; along: number } | null => {
    const dx = px - ox
    const dy = py - oy
    const s = dx * ax + dy * ay
    if (s < 0 || s > L) return null
    const t = dx * nx + dy * ny - curve(s, L)
    if (s < S_TSUKA) {
      const r = hT * 0.92
      const u = (S_TSUKA - s) / S_TSUKA
      return Math.abs(t) <= r * Math.sqrt(Math.max(0, 1 - u * u * 0.55)) ? { m: M_SILVER, along: 0 } : null
    }
    if (s < S_FUCHI) {
      if (Math.abs(t) > hT) return null
      const P = (S_FUCHI - S_TSUKA) / 8.5
      const v = ((s - S_TSUKA) % P) / P - 0.5
      return { m: Math.abs(t) / hT + 2 * Math.abs(v) < 0.86 ? M_DIAMOND : M_ITO, along: 0 }
    }
    if (s < S_TSUBA) return Math.abs(t) <= hT * 1.04 ? { m: M_SILVER, along: 0 } : null
    if (s < S_HABAKI) {
      const sc = (S_TSUBA + S_HABAKI) / 2
      const e = ((s - sc) / ((S_HABAKI - S_TSUBA) / 2)) ** 2 + (t / (hT * 2.3)) ** 2
      if (e > 1) return null
      return { m: e > 0.5 ? M_RIM : M_TSUBA, along: 0 }
    }
    if (s < S_BLADE) return Math.abs(t) <= hB * 1.12 ? { m: M_HABAKI, along: 0 } : null
    const sr = s - S_BLADE
    if (sr > draw * Lb) return null
    const q = sr + (1 - draw) * Lb // the blade slides out point first
    const hw = hB * (1 - 0.18 * (q / Lb))
    const K = L * 0.075
    let tEdge = hw
    if (q > Lb - K) tEdge = hw - 2 * hw * ((q - (Lb - K)) / K) ** 1.6
    if (t < -hw || t > tEdge) return null
    const along = sr / Lb
    if (t < -hw + wB * 0.2) return { m: M_SPINE, along }
    const fromEdge = tEdge - t
    if (fromEdge < wB * 0.1 || fromEdge < wB * 0.5 * tri(q)) return { m: M_TEETH, along }
    return { m: M_STEEL, along }
  }
  // bounding box
  const ends = [
    [ox, oy],
    [ox + ax * L, oy + ay * L],
  ]
  const pad = wB * 1.6
  const c0 = Math.max(0, Math.floor((Math.min(...ends.map((p) => p[0])) - pad) / cw))
  const c1 = Math.min(cols - 1, Math.ceil((Math.max(...ends.map((p) => p[0])) + pad) / cw))
  const r0 = Math.max(0, Math.floor((Math.min(...ends.map((p) => p[1])) - pad) / ch))
  const r1 = Math.min(rows - 1, Math.ceil((Math.max(...ends.map((p) => p[1])) + pad) / ch))
  const cells: SwordCell[] = []
  const N = 4
  const mats: (Mat | null)[] = new Array(N * N)
  const alongs: number[] = new Array(N * N)
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      let cov = 0
      for (let j = 0; j < N; j++)
        for (let k = 0; k < N; k++) {
          const px = (c + (k + 0.5) / N) * cw
          const py = (r + (j + 0.5) / N) * ch
          let m: Mat | null = null
          let al = 0
          const w = swordMat(px, py)
          if (w) {
            m = w.m
            al = w.along
          }
          mats[j * N + k] = m
          alongs[j * N + k] = al
          if (m) cov++
        }
      if (!cov) continue
      // the main material, and a second one that shows as a glyph
      const counts = new Map<Mat, number>()
      let al = 0
      let nb = 0
      for (let q = 0; q < N * N; q++) {
        const m = mats[q]
        if (!m) continue
        counts.set(m, (counts.get(m) ?? 0) + 1)
        if (m[2] === 1) {
          al += alongs[q]
          nb++
        }
      }
      const ranked = [...counts.entries()].sort((x, y) => y[1] - x[1])
      // the cell's material is the one at its centre (crisp black-and-white wrap, crisp teeth), else the commonest
      const pcx = (c + 0.5) * cw
      const pcy = (r + 0.5) * ch
      const centre = swordMat(pcx, pcy)?.m ?? null
      const main = centre ?? ranked[0][0]
      const quad = (pred: (m: Mat | null) => boolean) => {
        let mask = 0
        for (let qy = 0; qy < 2; qy++)
          for (let qx = 0; qx < 2; qx++) {
            let n = 0
            for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) if (pred(mats[(qy * 2 + j) * N + qx * 2 + k])) n++
            if (n >= 2) mask |= 1 << (qy * 2 + qx)
          }
        return mask
      }
      const f = cov / (N * N)
      const part = main[2]
      // ink order: the hilt (0 .. 0.3), from the kashira down; the blade is drawn by `draw`
      const ord = part === 1 ? 0 : 0.3 * (1 - (c - c0) / Math.max(1, c1 - c0))
      const along = nb ? al / nb : 0
      if (f < 0.4) {
        // the outline: the shapes run up to the right, so most edge cells are a '/'
        const mask = quad((m) => !!m)
        const chr = mask === 3 || mask === 12 ? QUAD[mask] : mask ? '/' : f > 0.15 ? '.' : ''
        if (chr) cells.push({ i: r * cols + c, tile: null, ch: chr, ink: main[1] === 27 ? 28 : main[1], part, ord, along })
        continue
      }
      // the main material's own colour (an average would turn the black-and-white wrap grey), dimmed a little on the edges
      const k = f < 1 ? 0.6 + 0.4 * f : 1
      const tile = [main[0][0] * k, main[0][1] * k, main[0][2] * k] as const
      let chr = ' '
      let ink = main[1]
      const has = (m: Mat) => counts.get(m) ?? 0
      if (main === M_ITO) chr = has(M_DIAMOND) >= 4 ? 'x' : 'X' // the ito crossing
      else if (main === M_STEEL || main === M_STEEL_HI) {
        if (has(M_TEETH) >= 3) {
          chr = '^' // a tooth of the hamon biting in
          ink = 26
        }
      } else if (main === M_TSUBA) chr = '%&8#'[(c * 7 + r * 3) % 4]
      else if (main === M_SPINE && f < 1) chr = '/'
      cells.push({ i: r * cols + c, tile, ch: chr, ink, part, ord, along })
    }
  return {
    cells,
    perchX: ox - nx * hT + cw,
    perchY: oy - ny * hT - ch * 2.4,
    tipX: ox + ax * L,
    tipY: oy + ay * L,
    edgeAt: (u: number) => {
      const s = S_BLADE + clamp01(u) * Lb
      const hw = hB * (1 - 0.18 * ((s - S_BLADE) / Lb))
      const t = curve(s, L) + hw
      return [ox + ax * s + nx * t, oy + ay * s + ny * t] as const
    },
    outX: nx,
    outY: ny,
    alongX: ax,
    alongY: ay,
  }
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
