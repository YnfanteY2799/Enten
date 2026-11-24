import { useEffect, useRef } from 'react'
import type { CSSProperties } from 'react'
import { BLADES, FX_CHARS, FX_INKS, ROKUHIRA, clearFx, inkCells, kanjiTargets, makeFxBuf, paintBorder, resolveBlades, entenSword } from './eggs'
import type { Blade, SwordLayout } from './eggs'

/**
 * <AsciiSharks /> — fish swimming under a monospace grid, with an optional pond.
 *
 * Each frame the fish (and pond decorations) are drawn as smooth vector shapes
 * into small offscreen "fields" with 2×2 samples per grid cell. Reading those
 * back gives, per cell, how much is covered and where inside the cell (alpha),
 * how lit it is (red), what it is (green: species / koi variety, or decor
 * kind) and a flag (blue: fin, koi pattern colour, white flower).
 * The visible canvas then paints every cell as a tinted tile with a shuffling
 * glyph, picks edge punctuation by which part of the cell is covered, leaves
 * fading dots where a fish just was, and sparse dashes for far-away sharks.
 * Tiles are written into a 1-px-per-cell image and scaled up in one draw, and
 * glyphs are blitted from a pre-rendered atlas, so the per-frame cost stays low.
 *
 * Layering, back to front: ghost sharks → rocks / ripples → fish (deepest
 * first) → reeds, lily pads and flowers (fish swim under the pads) → bubbles.
 */

export type FishSpecies = 'hammerhead' | 'leopard' | 'reef' | 'koi' | 'minnow' | NewFishSpecies
/**
 * Extra species: kodama (small pale glowing spirit koi), saury (mackerel pike / sanma: needle-thin, fast, schooling),
 * tuna (big torpedo, dark blue back, yellow finlets), mackerel (tiger-striped back, schooling), cod (mottled, slow, barbel).
 */
export type NewFishSpecies = 'kodama' | 'saury' | 'tuna' | 'mackerel' | 'cod'
/** @deprecated use FishSpecies */
export type SharkSpecies = FishSpecies
export type AsciiSharksVariant = 'small' | 'medium' | 'full' | 'enten'
/** aka = deep solid red, karasu = solid black (drawn charcoal so it reads on a black page) */
export type KoiVariety = 'kohaku' | 'sanke' | 'showa' | 'ogon' | 'shiro' | 'aka' | 'karasu'
/** Pond density: small = a few pads, reeds and pebbles; medium = richer; full = a lush pond. */
export type DecorationVariant = 'none' | 'small' | 'medium' | 'full'

export interface PondDecorations {
  /** Lily pads (fish pass underneath). */
  lilies?: boolean
  /** Lotus flowers on some pads. */
  flowers?: boolean
  /** Swaying reeds / seaweed rising from the edges. */
  reeds?: boolean
  /** Pebble clusters on the pond floor. */
  rocks?: boolean
  /** Bubbles rising from rocks and reeds. */
  bubbles?: boolean
  /** Rings spreading from the lily pads. */
  ripples?: boolean
  /** Medium / full: swaying underwater plants. */
  seaweed?: boolean
  /** Medium / full: petals drifting on the current. */
  petals?: boolean
  /** Medium / full: dragonflies darting above the water. */
  dragonflies?: boolean
  /** Full: moss on the rocks, light caustics on the floor and a stone lantern in a corner. */
  extras?: boolean
  /** Density of the parts that are on (default 'small'). */
  level?: Exclude<DecorationVariant, 'none'>
}

/** Idle frogs: how long the page must be idle before the first frog shows up, and how many at most. */
export interface IdleFrogs {
  /** ms without pointer, key, wheel or scroll activity (default 8000) */
  delayMs?: number
  /** most frogs on the pond at once (default by pond level: small 2, medium 4, full 6) */
  maxFrogs?: number
}

/** Water surface: 'none', 'calm' (default) or 'lively'. */
export type WaterLevel = 'none' | 'calm' | 'lively'
/**
 * How strong the water reads. 'low' (default) is the faint shimmer and thin rings.
 * 'medium' is moonlit water: thin broken crest lines drifting in three directions, soft concentric rings, gentle refraction.
 * 'high' adds more crests, small glints where waves meet, faint floor caustics and tiny click droplets.
 */
export type WaterIntensity = 'low' | 'medium' | 'high'
export interface WaterConfig {
  /** default 'calm' */
  level?: Exclude<WaterLevel, 'none'>
  /** faint drifting shimmer over the open water (default true) */
  shimmer?: boolean
  /** ripple rings from fish, frogs, petals and clicks (default true) */
  ripples?: boolean
  /** with `interactive`: rings follow the moving pointer (default: only when lively) */
  pointer?: boolean
}

/** Kagurabachi kanji easter egg options (see `kanjiEgg`). */
export interface KanjiEggOptions {
  /** ms of no pointer, key, wheel, scroll or touch activity before the minnows start forming kanji (default 15000) */
  idleMs?: number
  /** which blades, in order (ids 'enten' | 'kuregumo' | 'magatsumi' | 'kumeyuri' | 'tobimune' | 'koyoi', names or kanji); default all six */
  blades?: string[]
  /**
   * when the egg may run: 'variant-full' (default: variant="full", or any variant with minnow schools when kanjiEgg
   * is passed explicitly), 'water-high' (whenever waterIntensity="high"), 'always' (any variant except Enten)
   */
  trigger?: 'variant-full' | 'water-high' | 'always'
  /** how long each kanji holds, ms (default 4500) */
  holdMs?: number
  /** how many fish draw a kanji (default by screen area: 40–170, about 150 at 1920×1080) */
  fish?: number
  /**
   * after this long idle (ms, counted from when the page went idle; default 60000) the blade cycle ends: the minnows
   * write 六平 (Rokuhira) and sea turtles start to appear until there is activity. false or 0 turns it off.
   */
  finaleMs?: number | false
  /** most turtles on screen at once during the 六平 ending (default 10) */
  turtles?: number
  /** caption beside the kanji: 'kanji' (default: just the kanji, e.g. 淵天), 'full' (淵天 · Enten and a note), or false */
  captions?: 'kanji' | 'full' | false
}
/** Reported through `onEasterEgg` when an easter egg starts or ends (e.g. to fade your heading a little). */
export interface EasterEggEvent {
  egg: 'kanji' | 'enten-finale'
  active: boolean
  /** kanji egg: the blade being drawn */
  blade?: string
}

/** Fractions of the canvas kept free of decorations (e.g. where your UI sits). */
export interface SafeArea {
  x: number
  y: number
  w: number
  h: number
}

export interface AsciiSharksProps {
  /**
   * Density preset: small = 5 sharks, medium ≈ 13 fish, full ≈ 36 fish,
   * enten = three butterfly koi chasing each other around the centre.
   */
  variant?: AsciiSharksVariant
  /** Overrides the preset's shark count. */
  sharkCount?: number
  /** Overrides the preset's koi count. */
  koiCount?: number
  /** Overrides the preset's number of small-fish schools… */
  schoolCount?: number
  /** …and fish per school. */
  schoolSize?: number
  /**
   * How many of each extra species swim in the pond (overrides the preset). Saury and mackerel come in schools.
   * Presets: small none; medium { kodama: 2, tuna: 1, mackerel: 4 }; full { kodama: 3, saury: 6, tuna: 1, mackerel: 5, cod: 2 }.
   */
  speciesCounts?: Partial<Record<NewFishSpecies, number>>
  /** Overrides the preset's faint background sharks (sparse dashes). */
  ghostCount?: number
  /** Enten: orbit radius in px (number = circle, {x, y} = ellipse). Default: a circle around the centre overlay. */
  entenRadius?: number | { x: number; y: number }
  /** Enten: average swim speed along the orbit in px/s (default 62). */
  entenSpeed?: number
  /** Enten: orbit direction on screen (default 'cw', clockwise). */
  entenDirection?: 'cw' | 'ccw'
  /** Enten: the koi, evenly spaced on the circle (2 or 3; default ['aka', 'kohaku', 'karasu']). */
  entenKoi?: readonly KoiVariety[]
  /**
   * Frogs hop onto the lily pads and rocks once the page has been idle a while,
   * blink, croak and hop around, and leave as soon as there is activity again.
   * More frogs and more kinds on richer ponds (small: a couple of green frogs; medium: tree
   * frogs and toads too; full: a bullfrog, and frogs catching flies with a tongue flick).
   * true = defaults ({ delayMs: 8000, maxFrogs by level }). Needs decorations (any level).
   */
  appearOnIdle?: boolean | IdleFrogs
  /**
   * Enten only: an easter egg. After `idleMs` of no pointer, key, wheel, scroll or touch activity
   * (default 45 s), a green pheasant swoops down, grabs one of the koi and flies off with it; the
   * remaining koi re-space evenly, and `respawnMs` after the grab (default 5 s) a new koi swims in
   * from a random edge and joins the ring. Skipped with prefers-reduced-motion. Default on; false turns it off.
   */
  easterEgg?: boolean | { idleMs?: number; respawnMs?: number; persist?: 'session' | 'local' | false }
  /**
   * Kagurabachi kanji easter egg: after `idleMs` idle (default 15 s) the minnows (plus extra minnows that swim in)
   * gather into the kanji of each enchanted blade's name in turn (淵天 Enten, 刳雲 Kuregumo, 勾罪 Magatsumi,
   * 酌揺 Kumeyuri, 飛宗 Tobimune, 枯夜 Koyoi), each with a themed border effect; any activity scatters them.
   * Default: on for variant="full" (see KanjiEggOptions.trigger to change when it runs). false turns it off.
   */
  kanjiEgg?: boolean | KanjiEggOptions
  /** Called when an easter egg starts or ends (the kanji egg, or the Enten finale). */
  onEasterEgg?: (e: EasterEggEvent) => void
  /**
   * Water surface motion: a faint drifting shimmer, lily pads swaying with the swell,
   * and ripple rings from surfacing / turning fish, the Enten tails, frogs, petals and clicks.
   * 'none' | 'calm' | 'lively', true (= 'calm') / false, or a config. Default 'calm'.
   */
  water?: boolean | WaterLevel | WaterConfig
  /**
   * How visible the water is (needs `water` on): 'low' (default, the subtle look),
   * 'medium' (thin broken crest lines from three drifting wave trains, soft triple rings, gentle
   * refraction) or 'high' (more crests, glints, faint floor caustics, tiny click droplets).
   */
  waterIntensity?: WaterIntensity
  /**
   * Smooth changes when props change at runtime (default true): fish that are added swim in from a random edge,
   * fish that are removed swim off to the nearest edge, the Enten ring koi swim in to form the ring (or swim away),
   * and a water / intensity change crossfades over ~1.5 s. Decorations always change at once.
   * false = the old behaviour (a fresh set of fish, water switches at once).
   */
  transitions?: boolean
  /**
   * Pond decorations: 'none' | 'small' | 'medium' | 'full', or true (= 'small'),
   * or an object to pick parts (and `level`). Default off.
   */
  decorations?: boolean | DecorationVariant | PondDecorations
  /** Region kept clear of decorations (fractions of width / height). */
  safeArea?: SafeArea
  /** Grid cell size in CSS px. */
  cellWidth?: number
  cellHeight?: number
  /** Swim speed multiplier (1 = original pace). */
  speed?: number
  /** Shark length range in CSS px. */
  minLength?: number
  maxLength?: number
  /** Shark species to draw from; repeated entries weight the pick. */
  species?: FishSpecies[]
  /** Glyphs for dense / medium / sparse tiles. */
  glyphs?: { dense: string; medium: string; light: string; edge: string }
  /** Occasional glyph / tile accent colors. */
  accentColors?: string[]
  /** Fraction of tiles that get an accent glyph (0..1). */
  accentChance?: number
  /** Fish at different depths: deeper = dimmer and slightly slimmer (default true). */
  depth?: boolean
  /** Grid line color. Use 'transparent' to hide the grid. */
  gridColor?: string
  /** Canvas background. */
  background?: string
  /** React to the pointer: koi drift over curiously, minnows flee, sharks barely care. */
  interactive?: boolean
  /** Freeze the animation. Reduced-motion users get a still frame anyway. */
  paused?: boolean
  /** Deterministic layout for a given seed. */
  seed?: number
  className?: string
  style?: CSSProperties
}

export const VARIANT_PRESETS: Record<
  AsciiSharksVariant,
  { sharkCount: number; koiCount: number; schoolCount: number; schoolSize: number; ghostCount: number; sharkScale: number }
> = {
  small: { sharkCount: 5, koiCount: 3, schoolCount: 0, schoolSize: 0, ghostCount: 3, sharkScale: 1 },
  medium: { sharkCount: 4, koiCount: 8, schoolCount: 1, schoolSize: 5, ghostCount: 3, sharkScale: 0.85 },
  full: { sharkCount: 4, koiCount: 14, schoolCount: 4, schoolSize: 6, ghostCount: 3, sharkScale: 0.7 },
  // the two circling koi are added separately
  enten: { sharkCount: 0, koiCount: 0, schoolCount: 0, schoolSize: 0, ghostCount: 0, sharkScale: 1 },
}
/** extra species per preset (small stays as it was) */
export const SPECIES_PRESETS: Record<AsciiSharksVariant, Partial<Record<NewFishSpecies, number>>> = {
  small: {},
  medium: { kodama: 2, tuna: 1, mackerel: 4 },
  full: { kodama: 3, saury: 6, tuna: 1, mackerel: 5, cod: 2 },
  enten: {},
}

type RGB = [number, number, number]

interface Shape {
  girth: number
  /** fraction of length taken by the head taper */
  snout: number
  /** 0 = rounded nose, 1 = pointed */
  point: number
  taperFrom: number
  /** pectoral fin: base start s, base end s, tip s, tip lateral reach */
  pec: [number, number, number, number]
  pelvic: boolean
  /** caudal fin: upper lobe [back, lateral], lower lobe [back, lateral] */
  tail: [number, number, number, number]
  tint: RGB
  /** fin colour (default: the body tint) */
  finTint?: RGB
  /** body-marking colours by flag (blue channel), for species with markings */
  pattern?: Record<number, RGB>
  /** silvery flanks: the outer body band takes the P_WHITE pattern colour */
  flank?: boolean
}

// pattern colour flags (blue channel of the fish field)
const P_RED = 50
const P_WHITE = 100
const P_BLACK = 150
const P_GOLD = 200
const FLAG_FIN = 255

const SHAPES: Record<FishSpecies, Shape> = {
  hammerhead: { girth: 0.092, snout: 0.12, point: 0.3, taperFrom: 0.36, pec: [0.21, 0.31, 0.43, 0.2], pelvic: true, tail: [0.24, 0.16, 0.1, 0.09], tint: [0.95, 0.97, 1.05] },
  leopard: { girth: 0.084, snout: 0.16, point: 0.55, taperFrom: 0.36, pec: [0.21, 0.31, 0.42, 0.17], pelvic: true, tail: [0.22, 0.14, 0.1, 0.08], tint: [0.92, 0.85, 0.72] },
  reef: { girth: 0.092, snout: 0.17, point: 0.8, taperFrom: 0.36, pec: [0.21, 0.31, 0.44, 0.2], pelvic: true, tail: [0.24, 0.16, 0.1, 0.09], tint: [0.99, 1.0, 0.97] },
  koi: { girth: 0.158, snout: 0.22, point: 0, taperFrom: 0.44, pec: [0.2, 0.27, 0.33, 0.14], pelvic: true, tail: [0.2, 0.17, 0.2, 0.17], tint: [1.0, 0.5, 0.2] },
  minnow: { girth: 0.085, snout: 0.2, point: 0.6, taperFrom: 0.4, pec: [0.22, 0.29, 0.35, 0.07], pelvic: false, tail: [0.15, 0.13, 0.15, 0.13], tint: [0.82, 0.94, 1.0] },
  // small spirit koi: rounded, pale, glowing
  kodama: { girth: 0.15, snout: 0.24, point: 0, taperFrom: 0.42, pec: [0.2, 0.27, 0.33, 0.13], pelvic: true, tail: [0.2, 0.17, 0.2, 0.17], tint: [0.9, 1.0, 0.97], finTint: [0.86, 0.98, 0.96] },
  // Pacific saury / mackerel pike: needle-thin, pointed beak with a yellow tip, blue back, silver flanks
  saury: { girth: 0.05, snout: 0.14, point: 1, taperFrom: 0.5, pec: [0.2, 0.24, 0.3, 0.04], pelvic: false, tail: [0.12, 0.09, 0.12, 0.09], tint: [0.42, 0.62, 1.0], finTint: [0.58, 0.72, 0.96], flank: true, pattern: { [P_WHITE]: [0.84, 0.9, 0.98], [P_GOLD]: [1.0, 0.82, 0.28] } },
  // tuna: torpedo, dark navy back, silver flanks, yellow finlets and second dorsal, tall crescent tail
  tuna: { girth: 0.12, snout: 0.16, point: 0.55, taperFrom: 0.42, pec: [0.22, 0.28, 0.42, 0.11], pelvic: false, tail: [0.16, 0.2, 0.16, 0.2], tint: [0.3, 0.44, 0.8], finTint: [0.36, 0.44, 0.66], flank: true, pattern: { [P_WHITE]: [0.8, 0.85, 0.92], [P_GOLD]: [1.0, 0.85, 0.24] } },
  // Atlantic mackerel: streamlined, green-blue back with dark wavy tiger bars, silver flanks
  mackerel: { girth: 0.085, snout: 0.17, point: 0.6, taperFrom: 0.45, pec: [0.22, 0.27, 0.33, 0.06], pelvic: false, tail: [0.15, 0.14, 0.15, 0.14], tint: [0.4, 0.8, 0.76], finTint: [0.55, 0.76, 0.78], flank: true, pattern: { [P_WHITE]: [0.8, 0.88, 0.9], [P_BLACK]: [0.1, 0.17, 0.2] } },
  // cod: chunky, olive-brown and mottled, pale lateral line, chin barbel, three dorsal fins
  cod: { girth: 0.125, snout: 0.2, point: 0.25, taperFrom: 0.4, pec: [0.2, 0.26, 0.34, 0.1], pelvic: true, tail: [0.12, 0.12, 0.12, 0.12], tint: [0.78, 0.68, 0.46], finTint: [0.7, 0.62, 0.44], pattern: { [P_BLACK]: [0.44, 0.35, 0.21], [P_WHITE]: [0.97, 0.94, 0.82] } },
}
const SPECIES_CODE: FishSpecies[] = ['hammerhead', 'leopard', 'reef', 'koi', 'minnow', 'kodama', 'saury', 'tuna', 'mackerel', 'cod']
/** fish field green channel: species ×22 (+ koi variety ×3) + 8, kept below the frog code */
const SPECIES_STEP = 22
const speciesG = (sp: FishSpecies, variety = 0) => SPECIES_CODE.indexOf(sp) * SPECIES_STEP + 8 + variety * 3
/** species drawn with the koi body (rounded fans, flowing tail, barbels) */
const koiLike = (s: FishSpecies) => s === 'koi' || s === 'kodama'
const NEW_SPECIES: NewFishSpecies[] = ['kodama', 'saury', 'tuna', 'mackerel', 'cod']
const KOI_VARIETIES: KoiVariety[] = ['kohaku', 'sanke', 'showa', 'ogon', 'shiro', 'aka', 'karasu']
const DEFAULT_ENTEN_KOI: readonly KoiVariety[] = ['aka', 'kohaku', 'karasu']
// koi body base colour per variety, and pattern colours (flag ids in the blue channel)
const KOI_BASE: Record<KoiVariety, RGB> = {
  kohaku: [1.0, 0.97, 0.93],
  sanke: [1.0, 0.97, 0.93],
  showa: [0.26, 0.26, 0.28],
  ogon: [1.0, 0.8, 0.42],
  shiro: [1.0, 0.98, 0.96],
  aka: [0.84, 0.16, 0.11],
  karasu: [0.36, 0.36, 0.41],
}
/** fin colour per variety (translucent butterfly fins take the body colour) */
const KOI_FIN_TINT: Partial<Record<KoiVariety, RGB>> = {
  aka: [0.92, 0.34, 0.27],
  karasu: [0.44, 0.45, 0.5],
}
const PATTERN_TINT: Record<number, RGB> = {
  [P_RED]: [1.0, 0.36, 0.2],
  [P_WHITE]: [1.0, 0.98, 0.95],
  [P_BLACK]: [0.22, 0.22, 0.24],
  [P_GOLD]: [1.0, 0.78, 0.4],
}
const KOI_FIN: RGB = [0.86, 0.88, 0.92]

const DEFAULT_GLYPHS = {
  dense: '@8#%X8',
  medium: '%SXtS%',
  light: 't%S;:',
  edge: ".,':;`",
}
const DEFAULT_ACCENTS = ['#8b6cff', '#5b5bf0', '#3fd68f', '#2fc9b8', '#f0506e', '#e8c547', '#e0884a']
const DEFAULT_SAFE: SafeArea = { x: 0.2, y: 0.27, w: 0.6, h: 0.4 }

// decoration kinds, stored ×KIND_STEP in the green channel of the decor fields
const KIND_STEP = 24
const K_ROCK = 1
const K_RIPPLE = 2
const K_REED = 3
const K_CATTAIL = 4
const K_LILY = 5
const K_PETAL = 6
const K_CENTER = 7
const K_SEAWEED = 8
const K_MOSS = 9
const K_CAUSTIC = 10
const DECOR_TINT: Record<number, RGB> = {
  [K_ROCK]: [0.95, 0.9, 0.84],
  [K_CATTAIL]: [0.9, 0.62, 0.42],
  [K_LILY]: [0.6, 0.95, 0.58],
  [K_PETAL]: [1.0, 0.42, 0.68],
  [K_CENTER]: [1.0, 0.84, 0.4],
  [K_MOSS]: [0.55, 0.85, 0.45],
}
// petal colours, carried in the blue channel
const PETAL_PINK = 0
const PETAL_YELLOW = 80
const PETAL_LAVENDER = 160
const PETAL_WHITE = 255
const WHITE_PETAL: RGB = [1.0, 0.95, 0.97]
const LAVENDER_PETAL: RGB = [0.78, 0.62, 1.0]
const YELLOW_PETAL: RGB = [1.0, 0.86, 0.45]
const petalTint = (flag: number): RGB =>
  flag > 220 ? WHITE_PETAL : flag > 120 ? LAVENDER_PETAL : flag > 40 ? YELLOW_PETAL : DECOR_TINT[K_PETAL]
const DECOR_GLYPHS: Record<number, string> = {
  [K_ROCK]: '.:o%',
  [K_CATTAIL]: '#8%',
  [K_LILY]: '%S8X:',
  [K_PETAL]: '*%@*',
  [K_CENTER]: 'o@*',
  [K_MOSS]: ',;:"',
}
const REED_GLYPHS = ['|', '/', '\\', '~', '(']
/** ripple ring glyphs by tangent: vertical, rising, falling, horizontal */
const RING_GLYPHS = ['|', '/', '\\', '-']
/**
 * Medium / high water: three slow wave trains (wavelength px, travel direction rad, speed px/s, domain warp that
 * bends their crests, crest threshold on sin). Crests run roughly across the pond, like moonlight on a dark surface.
 */
const WAVE_TRAINS = [
  { lam: 300, dir: 1.66, v: 15, wa: 1.5, wkx: 0.0047, wky: 0.0061, thr: 0.975 },
  { lam: 190, dir: 1.22, v: 20, wa: 1.2, wkx: 0.0071, wky: 0.0052, thr: 0.972 },
  { lam: 125, dir: 2.02, v: 26, wa: 0.9, wkx: 0.0093, wky: 0.0083, thr: 0.968 },
] as const
/** Sub-cell edge glyphs, indexed by which quarter-cells are covered (bit 1 TL, 2 TR, 4 BL, 8 BR). */
const SUBCELL_GLYPHS = ['', '`', "'", '"', ',', ':', '/', '/', '.', '\\', ':', '\\', '_', '_', '_', 'o']

interface Lily {
  x: number
  y: number
  r: number
  rot: number
  phase: number
  /** colour = petal flag; bloom ≥ 0: the flower slowly opens and closes (phase), −1 = always open */
  flower: null | { r: number; color: number; dx: number; dy: number; rot: number; bloom: number }
}
interface Reed { x: number; y: number; len: number; lean: number; phase: number; cattail: boolean }
interface Lantern { x: number; y: number; s: number }
interface Petal { x: number; y: number; rot: number; vr: number; color: number; age: number; life: number; phase: number }
interface Rock { x: number; y: number; rx: number; ry: number; rot: number; shade: number }
interface Bubble { x: number; y: number; vy: number; phase: number; age: number; life: number }
interface Ripple { x: number; y: number; r0: number; age: number }
interface Pond {
  /** 0 none, 1 small, 2 medium, 3 full */
  level: number
  lilies: Lily[]
  reeds: Reed[]
  rocks: Rock[]
  seaweed: Reed[]
  moss: Rock[]
  lantern: Lantern | null
  caustics: boolean
  sources: [number, number][]
}
const EMPTY_POND: Pond = { level: 0, lilies: [], reeds: [], rocks: [], seaweed: [], moss: [], lantern: null, caustics: false, sources: [] }
type DecorConfig = Required<Omit<PondDecorations, 'level'>> & { level: number }
/** An ellipse band kept clear of decorations (the Enten orbit). */
interface Ring { cx: number; cy: number; rx: number; ry: number; pad: number }

// ---------------------------------------------------------------- utilities

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Stateless integer hash → [0, 1). */
function hash(n: number) {
  let x = n | 0
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d)
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b)
  x ^= x >>> 16
  return (x >>> 0) / 4294967296
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Half body width as a fraction of length, s = 0 (snout) .. 1 (tail tip). */
function bodyHalfWidth(s: number, species: FishSpecies) {
  const sh = SHAPES[species]
  const u = clamp(s / sh.snout, 0, 1)
  // rounded (koi) to pointed (reef shark) nose
  const head = lerp(Math.sqrt(u), Math.pow(u, 0.85), sh.point)
  const taper = 1 - smoothstep(sh.taperFrom, 0.9, s) * 0.84
  return sh.girth * (lerp(0.3, 0.08, sh.point) + lerp(0.7, 0.92, sh.point) * head) * taper
}

const DECOR_LEVEL = { none: 0, small: 1, medium: 2, full: 3 } as const

function resolveDecor(d: boolean | DecorationVariant | PondDecorations | undefined): DecorConfig {
  const level = typeof d === 'string' ? DECOR_LEVEL[d] ?? 0 : typeof d === 'object' ? DECOR_LEVEL[d.level ?? 'small'] : d ? 1 : 0
  const o: PondDecorations = typeof d === 'object' ? d : {}
  const pick = (k: keyof Omit<PondDecorations, 'level'>) => level > 0 && (o[k] ?? true)
  return {
    level,
    lilies: pick('lilies'),
    flowers: pick('flowers'),
    reeds: pick('reeds'),
    rocks: pick('rocks'),
    bubbles: pick('bubbles'),
    ripples: pick('ripples'),
    seaweed: pick('seaweed'),
    petals: pick('petals'),
    dragonflies: pick('dragonflies'),
    extras: pick('extras'),
  }
}

// ---------------------------------------------------------------- motion model
//
// Each fish is a steered agent: a handful of weighted steering vectors (seek,
// wander, school boids, avoidance, edges) give a desired heading; heading and
// speed then move toward it with limited angular velocity / acceleration, so
// turns are gradual and the body (which follows the head's path) bends into
// them. The tail-beat frequency and amplitude come from the current speed and
// swim mode, so a gliding koi straightens out and a bursting minnow flicks.

interface Motion {
  /** cruise speed range, px/s */
  cruise: [number, number]
  /** burst speed as a multiple of cruise */
  burstMul: number
  /** px/s² toward the target speed */
  accel: number
  /** seconds for speed to fall to ~37% while gliding */
  glideTau: number
  /** smallest turn radius as a fraction of body length */
  turnRadius: number
  /** rad/s² */
  angAccel: number
  /** tail-beat Hz = base + gain · (speed / length), capped at max */
  beatBase: number
  beatGain: number
  beatMax: number
  /** tail amplitude as a fraction of length (at cruise) */
  amp: number
  /** body wavelengths along the body: lower = more S-shaped */
  waveLen: number
  /** envelope exponent: higher = stiffer front, motion concentrated at the tail */
  stiffness: number
  /** burst → glide cycles (koi, minnows) vs steady cruising (sharks) */
  burstGlide: boolean
  /** chance that a glide ends in a slow hover instead of a new burst */
  hoverChance: number
  /** wander jitter strength */
  wander: number
}

const MOTION: Record<FishSpecies, Motion> = {
  hammerhead: { cruise: [52, 80], burstMul: 1.3, accel: 10, glideTau: 6, turnRadius: 0.5, angAccel: 0.7, beatBase: 0.25, beatGain: 3.2, beatMax: 1.5, amp: 0.085, waveLen: 0.85, stiffness: 1.35, burstGlide: false, hoverChance: 0, wander: 0.35 },
  leopard: { cruise: [45, 70], burstMul: 1.3, accel: 10, glideTau: 6, turnRadius: 0.45, angAccel: 0.8, beatBase: 0.25, beatGain: 3.2, beatMax: 1.5, amp: 0.095, waveLen: 0.8, stiffness: 1.25, burstGlide: false, hoverChance: 0, wander: 0.35 },
  reef: { cruise: [52, 82], burstMul: 1.3, accel: 10, glideTau: 6, turnRadius: 0.5, angAccel: 0.7, beatBase: 0.25, beatGain: 3.2, beatMax: 1.5, amp: 0.085, waveLen: 0.85, stiffness: 1.35, burstGlide: false, hoverChance: 0, wander: 0.35 },
  koi: { cruise: [26, 42], burstMul: 2.5, accel: 85, glideTau: 1.7, turnRadius: 0.4, angAccel: 2.0, beatBase: 0.3, beatGain: 4.2, beatMax: 3.2, amp: 0.1, waveLen: 0.75, stiffness: 1.7, burstGlide: true, hoverChance: 0.3, wander: 0.6 },
  minnow: { cruise: [58, 84], burstMul: 2.2, accel: 320, glideTau: 0.75, turnRadius: 0.5, angAccel: 6, beatBase: 0.6, beatGain: 3.4, beatMax: 7, amp: 0.07, waveLen: 0.8, stiffness: 2.2, burstGlide: true, hoverChance: 0, wander: 1.1 },
  // drifting spirits: slow, often hovering, soft gentle beats
  kodama: { cruise: [14, 24], burstMul: 1.8, accel: 40, glideTau: 2.4, turnRadius: 0.45, angAccel: 1.4, beatBase: 0.25, beatGain: 3.0, beatMax: 2.2, amp: 0.085, waveLen: 0.75, stiffness: 1.6, burstGlide: true, hoverChance: 0.5, wander: 0.45 },
  // needle-thin and quick, long glides between flicks
  saury: { cruise: [78, 108], burstMul: 1.7, accel: 300, glideTau: 1.3, turnRadius: 0.6, angAccel: 4.5, beatBase: 0.8, beatGain: 3.4, beatMax: 8, amp: 0.055, waveLen: 1.0, stiffness: 1.7, burstGlide: true, hoverChance: 0, wander: 0.6 },
  // thunniform: rigid body, the beat is all in the tail; fast steady cruising, wide turns
  tuna: { cruise: [74, 98], burstMul: 1.25, accel: 28, glideTau: 6, turnRadius: 0.75, angAccel: 0.8, beatBase: 0.7, beatGain: 3.0, beatMax: 3.2, amp: 0.05, waveLen: 0.9, stiffness: 3.2, burstGlide: false, hoverChance: 0, wander: 0.3 },
  mackerel: { cruise: [62, 88], burstMul: 1.8, accel: 220, glideTau: 1.0, turnRadius: 0.5, angAccel: 5, beatBase: 0.6, beatGain: 3.4, beatMax: 6, amp: 0.065, waveLen: 0.85, stiffness: 2.2, burstGlide: true, hoverChance: 0, wander: 0.8 },
  // slow bottom cruiser: lazy beats, pauses near the floor
  cod: { cruise: [18, 30], burstMul: 1.6, accel: 40, glideTau: 2.6, turnRadius: 0.5, angAccel: 1.1, beatBase: 0.28, beatGain: 3.0, beatMax: 2.2, amp: 0.09, waveLen: 0.75, stiffness: 1.5, burstGlide: true, hoverChance: 0.4, wander: 0.4 },
}

type SwimMode = 'cruise' | 'burst' | 'glide' | 'hover'
const MODE_AMP: Record<SwimMode, number> = { burst: 1.25, cruise: 0.85, glide: 0.1, hover: 0.3 }

interface Fish {
  x: number
  y: number
  heading: number
  /** current speed, px/s */
  v: number
  /** speed the current mode is heading for */
  vTarget: number
  /** this fish's own cruise speed */
  speed: number
  angVel: number
  mode: SwimMode
  modeLeft: number
  /** smoothed tail amplitude multiplier and beat frequency */
  ampScale: number
  beat: number
  /** −1..1 bank into the current turn (narrower body, shifted highlight) */
  roll: number
  wanderA: number
  retargetIn: number
  tx: number
  ty: number
  /** swimming to an off-screen waypoint: edge avoidance is off */
  exiting: boolean
  /** scatter after a startle */
  scatterA: number
  scatterLeft: number
  length: number
  species: FishSpecies
  phase: number
  path: number[] // flat [x0,y0,x1,y1,...], newest last
  /** body markings: [s, lateral -1..1, radius rel. to L, colour flag] (koi patterns, leopard spots) */
  spots: [number, number, number, number][]
  ghost: boolean
  group: number // school id, -1 = solo
  variety: KoiVariety
  /** 0 = near the surface (bright), 1 = deep (dim, slimmer) */
  depth: number
  depthBase: number
  /** 0..1, slowing down: pectoral fins flare */
  brake: number
  prevV: number
  /** Enten: this koi follows the shared orbit instead of steering */
  orbit: null | {
    i: number
    angle: number
    /** position on the ring as a fraction of a turn (eases toward target, so the spacing evens out smoothly) */
    frac: number
    target: number
    /** a new koi still swimming in from the edge to its slot */
    joining: boolean
    /** while settling into the slot: the remaining offset from it (decays to zero) */
    off: [number, number] | null
  }
  /** Enten easter egg: this koi is being carried off by the pheasant */
  carried?: { len0: number }
  /** kanji easter egg: this fish is part of the formation (target + stroke direction, its own length to return to) */
  kj?: { tx: number; ty: number; th: number; sx: number; sy: number; len0: number; extra: boolean; settled: boolean; ph: number }
  /** eases the length back after the kanji egg */
  lenTo?: number
  /** an extra kanji minnow swimming away: removed once off-screen (not respawned) */
  kjExit?: boolean
  /** Enten finale: a small koi leaping off the blade's edge (an arc out into the pond, then it swims off) */
  leap?: { t: number; T: number; x0: number; y0: number; x1: number; y1: number; len0: number }
  leapKoi?: boolean
  /** butterfly koi (Enten): slender body, long veil fins and trailing tail streamers */
  butterfly: boolean
  /** seconds until this fish may set off another water ripple */
  rippleCd: number
  /** individual temperament: scales wander, mode durations and curiosity (0.8–1.25) */
  pers: number
  /** speed-spring velocity (px/s²): speed changes ease in and out */
  accV: number
  /** > 0 during a shark's rare sudden turn */
  snap: number
  /** koi: the fish this one loosely follows (pairs / trios) */
  leader: Fish | null
  followSide: number
  /** koi: heading to / feeding at a lily pad (or gulping at the surface when px is NaN) */
  nibble: null | { x: number; y: number; px: number; py: number; left: number; feeding: boolean; gulp: number; age: number }
  /** 0..1, rising to the surface (overrides depth) */
  surface: number
  /** a point ~45% down the body, for body-overlap checks */
  midX: number
  midY: number
}

interface School {
  id: number
  tx: number
  ty: number
  retargetIn: number
  exiting: boolean
  /** seconds until the school may startle again */
  calm: number
  // per-step aggregates
  cx: number
  cy: number
  hx: number
  hy: number
  n: number
}

interface Obstacle {
  x: number
  y: number
  r: number
  /** 0..1, how firmly fish steer around it (fish may slip under pads) */
  firm: number
  pad?: boolean
}

interface World {
  w: number
  h: number
  rand: () => number
  schools: Map<number, School>
  obstacles: Obstacle[]
  pointer: { x: number; y: number; vx: number; vy: number; active: boolean } | null
  /** lily pads koi can feed at */
  pads: { x: number; y: number; r: number }[]
  /** slow surface current, px/s */
  current: { x: number; y: number }
  /** where koi touched the surface this step (ripples + bubbles) */
  events: { x: number; y: number }[]
}

const isShark = (s: FishSpecies) => s === 'hammerhead' || s === 'leopard' || s === 'reef'
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

function prefillPath(f: Fish, rand: () => number, bendAmount: number) {
  const path: number[] = []
  const bend = (rand() - 0.5) * bendAmount
  const n = Math.ceil((f.length * 1.3) / 3)
  for (let i = n; i >= 0; i--) {
    const d = i * 3
    const a = f.heading + bend * (d / f.length) * 0.8
    path.push(f.x - Math.cos(a) * d, f.y - Math.sin(a) * d)
  }
  f.path = path
}

/** Koi markings by variety, in body coordinates so they bend with the fish. */
function koiPattern(rand: () => number, variety: KoiVariety): [number, number, number, number][] {
  const p: [number, number, number, number][] = []
  const blobs = (n: number, s0: number, s1: number, lat: number, r0: number, r1: number, flag: number) => {
    for (let i = 0; i < n; i++) p.push([lerp(s0, s1, rand()), (rand() * 2 - 1) * lat, lerp(r0, r1, rand()), flag])
  }
  switch (variety) {
    case 'kohaku': // white with large red patches, often a red head
      p.push([0.08, (rand() - 0.5) * 0.4, 0.07, P_RED])
      blobs(3 + Math.floor(rand() * 2), 0.2, 0.68, 0.7, 0.06, 0.1, P_RED)
      break
    case 'sanke': // kohaku plus small black spots
      blobs(3, 0.12, 0.65, 0.7, 0.05, 0.09, P_RED)
      blobs(5, 0.18, 0.7, 0.9, 0.015, 0.03, P_BLACK)
      break
    case 'showa': // black base, red and white patches
      blobs(3, 0.06, 0.6, 0.7, 0.06, 0.09, P_RED)
      blobs(3, 0.15, 0.75, 0.8, 0.04, 0.07, P_WHITE)
      break
    case 'shiro': // white with black patches
      blobs(4, 0.12, 0.72, 0.85, 0.035, 0.07, P_BLACK)
      break
    case 'ogon': // solid metallic gold, a lighter head
      p.push([0.06, 0, 0.06, P_WHITE])
      break
  }
  return p
}

function makeFish(
  rand: () => number,
  species: FishSpecies,
  length: number,
  x: number,
  y: number,
  heading: number,
  ghost: boolean,
  variety?: KoiVariety,
): Fish {
  const m = MOTION[species]
  const spots: [number, number, number, number][] = []
  if (species === 'leopard') for (let i = 0; i < 26; i++) spots.push([0.12 + rand() * 0.7, rand() * 2 - 1, 0.012 + rand() * 0.016, 0])
  const kv: KoiVariety = variety ?? (['kohaku', 'kohaku', 'sanke', 'sanke', 'showa', 'ogon'] as const)[Math.floor(rand() * 6)]
  if (species === 'koi') spots.push(...koiPattern(rand, kv))
  // cod: dark brown mottling all over the back
  if (species === 'cod') for (let i = 0; i < 22; i++) spots.push([0.1 + rand() * 0.72, rand() * 1.8 - 0.9, 0.014 + rand() * 0.02, P_BLACK])
  const speed = (ghost ? 0.55 : 1) * lerp(m.cruise[0], m.cruise[1], rand())
  const f: Fish = {
    x,
    y,
    heading,
    v: speed,
    vTarget: speed,
    speed,
    angVel: 0,
    mode: 'cruise',
    modeLeft: rand() * 3,
    ampScale: MODE_AMP.cruise,
    beat: m.beatBase + (m.beatGain * speed) / length,
    roll: 0,
    wanderA: 0,
    retargetIn: 0,
    tx: x + Math.cos(heading) * 300,
    ty: y + Math.sin(heading) * 300,
    exiting: false,
    scatterA: 0,
    scatterLeft: 0,
    length,
    species,
    phase: rand() * Math.PI * 2,
    path: [],
    spots,
    ghost,
    group: -1,
    variety: kv,
    depth: 0,
    depthBase: ghost ? 0 : species === 'koi' || species === 'kodama' ? rand() * 0.25 : species === 'minnow' || species === 'saury' || species === 'mackerel' ? 0.15 + rand() * 0.4 : species === 'cod' ? 0.35 + rand() * 0.2 : 0.1 + rand() * 0.45,
    brake: 0,
    prevV: speed,
    orbit: null,
    butterfly: false,
    rippleCd: rand() * 2,
    pers: 0.8 + rand() * 0.45,
    accV: 0,
    snap: 0,
    leader: null,
    followSide: 1,
    nibble: null,
    surface: 0,
    midX: x,
    midY: y,
  }
  f.depth = f.depthBase
  prefillPath(f, rand, species === 'minnow' || species === 'saury' ? 0.6 : 1.6)
  return f
}

/** A start position + heading either inside the view or just off one edge, aimed inward. */
function placement(rand: () => number, w: number, h: number, margin: number, inside: boolean) {
  if (inside) return { x: w * (0.1 + rand() * 0.8), y: h * (0.1 + rand() * 0.8), heading: rand() * Math.PI * 2 }
  const edge = Math.floor(rand() * 4)
  const x = edge === 0 ? -margin : edge === 1 ? w + margin : rand() * w
  const y = edge === 2 ? -margin : edge === 3 ? h + margin : rand() * h
  const heading = Math.atan2(h * (0.25 + rand() * 0.5) - y, w * (0.25 + rand() * 0.5) - x) + (rand() - 0.5) * 0.6
  return { x, y, heading }
}

/** Pick a waypoint, preferring open water ahead; sometimes leave the screen. */
function pickWaypoint(
  from: { x: number; y: number; heading: number },
  rand: () => number,
  w: number,
  h: number,
  others: Fish[],
  self?: Fish,
) {
  if (rand() < 0.12) {
    const a = from.heading + (rand() - 0.5) * 1.0
    return { x: from.x + Math.cos(a) * (w + h), y: from.y + Math.sin(a) * (w + h), exiting: true }
  }
  let best = -Infinity
  let bx = w / 2
  let by = h / 2
  for (let k = 0; k < 6; k++) {
    const x = w * (0.1 + rand() * 0.8)
    const y = h * (0.1 + rand() * 0.8)
    let d = 1e9
    for (const o of others) if (o !== self && !o.ghost) d = Math.min(d, Math.hypot(o.x - x, o.y - y), Math.hypot(o.tx - x, o.ty - y))
    // prefer points roughly ahead: fish rarely reverse on the spot
    const ahead = Math.cos(Math.atan2(y - from.y, x - from.x) - from.heading)
    const score = Math.min(d, 400) + ahead * 160
    if (score > best) {
      best = score
      bx = x
      by = y
    }
  }
  return { x: bx, y: by, exiting: false }
}

/** Switch swim mode when the current one runs out (burst → glide → …). */
function nextMode(f: Fish, rand: () => number) {
  const m = MOTION[f.species]
  if (!m.burstGlide) {
    // sharks: steady cruising with slow, subtle speed changes, now and then a slow patrol
    const r = rand()
    if (r < 0.08) {
      f.mode = 'burst'
      f.vTarget = f.speed * m.burstMul
      f.modeLeft = 1.5 + rand() * 1.5
    } else if (r < 0.32 && !f.ghost) {
      f.mode = 'cruise'
      f.vTarget = f.speed * (0.48 + rand() * 0.14)
      f.modeLeft = (6 + rand() * 7) * f.pers
    } else {
      f.mode = 'cruise'
      f.vTarget = f.speed * (0.82 + rand() * 0.32)
      f.modeLeft = (3 + rand() * 5) * f.pers
    }
    return
  }
  const koi = koiLike(f.species) || f.species === 'cod'
  if (f.mode === 'burst') {
    f.mode = 'glide'
    f.modeLeft = f.kjExit ? 0.3 + rand() * 0.4 : koi ? 1.1 + rand() * 1.8 : 0.35 + rand() * 0.6
  } else if (f.mode === 'glide' && !f.kjExit && rand() < m.hoverChance) {
    f.mode = 'hover'
    f.vTarget = 3 + rand() * 6
    f.modeLeft = (2.5 + rand() * 4) * f.pers
    // a hovering koi sometimes rises to gulp at the surface
    if (koi && !f.nibble && !f.kjExit && rand() < 0.35) f.nibble = { x: f.x, y: f.y, px: NaN, py: NaN, left: f.modeLeft, feeding: true, gulp: 0.3, age: 0 }
  } else if (f.mode === 'glide' && koi && rand() < 0.35) {
    f.mode = 'cruise'
    f.vTarget = f.speed * (0.8 + rand() * 0.3)
    f.modeLeft = 1.5 + rand() * 2.5
  } else {
    f.mode = 'burst'
    f.vTarget = f.speed * m.burstMul * (0.8 + rand() * 0.4)
    f.modeLeft = koi ? 0.35 + rand() * 0.45 : 0.15 + rand() * 0.25
  }
  f.modeLeft *= f.mode === 'burst' ? 1 : f.pers
  // followers keep up: faster when they've fallen behind, easier when close
  const ld = f.leader
  if (ld && f.mode !== 'glide') {
    const d = Math.hypot(ld.x - f.x, ld.y - f.y)
    f.vTarget *= clamp(d / (f.length * 1.3), 0.7, 1.6)
  }
}

/** Kick a fish into a fast burst away from a point. */
function startle(f: Fish, awayX: number, awayY: number, rand: () => number, strength = 1) {
  const m = MOTION[f.species]
  f.scatterA = Math.atan2(f.y - awayY, f.x - awayX) + (rand() - 0.5) * 1.2
  f.scatterLeft = 0.5 + rand() * 0.4
  f.nibble = null // a scare ends any feeding
  f.mode = 'burst'
  f.vTarget = f.speed * m.burstMul * (1 + 0.3 * strength)
  f.modeLeft = 0.4 + rand() * 0.3
}

function stepFish(f: Fish, dt: number, speedMul: number, world: World, layer: Fish[]) {
  const { w, h, rand } = world
  const m = MOTION[f.species]
  const L = f.length
  const hx = Math.cos(f.heading)
  const hy = Math.sin(f.heading)

  // ---- swim mode / speed
  f.modeLeft -= dt
  if (f.modeLeft <= 0 && !(f.nibble?.feeding && f.mode === 'hover')) nextMode(f, rand)
  if (f.mode === 'glide') {
    f.v *= Math.exp(-dt / m.glideTau)
    f.accV *= Math.exp(-dt * 4)
  } else {
    // critically damped speed spring: accelerations ramp in and out instead of snapping
    const wn = (f.species === 'minnow' || f.species === 'saury' || f.species === 'mackerel' ? 4.5 : koiLike(f.species) ? 2.0 : 1.0) * (f.scatterLeft > 0 || f.snap > 0 ? 2.5 : 1)
    f.accV += (wn * wn * (f.vTarget - f.v) - 2 * wn * f.accV) * dt
    f.accV = clamp(f.accV, -m.accel * 1.5, m.accel * 1.5)
    f.v = Math.max(0, f.v + f.accV * dt)
  }
  const shark = isShark(f.species)
  if (f.snap > 0) f.snap -= dt
  else if (shark && !f.ghost && !f.exiting && f.x > w * 0.15 && f.x < w * 0.85 && f.y > h * 0.15 && f.y < h * 0.85 && rand() < dt / 50) {
    // a rare, sudden change of mind: a quick hard turn and a push of speed
    const a = f.heading + (rand() < 0.5 ? -1 : 1) * (1.4 + rand() * 0.9)
    f.snap = 1.6
    f.scatterA = a
    f.scatterLeft = 1.0
    f.mode = 'burst'
    f.vTarget = f.speed * 1.45
    f.modeLeft = 1.8
    f.tx = f.x + Math.cos(a) * 450
    f.ty = f.y + Math.sin(a) * 450
    f.retargetIn = 3 + rand() * 2
  }

  // ---- steering: sum of desired-direction vectors
  let dx = 0
  let dy = 0
  const add = (vx: number, vy: number, wgt: number) => {
    const l = Math.hypot(vx, vy)
    if (l > 1e-6) {
      dx += (vx / l) * wgt
      dy += (vy / l) * wgt
    }
  }
  const school = f.group >= 0 ? world.schools.get(f.group) : undefined
  let exiting = f.exiting
  if (school && school.n > 1) {
    // boids: cohesion, alignment, separation (within the school) + shared goal
    exiting = school.exiting
    const ccx = (school.cx * school.n - f.x) / (school.n - 1)
    const ccy = (school.cy * school.n - f.y) / (school.n - 1)
    const dc = Math.hypot(ccx - f.x, ccy - f.y)
    add(ccx - f.x, ccy - f.y, clamp((dc - L * 0.8) / (L * 2), 0, 1.6))
    add(school.hx, school.hy, 1.1)
    add(school.tx - f.x, school.ty - f.y, 0.55)
    for (const o of layer) {
      if (o === f || o.group !== f.group) continue
      const d = Math.hypot(o.x - f.x, o.y - f.y)
      const R = L * 0.95
      if (d < R) add(f.x - o.x, f.y - o.y, 2.4 * (1 - d / R))
    }
  } else if (f.leader && !f.nibble) {
    // loose pair / trio: hold a spot behind and beside the leader, roughly matching its heading
    const ld = f.leader
    const lh = ld.heading
    const gx = ld.x - Math.cos(lh) * L * 0.8 - Math.sin(lh) * f.followSide * L * 0.68
    const gy = ld.y - Math.sin(lh) * L * 0.8 + Math.cos(lh) * f.followSide * L * 0.68
    const d = Math.hypot(gx - f.x, gy - f.y)
    add(gx - f.x, gy - f.y, clamp(d / (L * 0.6), 0.25, 1.5))
    add(Math.cos(lh), Math.sin(lh), 0.45)
    exiting = f.exiting = ld.exiting
    // join the leader when it stops to feed
    if (ld.nibble?.feeding && !Number.isNaN(ld.nibble.px) && rand() < dt * 0.6) {
      const a = Math.atan2(ld.nibble.y - ld.nibble.py, ld.nibble.x - ld.nibble.px) + f.followSide * (0.7 + rand() * 0.5)
      const pr = Math.hypot(ld.nibble.x - ld.nibble.px, ld.nibble.y - ld.nibble.py)
      f.nibble = { x: ld.nibble.px + Math.cos(a) * pr, y: ld.nibble.py + Math.sin(a) * pr, px: ld.nibble.px, py: ld.nibble.py, left: 3 + rand() * 4, feeding: false, gulp: 0.5, age: 0 }
    }
  } else {
    f.retargetIn -= dt
    if (!f.nibble && (f.retargetIn <= 0 || Math.hypot(f.tx - f.x, f.ty - f.y) < L * 0.6)) {
      f.retargetIn = 4 + rand() * 5
      const pads = world.pads
      if (f.species === 'koi' && pads.length && rand() < 0.3) {
        // swim to a lily pad and nibble at its edge
        const near = pads
          .map((p) => ({ p, d: Math.hypot(p.x - f.x, p.y - f.y) }))
          .sort((a, b) => a.d - b.d)
          .slice(0, 3)
        const { p, d } = near[Math.floor(rand() * near.length)]
        const k = (p.r * 0.85) / Math.max(1, d)
        f.nibble = { x: p.x + (f.x - p.x) * k, y: p.y + (f.y - p.y) * k, px: p.x, py: p.y, left: (3 + rand() * 5) * f.pers, feeding: false, gulp: 0.4, age: 0 }
        f.exiting = exiting = false
      } else {
        const wp = pickWaypoint(f, rand, w, h, layer, f)
        f.tx = wp.x
        f.ty = wp.y
        f.exiting = exiting = wp.exiting
      }
    }
    // (a fish on its way out of the pond heads there firmly)
    if (!f.nibble) add(f.tx - f.x, f.ty - f.y, f.kjExit ? 2.6 : f.mode === 'hover' ? 0.25 : 1)
  }
  const nb = f.nibble
  if (nb) {
    const pad = !Number.isNaN(nb.px)
    if (!nb.feeding) {
      // approach: slow down near the pad; give up if it takes too long
      const d = Math.hypot(nb.x - f.x, nb.y - f.y)
      nb.age += dt
      if (nb.age > 20) f.nibble = null
      if (f.mode === 'hover') {
        f.mode = 'cruise'
        f.vTarget = f.speed * 0.9
        f.modeLeft = 2
      }
      add(nb.x - f.x, nb.y - f.y, d < L * 2 ? 2.2 : 1.8)
      if (d < L * 0.9) {
        f.mode = 'cruise'
        f.vTarget = Math.min(f.vTarget, 10 + d * 0.15)
        f.modeLeft = 1
      }
      if (d < L * 0.3) {
        nb.feeding = true
        f.mode = 'hover'
        f.vTarget = 2.5
        f.modeLeft = nb.left
      }
    } else {
      // feeding: nose to the pad edge (or just hang at the surface), mouth working
      if (pad) add(nb.px - f.x, nb.py - f.y, 1.2)
      nb.left -= dt
      nb.gulp -= dt
      if (nb.gulp <= 0) {
        nb.gulp = 0.7 + rand() * 1.1
        world.events.push({ x: f.x + Math.cos(f.heading) * L * 0.06, y: f.y + Math.sin(f.heading) * L * 0.06 })
      }
      if (nb.left <= 0) {
        f.nibble = null
        f.mode = 'cruise'
        f.vTarget = f.speed * 0.8
        f.modeLeft = 2
        f.retargetIn = 0
      }
    }
  }
  f.surface += ((nb?.feeding ? 1 : 0) - f.surface) * Math.min(1, dt * 0.9)
  // wander: a slowly drifting offset angle (smooth random walk)
  f.wanderA = clamp(f.wanderA + (rand() * 2 - 1) * m.wander * f.pers * Math.sqrt(dt) * 1.6, -0.9, 0.9) * Math.exp(-dt * 0.3)
  add(Math.cos(f.heading + f.wanderA), Math.sin(f.heading + f.wanderA), nb?.feeding ? 0.15 : 0.6)
  if (f.scatterLeft > 0) {
    f.scatterLeft -= dt
    add(Math.cos(f.scatterA), Math.sin(f.scatterA), 3.2)
  }

  // other fish: keep clear (other schools / species); small fish flee sharks
  for (const o of layer) {
    if (o === f || (f.group >= 0 && o.group === f.group)) continue
    // nearest of the other fish's head and mid-body
    let ox = o.x - f.x
    let oy = o.y - f.y
    let d = Math.hypot(ox, oy)
    const mx = o.midX - f.x
    const my = o.midY - f.y
    const dm = Math.hypot(mx, my)
    if (dm < d) {
      ox = mx
      oy = my
      d = dm
    }
    const prey = !isShark(f.species) && isShark(o.species)
    const pair = f.leader === o || o.leader === f || (f.leader !== null && f.leader === o.leader)
    const R = prey ? o.length * 0.65 + L * 0.6 : (L + o.length) * (pair ? 0.42 : 0.5)
    if (d < R && d > 1e-3) {
      const k = 1 - d / R
      // steer sideways rather than straight back: pick the side that's already turning away
      const side = ox * -hy + oy * hx > 0 ? -1 : 1
      add(-hy * side - (ox / d) * 0.6, hx * side - (oy / d) * 0.6, (prey ? 2.4 : 2.3) * k * k * clamp(o.length / L, 0.3, 1.5))
      if (prey && d < o.length * 0.7 && f.scatterLeft <= 0 && rand() < dt * 3) startle(f, o.x, o.y, rand, 0.6)
      // soft collision: bodies at about the same depth don't pass through each other
      const minD = (SHAPES[f.species].girth * L + SHAPES[o.species].girth * o.length) * 1.25 + 6
      if (!f.ghost && d < minD && Math.abs(f.depth - o.depth) < 0.3) {
        const push = (minD - d) * Math.min(1, dt * 10)
        f.x -= (ox / d) * push
        f.y -= (oy / d) * push
      }
    }
  }

  if (!f.ghost) {
    // obstacles (rocks firmly, lily pads loosely): look ahead and slide around them
    const look = L * 0.5 + f.v * 1.1
    const px = f.x + hx * look
    const py = f.y + hy * look
    for (const ob of world.obstacles) {
      if (ob.pad && nb) continue
      const firm = isShark(f.species) ? ob.firm * 0.35 : ob.firm
      if (firm <= 0) continue
      const d = Math.hypot(px - ob.x, py - ob.y)
      const R = ob.r + L * 0.35
      if (d < R) {
        const side = (ob.x - f.x) * -hy + (ob.y - f.y) * hx > 0 ? -1 : 1
        add(-hy * side, hx * side, 2.2 * firm * (1 - d / R))
      }
    }
    // pointer: everyone eases away; quick flicks of the cursor startle small fish
    const p = world.pointer
    if (p?.active) {
      const d = Math.hypot(f.x - p.x, f.y - p.y)
      const pv = Math.hypot(p.vx, p.vy)
      if (f.species === 'koi') {
        // koi are curious: they drift over to a calm cursor and hang near it; a fast flick spooks them
        const R = 460 * f.pers
        if (d < R) {
          if (pv > 700 && d < 220 && f.scatterLeft <= 0) startle(f, p.x, p.y, rand, 0.4)
          else if (pv < 450 && !f.nibble && !f.kjExit) {
            if (d > L * 0.55) add(p.x - f.x, p.y - f.y, 0.5 + 1.4 * (1 - d / R))
            else add(f.x - p.x, f.y - p.y, 0.8)
            if (d < L * 1.3 && f.mode !== 'glide') f.vTarget = Math.min(f.vTarget, 6 + d * 0.08)
          }
        }
      } else if (f.species === 'minnow' || f.species === 'saury' || f.species === 'mackerel') {
        const R = 230 + L
        if (d < R) {
          add(f.x - p.x, f.y - p.y, 3.4 * (1 - d / R))
          if ((pv > 250 || d < 90) && f.scatterLeft <= 0 && rand() < dt * 6) startle(f, p.x, p.y, rand)
        }
      } else {
        const R = 150 + L * 0.3
        if (d < R) add(f.x - p.x, f.y - p.y, 0.9 * (1 - d / R))
      }
    }
  }

  // edges: look ahead and turn early instead of bouncing
  if (!exiting) {
    const look = L * 0.8 + f.v * 1.8
    const qx = f.x + hx * look
    const qy = f.y + hy * look
    const mx = Math.max(40, w * 0.05)
    const my = Math.max(40, h * 0.06)
    let ex = 0
    let ey = 0
    if (qx < mx) ex = (mx - qx) / look
    else if (qx > w - mx) ex = (w - mx - qx) / look
    if (qy < my) ey = (my - qy) / look
    else if (qy > h - my) ey = (h - my - qy) / look
    if (ex || ey) add(ex, ey, 2.6 * Math.min(1.5, Math.hypot(ex, ey) * 2))
  }

  // ---- turn toward the desired heading with limited angular speed / acceleration
  if (dx || dy) {
    const err = wrapAngle(Math.atan2(dy, dx) - f.heading)
    // tighter turns need speed; hovering fish still pivot slowly
    const snap = f.snap > 0 ? 1 : 0
    const maxW = Math.max(f.v, f.speed * 0.35) / (m.turnRadius * (1 - 0.35 * snap) * L)
    const target = clamp(err * 2.2, -maxW, maxW)
    const aa = m.angAccel * (1 + 2.5 * snap)
    f.angVel += clamp(target - f.angVel, -aa * dt, aa * dt)
  } else {
    f.angVel *= Math.exp(-dt * 2)
  }
  f.heading += f.angVel * dt * speedMul
  f.x += Math.cos(f.heading) * f.v * speedMul * dt
  f.y += Math.sin(f.heading) * f.v * speedMul * dt
  // everything drifts a little with the pond's slow current
  const drift = f.ghost ? 0.5 : 1
  f.x += world.current.x * drift * speedMul * dt
  f.y += world.current.y * drift * speedMul * dt

  bodyUpdate(f, dt, speedMul, MODE_AMP[f.mode] + Math.min(0.15, Math.abs(f.angVel) * 0.12), f.mode === 'glide', f.mode === 'hover')
}

/** Tail beat, amplitude, banking, fin flare, and the head's path (which the body follows). */
function bodyUpdate(f: Fish, dt: number, speedMul: number, ampTarget: number, gliding: boolean, hovering: boolean) {
  const m = MOTION[f.species]
  const L = f.length
  // frequency follows speed, amplitude follows the swim mode
  const beatTarget = Math.min(m.beatMax, m.beatBase + (m.beatGain * f.v) / L) * (gliding ? 0.4 : 1)
  f.beat += (beatTarget - f.beat) * Math.min(1, dt * 3)
  f.ampScale += (ampTarget - f.ampScale) * Math.min(1, dt * 4)
  f.phase += dt * Math.PI * 2 * f.beat * speedMul
  f.roll += (clamp((f.v * f.angVel) / 70, -1, 1) - f.roll) * Math.min(1, dt * 3)
  // slowing down (or hovering) flares the pectoral fins
  const decel = dt > 0 ? (f.prevV - f.v) / dt : 0
  f.brake += (clamp(decel / 30, 0, 1) + (hovering ? 0.45 : 0) - f.brake) * Math.min(1, dt * 5)
  f.prevV = f.v

  const pth = f.path
  const lx = pth[pth.length - 2]
  const ly = pth[pth.length - 1]
  if (Math.hypot(f.x - lx, f.y - ly) >= Math.min(3, L / 30)) pth.push(f.x, f.y)
  // trim history longer than the body needs
  let acc = 0
  for (let i = pth.length - 2; i >= 2; i -= 2) {
    acc += Math.hypot(pth[i] - pth[i - 2], pth[i + 1] - pth[i - 1])
    if (acc > L * 1.4) {
      pth.splice(0, i - 2)
      break
    }
  }
}

/** Sample the body spine: points + unit normals at arc fractions s. */
function sampleSpine(sh: Fish, n: number, sMax: number) {
  const pts = new Float32Array(n * 4) // x, y, nx, ny
  const wave = MOTION[sh.species]
  const p = sh.path
  const L = sh.length
  let i = p.length - 2
  let acc = 0
  // the newest path point lags the head a little — start from the head itself
  let ax = sh.x
  let ay = sh.y
  let bx = p[i]
  let by = p[i + 1]
  let seg = Math.hypot(bx - ax, by - ay)
  for (let k = 0; k < n; k++) {
    const s = (k / (n - 1)) * sMax
    const target = s * L
    while (acc + seg < target && i >= 2) {
      acc += seg
      ax = bx
      ay = by
      i -= 2
      bx = p[i]
      by = p[i + 1]
      seg = Math.hypot(bx - ax, by - ay)
    }
    let x: number, y: number, tx: number, ty: number
    if (seg > 1e-6) {
      const f = clamp((target - acc) / seg, 0, 4)
      x = ax + (bx - ax) * f
      y = ay + (by - ay) * f
      tx = (ax - bx) / seg
      ty = (ay - by) / seg
    } else {
      tx = Math.cos(sh.heading)
      ty = Math.sin(sh.heading)
      x = sh.x - tx * target
      y = sh.y - ty * target
    }
    // travelling body wave: ~zero at the head, growing toward the tail, moving backward
    const off = L * wave.amp * sh.ampScale * (0.05 + 0.95 * Math.pow(s / sMax, wave.stiffness)) * Math.sin(sh.phase - s * wave.waveLen * Math.PI * 2)
    pts[k * 4] = x - ty * off
    pts[k * 4 + 1] = y + tx * off
  }
  // normals from the displaced spine so the outline follows the wave
  for (let k = 0; k < n; k++) {
    const a = Math.max(0, k - 1)
    const b = Math.min(n - 1, k + 1)
    const tx = pts[a * 4] - pts[b * 4]
    const ty = pts[a * 4 + 1] - pts[b * 4 + 1]
    const l = Math.hypot(tx, ty) || 1
    pts[k * 4 + 2] = -ty / l
    pts[k * 4 + 3] = tx / l
  }
  return pts
}

// ---------------------------------------------------------------- vector drawing (into the 2×2-per-cell fields)

const SPINE_N = 30
const SPINE_MAX = 0.9

// butterfly koi proportions, as fractions of the whole length (body + tail streamers)
const BF_N = 48
const BF_MAX = 1.1 // spine sampled a little past L for the wispy streamer tips
const BF_BODY = 0.5 // the body ends here; the rest is fins

/** Half body width of a butterfly koi (fraction of L), s = 0 snout .. BF_BODY. */
function butterflyHalfWidth(s: number) {
  const head = Math.sqrt(clamp(s / 0.11, 0, 1))
  const taper = 1 - smoothstep(0.17, BF_BODY, s) * 0.8
  return 0.058 * (0.3 + 0.7 * head) * taper
}

/**
 * Butterfly koi (the Enten ring): a slender body, big translucent pectoral fans,
 * and a long veil tail that splits into two streamers and flows along the path.
 * Fins are drawn first with partial alpha (so their far ends turn into sparse edge
 * glyphs), then the opaque body on top — partial alpha never mixes two identities.
 */
function drawButterfly(ctx: CanvasRenderingContext2D, sh: Fish) {
  const L = sh.length
  const sp = sampleSpine(sh, BF_N, BF_MAX)
  const at = (s: number) => {
    const f = clamp(s / BF_MAX, 0, 1) * (BF_N - 1)
    const k = Math.min(BF_N - 2, Math.floor(f))
    const u = f - k
    const o = k * 4
    return {
      x: sp[o] + (sp[o + 4] - sp[o]) * u,
      y: sp[o + 1] + (sp[o + 5] - sp[o + 1]) * u,
      nx: sp[o + 2] + (sp[o + 6] - sp[o + 2]) * u,
      ny: sp[o + 3] + (sp[o + 7] - sp[o + 3]) * u,
    }
  }
  const code = speciesG('koi', KOI_VARIETIES.indexOf(sh.variety))
  const fill = (shade: number, flag = 0) => `rgb(${Math.round(clamp(shade, 0, 1) * 255)},${code},${flag})`
  const roll = sh.roll
  const slim = 1 - 0.12 * Math.abs(roll)
  const hw = (s: number) => butterflyHalfWidth(s) * slim
  const ph = sh.phase
  /** a ribbon between two lateral offset functions (px), s0 → s1 */
  const ribbon = (s0: number, s1: number, outer: (s: number) => number, inner: (s: number) => number, steps = 10) => {
    ctx.beginPath()
    for (let i = 0; i <= steps; i++) {
      const s = s0 + ((s1 - s0) * i) / steps
      const q = at(s)
      const o = outer(s)
      if (i === 0) ctx.moveTo(q.x + q.nx * o, q.y + q.ny * o)
      else ctx.lineTo(q.x + q.nx * o, q.y + q.ny * o)
    }
    for (let i = steps; i >= 0; i--) {
      const s = s0 + ((s1 - s0) * i) / steps
      const q = at(s)
      const o = inner(s)
      ctx.lineTo(q.x + q.nx * o, q.y + q.ny * o)
    }
    ctx.closePath()
    ctx.fill()
  }

  // ---- tail: a wide veil from the body's end that splits into two long streamers.
  // Each lobe flutters a beat behind the body wave; alpha falls off toward the tips.
  const T0 = 0.4
  for (const side of [-1, 1]) {
    // lateral reach of the veil edge (fraction of L)
    const reach = (s: number) => {
      const u = clamp((s - T0) / (BF_MAX - T0), 0, 1)
      const spread = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.15)), 0.6) * 0.085 * (1 - 0.35 * u)
      const flutter = Math.sin(ph * 0.9 - s * 13 + side * 0.8) * 0.014 * u
      return hw(Math.min(s, BF_BODY)) + spread + flutter
    }
    // the fork: the inner edge parts from the midline toward the tips
    const fork = (s: number) => smoothstep(0.7, BF_MAX, s) * 0.03 + Math.sin(ph * 0.9 - s * 13 + side) * 0.006 * smoothstep(0.7, BF_MAX, s)
    const segs = 6
    for (let k = 0; k < segs; k++) {
      const s0 = T0 + ((BF_MAX - T0) * k) / segs
      const s1 = T0 + ((BF_MAX - T0) * (k + 1)) / segs + 0.004
      ctx.globalAlpha = lerp(0.85, 0.24, k / (segs - 1))
      ctx.fillStyle = fill(lerp(0.74, 0.5, k / segs), FLAG_FIN)
      ribbon(s0, s1, (s) => side * reach(s) * L, (s) => side * fork(s) * L)
    }
    // two thin filaments trailing past the veil: the wispiest part
    ctx.globalAlpha = 0.4
    ctx.strokeStyle = fill(0.7, FLAG_FIN)
    ctx.lineWidth = Math.max(2, L * 0.006)
    ctx.beginPath()
    for (let i = 0; i <= 12; i++) {
      const s = 0.72 + (0.36 * i) / 12
      const q = at(s)
      const o = side * L * (reach(s) * 0.55 + Math.sin(ph * 0.9 - s * 16 + side * 2) * 0.01)
      if (i === 0) ctx.moveTo(q.x + q.nx * o, q.y + q.ny * o)
      else ctx.lineTo(q.x + q.nx * o, q.y + q.ny * o)
    }
    ctx.stroke()
  }

  // ---- dorsal veil: shows as a ribbon along the back behind the body
  ctx.globalAlpha = 0.7
  ctx.fillStyle = fill(0.92, FLAG_FIN)
  ribbon(
    0.3,
    0.62,
    (s) => L * (0.012 + Math.sin(ph * 0.9 - s * 11) * 0.008),
    (s) => L * (-0.012 + Math.sin(ph * 0.9 - s * 11) * 0.008),
    8,
  )

  // ---- pectoral fans: large, swept back, slowly paddling; a soft trailing edge
  const brake = sh.brake
  for (const side of [-1, 1]) {
    const sR = 0.115
    const q = at(sR)
    const b = at(sR + 0.04)
    const tl = Math.hypot(b.x - q.x, b.y - q.y) || 1
    const bx = (b.x - q.x) / tl
    const by = (b.y - q.y) / tl
    const a = 0.85 + 0.35 * brake + Math.sin(ph * 0.5 + side * 1.3) * 0.16 - roll * side * 0.25
    const dx = bx * Math.cos(a) + q.nx * side * Math.sin(a)
    const dy = by * Math.cos(a) + q.ny * side * Math.sin(a)
    const len = L * 0.15
    const rx = q.x + q.nx * side * hw(sR) * L * 0.8
    const ry = q.y + q.ny * side * hw(sR) * L * 0.8
    const ang = Math.atan2(dy, dx)
    ctx.globalAlpha = 0.9
    ctx.fillStyle = fill(0.82, FLAG_FIN)
    ctx.beginPath()
    ctx.ellipse(rx + dx * len * 0.42, ry + dy * len * 0.42, len * 0.46, len * 0.27, ang, 0, Math.PI * 2)
    ctx.fill()
    // the trailing fringe, bent back by the water
    ctx.globalAlpha = 0.45
    ctx.fillStyle = fill(0.66, FLAG_FIN)
    ctx.beginPath()
    ctx.ellipse(rx + dx * len * 0.78 + bx * len * 0.22, ry + dy * len * 0.78 + by * len * 0.22, len * 0.32, len * 0.2, ang + side * 0.5, 0, Math.PI * 2)
    ctx.fill()
    // pelvic fins: smaller, further back
    const pq = at(0.27)
    const pa = 0.8 + Math.sin(ph * 0.6 + side) * 0.12
    const pdx = bx * Math.cos(pa) + pq.nx * side * Math.sin(pa)
    const pdy = by * Math.cos(pa) + pq.ny * side * Math.sin(pa)
    const pl = L * 0.075
    const px = pq.x + pq.nx * side * hw(0.27) * L * 0.7
    const py = pq.y + pq.ny * side * hw(0.27) * L * 0.7
    ctx.globalAlpha = 0.7
    ctx.fillStyle = fill(0.74, FLAG_FIN)
    ctx.beginPath()
    ctx.ellipse(px + pdx * pl * 0.5, py + pdy * pl * 0.5, pl * 0.55, pl * 0.26, Math.atan2(pdy, pdx), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  // ---- body: opaque, shaded in bands (dark flanks → lit back)
  const outline = (scale: number, s0: number, s1: number, shift = 0) => {
    ctx.beginPath()
    const steps = 22
    for (let i = 0; i <= steps; i++) {
      const s = s0 + ((s1 - s0) * i) / steps
      const q = at(s)
      const wv = hw(s) * L * (scale + shift)
      if (i === 0) ctx.moveTo(q.x + q.nx * wv, q.y + q.ny * wv)
      else ctx.lineTo(q.x + q.nx * wv, q.y + q.ny * wv)
    }
    for (let i = steps; i >= 0; i--) {
      const s = s0 + ((s1 - s0) * i) / steps
      const q = at(s)
      const wv = hw(s) * L * (scale - shift)
      ctx.lineTo(q.x - q.nx * wv, q.y - q.ny * wv)
    }
    ctx.closePath()
  }
  const lit = 0.05 * Math.abs(roll)
  const bands: [number, number, number, number, number][] = [
    [1, 0, BF_BODY, 0, 0.46],
    [0.7, 0.01, BF_BODY * 0.92, 0.12, 0.64 + lit],
    [0.42, 0.04, BF_BODY * 0.76, 0.22, 0.83 + lit],
    [0.2, 0.08, BF_BODY * 0.6, 0.3, 0.98],
  ]
  for (const [scale, s0, s1, shift, shade] of bands) {
    ctx.fillStyle = fill(shade)
    outline(scale, s0, s1, roll * shift)
    ctx.fill()
  }
  if (sh.spots.length) {
    // pattern spots were laid out for a normal koi body (0..0.9): squeeze them onto this one
    const k = BF_BODY / 0.82
    for (const [scale, s0, s1, shift, shade] of [bands[0], bands[2]]) {
      ctx.save()
      outline(scale, s0, s1, roll * shift)
      ctx.clip()
      for (const [s, lat, r, flag] of sh.spots) {
        const sb = s * k
        const q = at(sb)
        const wv = hw(sb) * L * lat
        ctx.fillStyle = fill(shade + 0.14, flag)
        ctx.beginPath()
        ctx.ellipse(q.x + q.nx * wv, q.y + q.ny * wv, r * k * L * 1.3, r * k * L * 1.05, Math.atan2(q.ny, q.nx) + Math.PI / 2, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }
  }
  // ---- eyes and barbels
  ctx.fillStyle = fill(0.12)
  for (const side of [-1, 1]) {
    const q = at(0.04)
    const wv = side * hw(0.04) * L * 0.62
    ctx.beginPath()
    ctx.arc(q.x + q.nx * wv, q.y + q.ny * wv, Math.max(1.6, L * 0.008), 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawFish(ctx: CanvasRenderingContext2D, sh: Fish, useDepth: boolean) {
  if (sh.butterfly) {
    drawButterfly(ctx, sh)
    return
  }
  const L = sh.length
  const shape = SHAPES[sh.species]
  const motion = MOTION[sh.species]
  const koi = koiLike(sh.species)
  const shark = isShark(sh.species)
  const sp = sampleSpine(sh, SPINE_N, SPINE_MAX)
  const at = (s: number) => {
    const f = clamp(s / SPINE_MAX, 0, 1) * (SPINE_N - 1)
    const k = Math.min(SPINE_N - 2, Math.floor(f))
    const u = f - k
    const o = k * 4
    return {
      x: sp[o] + (sp[o + 4] - sp[o]) * u,
      y: sp[o + 1] + (sp[o + 5] - sp[o + 1]) * u,
      nx: sp[o + 2] + (sp[o + 6] - sp[o + 2]) * u,
      ny: sp[o + 3] + (sp[o + 7] - sp[o + 3]) * u,
    }
  }
  // green = species ×40 (+ koi variety ×4), red = lighting, blue = fin / pattern flag
  const code = speciesG(sh.species, sh.species === 'koi' ? KOI_VARIETIES.indexOf(sh.variety) : 0)
  const dim = useDepth && !sh.ghost ? 1 - 0.4 * sh.depth : 1
  const fill = (shade: number, flag = 0) => `rgb(${Math.round(clamp(shade * dim, 0, 1) * 255)},${code},${flag})`

  // banking into a turn: the silhouette narrows and the lit ridge slides toward the inside
  const roll = sh.ghost ? 0 : sh.roll
  const brake = sh.ghost ? 0 : sh.brake
  const slim = (1 - 0.18 * Math.abs(roll)) * (useDepth && !sh.ghost ? 1 - 0.1 * sh.depth : 1)
  const hw = (s: number) => bodyHalfWidth(s, sh.species) * slim
  const outline = (scale: number, s0: number, s1: number, shift = 0) => {
    ctx.beginPath()
    const steps = 24
    for (let i = 0; i <= steps; i++) {
      const s = s0 + ((s1 - s0) * i) / steps
      const q = at(s)
      const wv = hw(s) * L * (scale + shift)
      if (i === 0) ctx.moveTo(q.x + q.nx * wv, q.y + q.ny * wv)
      else ctx.lineTo(q.x + q.nx * wv, q.y + q.ny * wv)
    }
    for (let i = steps; i >= 0; i--) {
      const s = s0 + ((s1 - s0) * i) / steps
      const q = at(s)
      const wv = hw(s) * L * (scale - shift)
      ctx.lineTo(q.x - q.nx * wv, q.y - q.ny * wv)
    }
    ctx.closePath()
  }
  /** a point at body position s, on `side`, `extra` (fraction of L) beyond the body edge */
  const lateral = (s: number, side: number, extra: number) => {
    const q = at(s)
    const wv = (hw(s) + extra) * L * side
    return [q.x + q.nx * wv, q.y + q.ny * wv] as const
  }
  const tangentBack = (s: number) => {
    const a = at(Math.max(0, s - 0.03))
    const b = at(Math.min(SPINE_MAX, s + 0.03))
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1
    return [(b.x - a.x) / l, (b.y - a.y) / l] as const
  }
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y1)
    ctx.stroke()
  }
  ctx.lineCap = 'round'

  // follow-through: fins and tail lag the body wave and swing out of turns
  const tailPhase = sh.phase - SPINE_MAX * motion.waveLen * Math.PI * 2
  const lag = Math.sin(tailPhase - 1.2) * (0.2 + 0.5 * sh.ampScale) * (koi ? 0.6 : 0.3) - sh.angVel * (koi ? 0.28 : 0.12)

  // ---- kodama: a soft glow around the spirit koi (faint coverage → sparse light edge glyphs)
  if (sh.species === 'kodama' && !sh.ghost) {
    const pulse = 0.5 + 0.5 * Math.sin(sh.phase * 0.23 + L)
    ctx.globalAlpha = 0.16 + 0.1 * pulse
    ctx.fillStyle = fill(0.9, FLAG_FIN)
    outline(2.6 + 0.4 * pulse, -0.06, SPINE_MAX + 0.05)
    ctx.fill()
    ctx.globalAlpha = 1
  }

  // ---- pectoral + pelvic fins (drawn first; the body covers their roots)
  ctx.fillStyle = fill(sh.ghost ? 1 : koi ? 0.6 : 0.46, FLAG_FIN)
  const [p0, p1, pt, preach] = shape.pec
  for (const side of [-1, 1]) {
    if (koi) {
      // rounded fans: flare out when braking, paddle gently, tuck on the inside of a turn
      const [bx, by] = tangentBack(0.22)
      const q = at(0.22)
      const a = 0.7 + brake * 0.7 + Math.sin(sh.phase * 0.45 + side) * (0.1 + 0.2 * brake) - roll * side * 0.3
      const dx = bx * Math.cos(a) + q.nx * side * Math.sin(a)
      const dy = by * Math.cos(a) + q.ny * side * Math.sin(a)
      const len = L * preach * (1 + 0.25 * brake)
      const [rx, ry] = lateral(0.22, side, -0.02)
      ctx.beginPath()
      ctx.ellipse(rx + dx * len * 0.55, ry + dy * len * 0.55, len * 0.6, len * 0.32, Math.atan2(dy, dx), 0, Math.PI * 2)
      ctx.fill()
      const [vx, vy] = lateral(0.5, side, -0.02)
      ctx.beginPath()
      ctx.ellipse(vx + bx * len * 0.3 + q.nx * side * len * 0.2, vy + by * len * 0.3 + q.ny * side * len * 0.2, len * 0.32, len * 0.16, Math.atan2(by, bx) + side * 0.5, 0, Math.PI * 2)
      ctx.fill()
      continue
    }
    // sharks / minnows: swept-back, falcate fins; outside fin spreads in a turn, both flare when braking
    const reach = preach * (1 - 0.4 * roll * side) * (1 + 0.3 * brake)
    const tipS = pt - 0.07 * brake + Math.sin(tailPhase) * 0.005
    const [ax, ay] = lateral(p0, side, -0.01)
    const [bx, by] = lateral(p1, side, -0.01)
    const [tx, ty] = lateral(tipS, side, reach)
    ctx.beginPath()
    ctx.moveTo(ax, ay)
    ctx.quadraticCurveTo(...lateral(p0 + 0.05, side, reach * 0.8), tx, ty) // convex leading edge
    ctx.quadraticCurveTo(...lateral((p1 + tipS) / 2, side, reach * 0.28), bx, by) // concave trailing edge
    ctx.closePath()
    ctx.fill()
    if (shape.pelvic) {
      const [px, py] = lateral(0.6, side, -0.005)
      const [qx, qy] = lateral(0.66, side, -0.005)
      const [rx, ry] = lateral(0.71, side, 0.05)
      ctx.beginPath()
      ctx.moveTo(px, py)
      ctx.lineTo(rx, ry)
      ctx.lineTo(qx, qy)
      ctx.closePath()
      ctx.fill()
    }
  }

  // ---- caudal fin: rotated by the lag so it trails the body
  {
    const e = at(SPINE_MAX)
    const [tbx, tby] = tangentBack(SPINE_MAX - 0.03)
    const c = Math.cos(lag)
    const s = Math.sin(lag)
    const bx = tbx * c - tby * s
    const by = tbx * s + tby * c
    const nx = e.nx * c - e.ny * s
    const ny = e.nx * s + e.ny * c
    const [ub, ul, lb, ll] = shape.tail
    const w0 = 0.022 * L
    const P = (back: number, lat: number) => [e.x + bx * back * L + nx * lat * L, e.y + by * back * L + ny * lat * L] as const
    ctx.fillStyle = fill(sh.ghost ? 1 : koi ? 0.58 : 0.48, FLAG_FIN)
    ctx.beginPath()
    ctx.moveTo(e.x + nx * w0, e.y + ny * w0)
    if (koi) {
      // long flowing fan; the trailing edge ripples a beat behind
      const ripple = Math.sin(tailPhase - 2.2) * 0.03
      ctx.quadraticCurveTo(...P(ub * 0.45, ul * 0.75), ...P(ub, ul + ripple))
      ctx.quadraticCurveTo(...P(ub * 0.7, ul * 0.25), ...P(ub * 0.55, -ripple))
      ctx.quadraticCurveTo(...P(lb * 0.7, -ll * 0.25), ...P(lb, -ll + ripple))
      ctx.quadraticCurveTo(...P(lb * 0.45, -ll * 0.75), e.x - nx * w0, e.y - ny * w0)
    } else {
      // heterocercal crescent: long upper lobe, short lower lobe, concave trailing edge
      ctx.quadraticCurveTo(...P(ub * 0.35, ul * 0.6), ...P(ub, ul))
      ctx.quadraticCurveTo(...P(0.06, ul * 0.12), ...P(0.05, 0))
      ctx.quadraticCurveTo(...P(0.06, -ll * 0.3), ...P(lb, -ll))
      ctx.quadraticCurveTo(...P(lb * 0.35, -ll * 0.6), e.x - nx * w0, e.y - ny * w0)
    }
    ctx.closePath()
    ctx.fill()
  }

  // ---- hammerhead cephalofoil
  if (sh.species === 'hammerhead') {
    const h0 = at(0.015)
    const h1 = at(0.075)
    const span = 0.16 * L
    ctx.fillStyle = fill(sh.ghost ? 1 : 0.56)
    ctx.beginPath()
    ctx.moveTo(h0.x + h0.nx * span, h0.y + h0.ny * span)
    ctx.quadraticCurveTo(h0.x - (h1.x - h0.x) * 0.4, h0.y - (h1.y - h0.y) * 0.4, h0.x - h0.nx * span, h0.y - h0.ny * span)
    ctx.lineTo(h1.x - h1.nx * span * 0.78, h1.y - h1.ny * span * 0.78)
    ctx.lineTo(h1.x + h1.nx * span * 0.78, h1.y + h1.ny * span * 0.78)
    ctx.closePath()
    ctx.fill()
  }

  if (sh.ghost) {
    ctx.fillStyle = fill(1)
    outline(1, 0, SPINE_MAX)
    ctx.fill()
    return
  }

  // ---- body: shaded in bands for volume (dark flanks → lit back)
  const lit = 0.05 * Math.abs(roll)
  const bands: [number, number, number, number, number][] = [
    // scale, s0, s1, highlight shift, shade
    [1, 0, SPINE_MAX, 0, 0.44],
    [0.7, 0.02, 0.82, 0.12, 0.62 + lit],
    [0.42, 0.07, 0.66, 0.22, 0.81 + lit],
    [0.2, 0.15, 0.52, 0.3, 0.97],
  ]
  for (const [scale, s0, s1, shift, shade] of bands) {
    // silvery flanks: the outer band takes the silver pattern colour
    ctx.fillStyle = fill(shade, shape.flank && scale === 1 ? P_WHITE : sh.kj ? P_GOLD : 0)
    outline(scale, s0, s1, roll * shift)
    ctx.fill()
  }

  if (sh.species === 'mackerel') {
    // tiger bars: dark wavy lines across the back
    ctx.strokeStyle = fill(0.5, P_BLACK)
    ctx.lineWidth = Math.max(1.2, L * 0.014)
    for (let k = 0; k < 10; k++) {
      const s0 = 0.2 + k * 0.058
      ctx.beginPath()
      for (let j = 0; j <= 6; j++) {
        const lat = -0.8 + (j / 6) * 1.6
        const s = s0 + (j % 2 ? 0.018 : -0.012) + lat * 0.03
        const q = at(s)
        const wv = hw(s) * L * lat
        if (j === 0) ctx.moveTo(q.x + q.nx * wv, q.y + q.ny * wv)
        else ctx.lineTo(q.x + q.nx * wv, q.y + q.ny * wv)
      }
      ctx.stroke()
    }
  } else if (sh.species === 'tuna') {
    // yellow finlets along both sides of the tail stock
    ctx.fillStyle = fill(0.85, P_GOLD)
    for (let s = 0.62; s < 0.86; s += 0.034)
      for (const side of [-1, 1]) {
        ctx.beginPath()
        ctx.moveTo(...lateral(s, side, -0.004))
        ctx.lineTo(...lateral(s + 0.024, side, 0.022))
        ctx.lineTo(...lateral(s + 0.026, side, -0.004))
        ctx.closePath()
        ctx.fill()
      }
  } else if (sh.species === 'saury') {
    // the yellow tip of the beak
    const q = at(0.012)
    ctx.fillStyle = fill(0.95, P_GOLD)
    ctx.beginPath()
    ctx.arc(q.x, q.y, Math.max(1.6, L * 0.014), 0, Math.PI * 2)
    ctx.fill()
  } else if (sh.species === 'cod') {
    // pale lateral lines
    ctx.strokeStyle = fill(0.9, P_WHITE)
    ctx.lineWidth = Math.max(1, L * 0.008)
    for (const side of [-0.62, 0.62]) {
      ctx.beginPath()
      for (let j = 0; j <= 12; j++) {
        const s = 0.14 + j * 0.06
        const q = at(s)
        const wv = hw(s) * L * side * (1 - 0.15 * Math.sin(j * 0.8))
        if (j === 0) ctx.moveTo(q.x + q.nx * wv, q.y + q.ny * wv)
        else ctx.lineTo(q.x + q.nx * wv, q.y + q.ny * wv)
      }
      ctx.stroke()
    }
  }

  if ((koi || sh.spots.some((p) => p[3] > 0)) && sh.spots.length) {
    // pattern patches, clipped to each band and shaded like it, so they keep the volume and bend with the body
    // two clip passes (whole body, then the lit back) keep the volume at half the cost of one per band
    for (const [scale, s0, s1, shift, shade] of [bands[0], bands[2]]) {
      ctx.save()
      outline(scale, s0, s1, roll * shift)
      ctx.clip()
      for (const [s, lat, r, flag] of sh.spots) {
        const q = at(s)
        const wv = hw(s) * L * lat
        ctx.fillStyle = fill(shade + 0.14, flag)
        ctx.beginPath()
        ctx.ellipse(q.x + q.nx * wv, q.y + q.ny * wv, r * L * 1.25, r * L * 0.9, Math.atan2(q.ny, q.nx) + Math.PI / 2, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }
  } else if (sh.spots.length) {
    ctx.fillStyle = fill(0.36)
    for (const [s, lat, r] of sh.spots) {
      const q = at(s)
      const wv = hw(s) * L * lat * 0.85
      ctx.beginPath()
      ctx.ellipse(q.x + q.nx * wv, q.y + q.ny * wv, r * L, r * L * 0.7, Math.atan2(q.ny, q.nx), 0, Math.PI * 2)
      ctx.fill()
    }
  }

  if (shark) {
    // dorsal fin: a raised, bright ridge that leans a little behind the motion
    const dorsal = (s0: number, s1: number, apexS: number, width: number) => {
      const a = at(s0)
      const b = at(s1)
      const c = at(apexS)
      const off = L * (0.012 * Math.sin(tailPhase + 1.6) - 0.012 * sh.angVel)
      ctx.beginPath()
      ctx.moveTo(a.x + a.nx * hw(s0) * L * width, a.y + a.ny * hw(s0) * L * width)
      ctx.lineTo(c.x + c.nx * off, c.y + c.ny * off)
      ctx.lineTo(a.x - a.nx * hw(s0) * L * width, a.y - a.ny * hw(s0) * L * width)
      ctx.lineTo(b.x, b.y)
      ctx.closePath()
      ctx.fill()
    }
    ctx.fillStyle = fill(1, FLAG_FIN)
    dorsal(0.3, 0.46, 0.44, 0.3)
    ctx.fillStyle = fill(0.85, FLAG_FIN)
    dorsal(0.66, 0.72, 0.715, 0.2)
    // gill slits
    if (L > 160) {
      ctx.strokeStyle = fill(0.26)
      ctx.lineWidth = Math.max(1.2, L * 0.005)
      for (let k = 0; k < 5; k++) {
        const s = 0.16 + k * 0.022
        for (const side of [-1, 1]) line(...lateral(s, side, -hw(s) * 0.5), ...lateral(s + 0.012, side, -hw(s) * 0.05))
      }
    }
  }

  if (sh.species === 'tuna' || sh.species === 'cod') {
    // tuna: a dark first dorsal and a yellow second one; cod: three soft dorsal fins
    const ridge = (s0: number, s1: number, apexS: number, width: number) => {
      const a = at(s0)
      const b = at(s1)
      const c = at(apexS)
      const off = L * 0.01 * Math.sin(tailPhase + 1.6)
      ctx.beginPath()
      ctx.moveTo(a.x + a.nx * hw(s0) * L * width, a.y + a.ny * hw(s0) * L * width)
      ctx.lineTo(c.x + c.nx * off, c.y + c.ny * off)
      ctx.lineTo(a.x - a.nx * hw(s0) * L * width, a.y - a.ny * hw(s0) * L * width)
      ctx.lineTo(b.x, b.y)
      ctx.closePath()
      ctx.fill()
    }
    if (sh.species === 'tuna') {
      ctx.fillStyle = fill(0.5, FLAG_FIN)
      ridge(0.28, 0.42, 0.42, 0.25)
      ctx.fillStyle = fill(0.9, P_GOLD)
      ridge(0.5, 0.58, 0.6, 0.18)
    } else {
      ctx.fillStyle = fill(0.75, FLAG_FIN)
      ridge(0.26, 0.36, 0.37, 0.22)
      ridge(0.42, 0.53, 0.54, 0.2)
      ridge(0.58, 0.68, 0.69, 0.18)
    }
  }

  // ---- eyes
  ctx.fillStyle = fill(0.12)
  if (sh.species === 'hammerhead') {
    const h = at(0.03)
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.arc(h.x + h.nx * side * 0.15 * L, h.y + h.ny * side * 0.15 * L, Math.max(1.5, L * 0.01), 0, Math.PI * 2)
      ctx.fill()
    }
  } else if (sh.species !== 'minnow') {
    for (const side of [-1, 1]) {
      const [ex, ey] = lateral(0.075, side, -hw(0.075) * 0.35)
      ctx.beginPath()
      ctx.arc(ex, ey, Math.max(1.5, L * (koi ? 0.014 : 0.009)), 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // ---- cod: a single chin barbel under the snout
  if (sh.species === 'cod') {
    const h = at(0.0)
    const [bx, by] = tangentBack(0.02)
    ctx.strokeStyle = fill(0.75, FLAG_FIN)
    ctx.lineWidth = Math.max(1, L * 0.008)
    const sway = Math.sin(sh.phase * 0.6) * 0.012
    line(h.x, h.y, h.x - bx * L * 0.05 + h.nx * L * sway, h.y - by * L * 0.05 + h.ny * L * sway)
  }
  // ---- koi barbels: two short whiskers at the mouth
  if (sh.species === 'koi') {
    const h = at(0.01)
    const [bx, by] = tangentBack(0.02)
    ctx.strokeStyle = fill(0.7, FLAG_FIN)
    ctx.lineWidth = Math.max(1, L * 0.007)
    for (const side of [-1, 1]) {
      const sway = Math.sin(sh.phase * 0.7 + side) * 0.01
      const x0 = h.x + h.nx * side * hw(0.01) * L * 0.6
      const y0 = h.y + h.ny * side * hw(0.01) * L * 0.6
      line(x0, y0, x0 - bx * L * 0.03 + h.nx * side * L * (0.035 + sway), y0 - by * L * 0.03 + h.ny * side * L * (0.035 + sway))
    }
  }
}

// ---------------------------------------------------------------- pond

/** Lay out pond decorations around the edges, keeping the safe area clear. */
function layoutPond(seed: number, w: number, h: number, safe: SafeArea, cfg: DecorConfig, ring: Ring | null = null): Pond {
  const rand = mulberry32(seed * 31 + 101)
  const lvl = cfg.level
  const sx0 = safe.x * w
  const sy0 = safe.y * h
  const sx1 = (safe.x + safe.w) * w
  const sy1 = (safe.y + safe.h) * h
  // distance (px, approx.) from the Enten orbit
  const ringGap = (x: number, y: number) => {
    if (!ring) return Infinity
    const k = Math.hypot((x - ring.cx) / ring.rx, (y - ring.cy) / ring.ry)
    return Math.abs(k - 1) * Math.min(ring.rx, ring.ry)
  }
  let lantern: Lantern | null = null
  const blocked = (x: number, y: number, r: number) =>
    ((x - (sx0 + sx1) / 2) / ((sx1 - sx0) / 2 + r)) ** 4 + ((y - (sy0 + sy1) / 2) / ((sy1 - sy0) / 2 + r)) ** 4 < 1 || // overlay (rounded, so no rectangular hole)
    (Math.abs(x - w / 2) < 120 + r && y - r < 64) || // top pill
    ringGap(x, y) < r + (ring?.pad ?? 0) || // Enten orbit
    (lantern !== null && Math.hypot(x - lantern.x, y - lantern.y) < r + 62) // the lantern's spot
  if (cfg.extras && lvl >= 3) {
    // a stone lantern on the bank, in the first free corner (placed first so nothing covers it)
    for (const [x, y] of [[72, 150], [w - 78, 150], [72, h * 0.52], [w - 78, h * 0.32]] as const) {
      if (blocked(x, y, 55)) continue
      lantern = { x, y, s: 1 }
      break
    }
  }
  const lilies: Lily[] = []
  const reeds: Reed[] = []
  const rocks: Rock[] = []
  const seaweed: Reed[] = []
  const moss: Rock[] = []
  const sources: [number, number][] = []
  const area = (w * h) / 1e6
  // per level: lily clusters per Mpx, min, max, spacing, pads base, pads range, flower chance (first pad, others)
  const LILY = [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [4.5, 3, 7, 260, 1, 3, 0.75, 0.3],
    [6.5, 4, 9, 215, 2, 2, 0.85, 0.45],
    [8.5, 6, 12, 185, 2, 3, 0.9, 0.55],
  ][lvl]

  if (cfg.lilies) {
    const clusters = clamp(Math.round(area * LILY[0]), LILY[1], LILY[2])
    const centers: [number, number][] = []
    for (let c = 0; c < clusters; c++) {
      for (let tries = 0; tries < 60; tries++) {
        const x = w * (0.04 + rand() * 0.92)
        const y = h * (0.06 + rand() * 0.88)
        if (blocked(x, y, 70)) continue
        if (centers.some(([cx, cy]) => Math.hypot(cx - x, cy - y) < LILY[3])) continue
        centers.push([x, y])
        const pads = LILY[4] + Math.floor(rand() * LILY[5])
        for (let p = 0; p < pads; p++) {
          // full ponds mix in smaller pads, so there's still open water between them
          const r = lvl >= 3 ? 22 + rand() * 32 : 30 + rand() * 30
          const a = rand() * Math.PI * 2
          const d = p === 0 ? 0 : 55 + rand() * 30
          const px = x + Math.cos(a) * d
          const py = y + Math.sin(a) * d
          if (blocked(px, py, r)) continue
          let flower: Lily['flower'] = null
          if (cfg.flowers && (p === 0 ? rand() < LILY[6] : rand() < LILY[7])) {
            const fr = r * (0.85 + rand() * 0.25)
            const pc = rand()
            const color =
              lvl === 1 ? (pc < 0.3 ? PETAL_WHITE : PETAL_PINK)
              : lvl === 2 ? (pc < 0.3 ? PETAL_WHITE : pc < 0.45 ? PETAL_LAVENDER : PETAL_PINK)
              : pc < 0.25 ? PETAL_WHITE : pc < 0.45 ? PETAL_LAVENDER : pc < 0.6 ? PETAL_YELLOW : PETAL_PINK
            const dx = (rand() - 0.5) * r * 0.5
            const dy = (rand() - 0.5) * r * 0.5
            const rot = rand() * Math.PI
            const bloom = lvl > 1 && rand() < 0.5 ? rand() * 10 : -1
            flower = { r: fr, color, dx, dy, rot, bloom }
          }
          lilies.push({ x: px, y: py, r, rot: rand() * Math.PI * 2, phase: rand() * 10, flower })
        }
        break
      }
    }
  }
  if (cfg.reeds) {
    // clumps rising from the bottom edge and the lower side edges
    const spots: [number, number, number][] = [
      [w * (0.04 + rand() * 0.1), h + 8, -Math.PI / 2 + 0.25],
      [w * (0.86 + rand() * 0.1), h + 8, -Math.PI / 2 - 0.25],
      [-8, h * (0.62 + rand() * 0.2), -1.0],
      [w + 8, h * (0.72 + rand() * 0.15), -Math.PI + 1.0],
    ]
    if (w > 900) spots.push([w * (0.3 + rand() * 0.1), h + 8, -Math.PI / 2 + 0.1])
    if (lvl >= 2) {
      spots.push([-8, h * (0.28 + rand() * 0.12), -0.35], [w + 8, h * (0.4 + rand() * 0.12), -Math.PI + 0.35])
    }
    if (lvl >= 3) {
      // the banks are lined with reeds and cattails, top corners too
      spots.push(
        [w * (0.17 + rand() * 0.05), h + 8, -Math.PI / 2 + 0.2],
        [w * (0.62 + rand() * 0.06), h + 8, -Math.PI / 2 - 0.15],
        [w * (0.74 + rand() * 0.04), h + 8, -Math.PI / 2 - 0.2],
        [-8, h * (0.45 + rand() * 0.1), -0.6],
        [w + 8, h * (0.56 + rand() * 0.1), -Math.PI + 0.6],
        [w * (0.03 + rand() * 0.06), -8, Math.PI / 2 - 0.35],
        [w * (0.91 + rand() * 0.06), -8, Math.PI / 2 + 0.35],
      )
    }
    for (const [bx, by, dir] of spots) {
      const n = lvl >= 3 ? 7 + Math.floor(rand() * 6) : lvl === 2 ? 6 + Math.floor(rand() * 5) : 5 + Math.floor(rand() * 5)
      for (let i = 0; i < n; i++) {
        const reed = {
          x: bx + (rand() - 0.5) * 70,
          y: by + (rand() - 0.5) * 30,
          len: 70 + rand() * (lvl >= 3 ? 140 : 110),
          lean: dir + (rand() - 0.5) * 0.5,
          phase: rand() * 10,
          cattail: rand() < (lvl >= 3 ? 0.45 : 0.3),
        }
        // keep reed tips out of the overlay and the Enten orbit
        const tip = () => [reed.x + Math.cos(reed.lean) * reed.len, reed.y + Math.sin(reed.lean) * reed.len] as const
        while (reed.len > 40 && (ringGap(...tip()) < (ring?.pad ?? 0) || (lvl > 1 && blocked(...tip(), 10)))) reed.len *= 0.85
        reeds.push(reed)
      }
      sources.push([bx + Math.cos(dir) * 40, by + Math.sin(dir) * 40])
    }
  }
  if (cfg.rocks) {
    const clusters = lvl >= 3 ? clamp(Math.round(area * 5), 4, 8) : lvl === 2 ? clamp(Math.round(area * 4), 3, 6) : clamp(Math.round(area * 3), 2, 5)
    for (let c = 0; c < clusters; c++) {
      for (let tries = 0; tries < 40; tries++) {
        // hug the edges
        const edge = Math.floor(rand() * 4)
        const x = edge === 0 ? 20 + rand() * 60 : edge === 1 ? w - 20 - rand() * 60 : w * (0.05 + rand() * 0.9)
        const y = edge === 2 ? h - 20 - rand() * 50 : edge === 3 ? 70 + rand() * 60 : h * (0.1 + rand() * 0.85)
        if (blocked(x, y, 50)) continue
        const n = lvl >= 3 ? 5 + Math.floor(rand() * 6) : 3 + Math.floor(rand() * 5)
        const big = lvl >= 3 ? 30 : 18
        for (let i = 0; i < n; i++) {
          const rx = 8 + rand() * big
          rocks.push({ x: x + (rand() - 0.5) * 90, y: y + (rand() - 0.5) * 60, rx, ry: rx * (0.6 + rand() * 0.35), rot: rand() * Math.PI, shade: 0.26 + rand() * 0.14 })
        }
        if (lvl >= 3 && cfg.extras) {
          // moss creeping over the stones
          const m = 3 + Math.floor(rand() * 4)
          for (let i = 0; i < m; i++) {
            const rx = 9 + rand() * 16
            moss.push({ x: x + (rand() - 0.5) * 100, y: y + (rand() - 0.5) * 70, rx, ry: rx * (0.5 + rand() * 0.4), rot: rand() * Math.PI, shade: 0.3 + rand() * 0.14 })
          }
        }
        sources.push([x, y])
        break
      }
    }
    if (lvl >= 2) {
      // loose pebbles scattered over the floor
      const n = lvl >= 3 ? 36 : 18
      for (let i = 0; i < n * 3 && n > 0; i++) {
        const x = w * (0.02 + rand() * 0.96)
        const y = h * (0.04 + rand() * 0.92)
        if (blocked(x, y, 12)) continue
        const rx = 4 + rand() * 5
        rocks.push({ x, y, rx, ry: rx * (0.6 + rand() * 0.3), rot: rand() * Math.PI, shade: 0.22 + rand() * 0.12 })
        if (rocks.length > 400) break
      }
    }
  }
  if (cfg.seaweed && lvl >= 2) {
    const clumps = lvl >= 3 ? 6 : 3
    for (let c = 0; c < clumps; c++) {
      for (let tries = 0; tries < 40; tries++) {
        const x = w * (0.03 + rand() * 0.94)
        const y = h * (0.05 + rand() * 0.9)
        if (blocked(x, y, 90)) continue
        const base = rand() * Math.PI * 2
        const n = lvl >= 3 ? 4 + Math.floor(rand() * 4) : 3 + Math.floor(rand() * 3)
        for (let i = 0; i < n; i++)
          seaweed.push({ x: x + (rand() - 0.5) * 24, y: y + (rand() - 0.5) * 24, len: (lvl >= 3 ? 60 : 50) + rand() * (lvl >= 3 ? 80 : 60), lean: base + (rand() - 0.5) * 1.3, phase: rand() * 10, cattail: false })
        sources.push([x, y])
        break
      }
    }
  }
  return { level: lvl, lilies, reeds, rocks, seaweed, moss, lantern, caustics: cfg.extras && lvl >= 3, sources }
}

const decoFill = (shade: number, kind: number, flag = 0) => `rgb(${Math.round(clamp(shade, 0, 1) * 255)},${kind * KIND_STEP},${flag})`
/** red channel of a strand segment encodes its direction: 0 |, 1 /, 2 \, 3 ~ */
const strandCode = (x0: number, y0: number, x1: number, y1: number) => {
  const deg = ((Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI + 360) % 180
  return deg > 70 && deg < 110 ? 0 : deg >= 110 && deg < 155 ? 1 : deg > 25 && deg <= 70 ? 2 : 3
}

function drawStrands(ctx: CanvasRenderingContext2D, list: Reed[], kind: number, t: number, sway: number, freq: number, width: number) {
  for (const r of list) {
    const segs = 6
    let x = r.x
    let y = r.y
    let a = r.lean
    const step = r.len / segs
    for (let k = 0; k < segs; k++) {
      a += Math.sin(t * freq + r.phase + k * (kind === K_SEAWEED ? 0.9 : 0.45)) * sway * (k / segs + 0.3)
      const nx = x + Math.cos(a) * step
      const ny = y + Math.sin(a) * step
      ctx.strokeStyle = `rgb(${strandCode(x, y, nx, ny) * 50 + 10},${kind * KIND_STEP},0)`
      ctx.lineWidth = width - k * width * 0.1
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(nx, ny)
      ctx.stroke()
      x = nx
      y = ny
    }
    if (r.cattail) {
      ctx.fillStyle = decoFill(0.55, K_CATTAIL)
      ctx.beginPath()
      ctx.ellipse(x - Math.cos(a) * 10, y - Math.sin(a) * 10, 14, 6, a, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

/** Pond floor: caustics, seaweed, rocks, moss and ripples (all under the fish). */
function drawUnder(ctx: CanvasRenderingContext2D, pond: Pond, ripples: Ripple[], t: number, w: number, h: number) {
  ctx.lineCap = 'round'
  if (pond.caustics) {
    // drifting light lines (softened under the overlay by the renderer's feather, not clipped)
    ctx.save()
    ctx.lineWidth = 3
    ctx.strokeStyle = decoFill(0.6, K_CAUSTIC)
    for (let k = 0; k < 9; k++) {
      ctx.beginPath()
      const y0 = ((k + 0.5) / 9) * h + Math.sin(t * 0.13 + k) * 30
      for (let x = -20; x <= w + 20; x += 24) {
        const y = y0 + Math.sin(x * 0.011 + t * 0.4 + k * 1.7) * 26 + Math.sin(x * 0.027 - t * 0.31 + k) * 10
        if (x === -20) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
    ctx.restore()
  }
  if (pond.seaweed.length) drawStrands(ctx, pond.seaweed, K_SEAWEED, t, 0.11, 1.15, 5)
  for (const r of pond.rocks) {
    ctx.fillStyle = decoFill(r.shade, K_ROCK)
    ctx.beginPath()
    ctx.ellipse(r.x, r.y, r.rx, r.ry, r.rot, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = decoFill(r.shade + 0.16, K_ROCK)
    ctx.beginPath()
    ctx.ellipse(r.x - r.rx * 0.2, r.y - r.ry * 0.25, r.rx * 0.5, r.ry * 0.45, r.rot, 0, Math.PI * 2)
    ctx.fill()
  }
  for (const m of pond.moss) {
    ctx.fillStyle = decoFill(m.shade, K_MOSS)
    ctx.beginPath()
    ctx.ellipse(m.x, m.y, m.rx, m.ry, m.rot, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.lineWidth = 7
  for (const rp of ripples) {
    const k = rp.age / 3.2
    ctx.strokeStyle = decoFill(1 - k, K_RIPPLE)
    ctx.globalAlpha = (1 - k) * 0.9
    ctx.beginPath()
    ctx.ellipse(rp.x, rp.y, rp.r0 + k * 80, (rp.r0 + k * 80) * 0.82, 0, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

/**
 * The slow surface swell (−2..2) at a point, from the same two waves the water shimmer uses
 * (cells are 9×14 px), so swaying pads move in step with the drifting shimmer.
 */
function swell(x: number, y: number, t: number, mul: number) {
  return Math.sin((x / 9) * 0.23 + t * 0.55 * mul) + Math.sin((y / 14) * 0.37 - t * 0.42 * mul)
}

/** Above the fish: reeds, lily pads, flowers, drifting petals, the lantern. `sway` = px of swell on the pads. */
function drawOver(ctx: CanvasRenderingContext2D, pond: Pond, t: number, petals: Petal[], sway = 0, swayMul = 1) {
  // reeds: segmented stems; red channel carries the stroke direction for the glyph
  ctx.lineCap = 'round'
  drawStrands(ctx, pond.reeds, K_REED, t, 0.05, 0.9, 6)
  for (const l of pond.lilies) {
    const bob = Math.sin(t * 0.35 + l.phase)
    const sw = sway ? swell(l.x, l.y, t, swayMul) * 0.5 : 0
    const x = l.x + bob * 2.5 + sw * sway
    const y = l.y + Math.cos(t * 0.27 + l.phase) * 2 + sw * sway * 0.6
    const rot = l.rot + bob * 0.12 + sw * 0.03 * sway
    // pad with a notch
    ctx.fillStyle = decoFill(0.42, K_LILY)
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.arc(x, y, l.r, rot + 0.32, rot + Math.PI * 2 - 0.32)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = decoFill(0.56, K_LILY)
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.arc(x, y, l.r * 0.66, rot + 0.5, rot + Math.PI * 2 - 0.5)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = decoFill(0.68, K_LILY)
    ctx.beginPath()
    ctx.ellipse(x - l.r * 0.2, y - l.r * 0.2, l.r * 0.28, l.r * 0.22, rot, 0, Math.PI * 2)
    ctx.fill()
    const f = l.flower
    if (f) {
      const fx = x + f.dx
      const fy = y + f.dy
      // blooming flowers open and close over about a minute
      const open = f.bloom < 0 ? 1 : 0.3 + 0.7 * smoothstep(-0.7, 0.7, Math.sin(t * 0.1 + f.bloom))
      const petalRing = (n: number, dist: number, len: number, wid: number, off: number, shade: number) => {
        ctx.fillStyle = decoFill(shade, K_PETAL, f.color)
        for (let i = 0; i < n; i++) {
          const a = f.rot + off + (i / n) * Math.PI * 2 + Math.sin(t * 0.5 + l.phase) * 0.04
          ctx.beginPath()
          ctx.ellipse(fx + Math.cos(a) * dist, fy + Math.sin(a) * dist, len, wid, a, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      if (open > 0.45) petalRing(8, f.r * 0.62 * open, f.r * 0.55 * open, f.r * 0.3, 0, 0.72)
      petalRing(6, f.r * 0.36 * Math.max(0.45, open), f.r * 0.42 * Math.max(0.6, open), f.r * 0.26, 0.4, 0.92)
      ctx.fillStyle = decoFill(0.95, K_CENTER)
      ctx.beginPath()
      ctx.arc(fx, fy, f.r * 0.2 * Math.max(0.6, open), 0, Math.PI * 2)
      ctx.fill()
    }
  }
  for (const p of petals) {
    const k = p.age / p.life
    ctx.fillStyle = decoFill(0.85 * Math.min(1, (1 - k) * 4), K_PETAL, p.color)
    ctx.beginPath()
    ctx.ellipse(p.x, p.y, 9, 5.5, p.rot, 0, Math.PI * 2)
    ctx.fill()
  }
  const ln = pond.lantern
  if (ln) {
    // stone lantern (tōrō), seen from the side: plinth, post, firebox with a lit window, curved roof, finial
    const { x, y } = ln
    const stone = (shade: number) => (ctx.fillStyle = decoFill(shade, K_ROCK))
    stone(0.4)
    ctx.fillRect(x - 32, y + 34, 64, 14)
    stone(0.5)
    ctx.fillRect(x - 10, y + 4, 20, 32)
    stone(0.58)
    ctx.fillRect(x - 26, y - 10, 52, 16)
    ctx.fillRect(x - 24, y - 26, 48, 18)
    ctx.fillStyle = decoFill(0.75 + 0.2 * Math.sin(t * 2.3) * Math.sin(t * 3.7), K_CENTER)
    ctx.fillRect(x - 11, y - 24, 22, 14)
    stone(0.66)
    ctx.beginPath()
    ctx.moveTo(x - 44, y - 26)
    ctx.quadraticCurveTo(x - 20, y - 34, x - 6, y - 50)
    ctx.lineTo(x + 6, y - 50)
    ctx.quadraticCurveTo(x + 20, y - 34, x + 44, y - 26)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.arc(x, y - 55, 7, 0, Math.PI * 2)
    ctx.fill()
  }
}

// ---------------------------------------------------------------- idle frogs

/** frogs are drawn into the fish field with green id FROG_G + kind × 5 (above every fish code) */
const FROG_G = 232
const FROG_TONGUE = 245
type FrogKind = 'green' | 'tree' | 'toad' | 'bull'
const FROG_KINDS: FrogKind[] = ['green', 'tree', 'toad', 'bull']
interface FrogLook {
  tint: RGB
  eye: RGB
  glyphs: string
  size: [number, number]
  /** body width multiplier (toads are squat) */
  wide: number
  /** seconds between hops / croaks */
  hop: [number, number]
  croak: [number, number]
  puff: number
}
const FROG_LOOK: Record<FrogKind, FrogLook> = {
  // common green frog
  green: { tint: [0.66, 1.0, 0.3], eye: [1.0, 0.86, 0.36], glyphs: '&%8&', size: [1, 1.2], wide: 1, hop: [7, 16], croak: [5, 13], puff: 1 },
  // tiny bright tree frog with red eyes, restless
  tree: { tint: [0.4, 1.0, 0.52], eye: [1.0, 0.42, 0.3], glyphs: '%:&', size: [0.68, 0.78], wide: 0.92, hop: [4, 9], croak: [7, 14], puff: 0.7 },
  // warty brown-olive toad on the rocks: squat, slow, short hops
  toad: { tint: [0.82, 0.66, 0.4], eye: [1.0, 0.78, 0.36], glyphs: 'o%8:', size: [1, 1.1], wide: 1.18, hop: [13, 24], croak: [9, 18], puff: 0.8 },
  // big dark-olive bullfrog on the larger pads: rarely moves, deep croak with a ring
  bull: { tint: [0.5, 0.76, 0.3], eye: [1.0, 0.86, 0.36], glyphs: '&8@8', size: [1.36, 1.5], wide: 1.05, hop: [16, 28], croak: [6, 12], puff: 1.3 },
}
const FROG_TONGUE_TINT: RGB = [1.0, 0.45, 0.55]
const FROG_GLYPHS = Object.values(FROG_LOOK).map((l) => l.glyphs).join('')

interface Frog {
  kind: FrogKind
  site: number
  x: number
  y: number
  heading: number
  /** heading it turns toward while sitting (e.g. a fly) */
  face: number
  state: 'in' | 'sit' | 'hop' | 'out'
  /** hop: from → to over dur seconds; u = 0..1 progress */
  fromX: number
  fromY: number
  toX: number
  toY: number
  u: number
  dur: number
  /** seconds before a queued leave starts */
  wait: number
  alpha: number
  blink: number
  blinkLeft: number
  croak: number
  croakT: number
  hopIn: number
  size: number
  /** tongue flick toward (tx, ty), u = 0..1; done = the catch was already checked */
  tongue: null | { tx: number; ty: number; u: number; done: boolean }
  /** seconds before it may flick again */
  tongueCd: number
  id: number
  /** 1 when it has just arrived (a soft glow around it), fading to 0 */
  glow: number
}

/**
 * The frog's tongue, drawn into the fish field (the frog itself is a cell sprite, see FROG_SPRITES):
 * out to where the fly was and back, a sticky blob at the tip.
 */
function drawFrogTongue(ctx: CanvasRenderingContext2D, f: Frog) {
  if (!f.tongue) return
  const G = FROG_G + FROG_KINDS.indexOf(f.kind) * 5
  const fill = (shade: number, flag: number) => `rgb(${Math.round(clamp(shade, 0, 1) * 255)},${G},${flag})`
  const k = Math.sin(Math.PI * clamp(f.tongue.u, 0, 1))
  const [mx, my] = frogMouth(f)
  const tx = mx + (f.tongue.tx - mx) * k
  const ty = my + (f.tongue.ty - my) * k
  ctx.strokeStyle = fill(0.85, FROG_TONGUE)
  ctx.lineWidth = 4.5
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(mx, my)
  ctx.lineTo(tx, ty)
  ctx.stroke()
  ctx.fillStyle = fill(0.95, FROG_TONGUE)
  ctx.beginPath()
  ctx.arc(tx, ty, 4.5, 0, Math.PI * 2)
  ctx.fill()
}

/**
 * Frog sprites, drawn cell by cell (front view, like a frog sitting on a pad looking at you):
 * E eye, H head, M mouth, B body, L pale belly / throat, K folded hind leg, F hind foot, f front foot,
 * T sticky toe pad (tree frog), W wart (toad). '.' = empty. The hop sprite kicks the hind legs out.
 */
const FROG_SPRITES: Record<FrogKind, { sit: string[]; hop: string[]; mouthRow: number }> = {
  green: { sit: ['.E...E.', 'HHMMMHH', 'KBLLLBK', 'FKf.fKF'], hop: ['.E...E.', 'HHMMMHH', 'KBLLLBK', '.Kf.fK.', 'F.....F'], mouthRow: 1 },
  tree: { sit: ['E...E', 'HMMMH', 'TBLBT'], hop: ['E...E', 'HMMMH', '.BLB.', 'T...T'], mouthRow: 1 },
  toad: { sit: ['.E...E.', 'WHMMMHW', 'KWLLLWK', 'FKf.fKF'], hop: ['.E...E.', 'WHMMMHW', 'KWLLLWK', '.Kf.fK.', 'F.....F'], mouthRow: 1 },
  bull: {
    sit: ['..E...E..', '.HHHHHHH.', 'HHMMMMMHH', 'KBLLLLLBK', 'FKKf.fKKF'],
    hop: ['..E...E..', '.HHHHHHH.', 'HHMMMMMHH', 'KBLLLLLBK', '.KKf.fKK.', 'F.......F'],
    mouthRow: 2,
  },
}
/** sprite colours (0–255) per part, and the eye's pupil glyph */
const FROG_PAINT: Record<FrogKind, { body: RGB; head: RGB; belly: RGB; leg: RGB; foot: RGB; eye: RGB; pupil: string; toe: RGB; wart: RGB }> = {
  green: { body: [96, 214, 70], head: [112, 228, 80], belly: [222, 236, 156], leg: [58, 150, 46], foot: [84, 178, 60], eye: [242, 244, 230], pupil: 'o', toe: [84, 178, 60], wart: [70, 160, 50] },
  tree: { body: [60, 232, 120], head: [74, 242, 132], belly: [236, 240, 176], leg: [40, 170, 96], foot: [250, 150, 52], eye: [236, 66, 46], pupil: 'o', toe: [252, 150, 50], wart: [60, 232, 120] },
  toad: { body: [176, 134, 82], head: [190, 148, 92], belly: [226, 206, 156], leg: [130, 98, 60], foot: [150, 114, 70], eye: [242, 200, 92], pupil: 'o', toe: [150, 114, 70], wart: [118, 86, 52] },
  bull: { body: [104, 158, 58], head: [124, 182, 70], belly: [232, 226, 140], leg: [74, 116, 42], foot: [92, 136, 52], eye: [242, 206, 92], pupil: 'o', toe: [92, 136, 52], wart: [80, 120, 44] },
}
/** where the tongue starts: the middle of the mouth row (cell size 9 × 14 assumed for the offset) */
function frogMouth(f: Frog) {
  const sp = FROG_SPRITES[f.kind]
  return [f.x, f.y + (sp.mouthRow + 0.5 - sp.sit.length / 2) * 14] as const
}

// ---------------------------------------------------------------- Enten finale: 復讐 · 剣 · 平和
/** ink of the three finale columns: vermilion (vengeance), steel (sword), jade (peace) */
const FIN_TINT: RGB[] = [
  [0.93, 0.32, 0.22],
  [0.86, 0.9, 0.96],
  [0.58, 0.86, 0.7],
]
/** right to left, as vertical Japanese is read */
const FIN_WORDS = [{ chars: '復讐' }, { chars: '剣' }, { chars: '平和' }]
/** seconds into the finale when Enten appears (the three kanji are drawn by then) */
const FIN_SWORD_AT = 6.0
/** the hilt inks in, then the blade slides out: this long in all */
const FIN_SWORD_REVEAL = 2.4
const POPCOUNT4 = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4]

// ---------------------------------------------------------------- kanji egg ending: sea turtles

/** turtles go into the fish field just above the last species code (and below the frogs) */
const TURTLE_G = SPECIES_CODE.length * SPECIES_STEP + 8
/** a green sea turtle: olive-brown shell with dark seams and amber scutes, grey-green spotted skin */
const TURTLE_SHAPE: Shape = {
  ...SHAPES.cod,
  tint: [0.66, 0.56, 0.32],
  finTint: [0.56, 0.68, 0.5],
  pattern: { [P_BLACK]: [0.15, 0.12, 0.06], [P_GOLD]: [0.92, 0.7, 0.32], [P_WHITE]: [0.88, 0.9, 0.76], [P_RED]: [0.78, 0.66, 0.4] },
}
interface Turtle {
  x: number
  y: number
  heading: number
  /** nose to tail, px */
  len: number
  /** flipper stroke phase */
  phase: number
  /** 0..1: rising from below / diving */
  vis: number
  v: number
  state: 'swim' | 'dive' | 'off'
  t: number
  turn: number
  /** leaving: the way to the nearest edge */
  exitA: number
}
/** a sea turtle seen from above: long front flippers rowing in a slow power stroke, small rear flippers steering */
function drawTurtle(ctx: CanvasRenderingContext2D, tu: Turtle) {
  const L = tu.len
  const c = Math.cos(tu.heading)
  const n = Math.sin(tu.heading)
  const fill = (shade: number, flag = 0) => `rgb(${Math.round(clamp(shade, 0, 1) * 255)},${TURTLE_G},${flag})`
  const ell = (fx: number, ly: number, rx: number, ry: number, rot: number, style: string) => {
    ctx.fillStyle = style
    ctx.beginPath()
    ctx.ellipse(tu.x + (c * fx - n * ly) * L, tu.y + (n * fx + c * ly) * L, rx * L, ry * L, tu.heading + rot, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = clamp(tu.vis, 0, 1)
  const s = Math.sin(tu.phase)
  const look = Math.sin(tu.phase * 0.5) * 0.02
  for (const sd of [-1, 1]) {
    // front flipper: swept forward, then rowed back
    const a = sd * (Math.PI / 2 + 0.25 + 0.6 * s)
    const bx = 0.14
    const by = sd * 0.2
    ell(bx + Math.cos(a) * 0.2, by + Math.sin(a) * 0.2, 0.23, 0.062, a, fill(0.8, FLAG_FIN))
    ell(bx + Math.cos(a) * 0.26, by + Math.sin(a) * 0.26, 0.05, 0.03, a, fill(0.85, P_WHITE))
    // rear flipper
    const ar = sd * (Math.PI * 0.8 + 0.15 * Math.sin(tu.phase + 1))
    ell(-0.24 + Math.cos(ar) * 0.08, sd * 0.15 + Math.sin(ar) * 0.08, 0.1, 0.05, ar, fill(0.75, FLAG_FIN))
  }
  ell(-0.37, 0, 0.05, 0.03, 0, fill(0.7, FLAG_FIN))
  ell(0.34, look, 0.08, 0.07, 0, fill(0.75, FLAG_FIN))
  ell(0.45, look * 1.4, 0.11, 0.085, 0, fill(0.9, FLAG_FIN))
  ell(0.47, look * 1.4, 0.05, 0.04, 0, fill(0.85, P_WHITE))
  // shell: a pale rim, dark seams, amber vertebral scutes down the middle, olive costal scutes either side
  ell(0, 0, 0.34, 0.27, 0, fill(0.72, P_RED))
  ell(0, 0, 0.305, 0.235, 0, fill(0.5, P_BLACK))
  for (const x of [0.15, 0, -0.15]) ell(x, 0, 0.07, 0.06, 0, fill(0.92, P_GOLD))
  for (const sd of [-1, 1]) for (const x of [0.12, -0.01, -0.14]) ell(x, sd * 0.14, 0.066, 0.055, 0, fill(0.82))
  ctx.globalAlpha = 1
}

// ---------------------------------------------------------------- Enten easter egg: the green pheasant

/** bird field codes: green channel marks the bird, blue holds the part */
const BIRD_G = 200
/** the pheasant is drawn big: the Enten koi are long */
const BIRD_SCALE = 1.65
const B_SHADOW = 10
const B_BODY = 40
const B_BACK = 60
const B_HEAD = 90
const B_FACE = 120
const B_BEAK = 150
const B_WING = 175
const B_WINGBAR = 200
const B_PRIMARY = 220
const B_TAIL = 235
const B_TAILBAR = 250
const BIRD_TINT: Record<number, RGB> = {
  [B_BODY]: [0.2, 0.5, 0.33],
  [B_BACK]: [0.3, 0.64, 0.42],
  [B_HEAD]: [0.18, 0.62, 0.58],
  [B_FACE]: [0.98, 0.16, 0.14],
  [B_BEAK]: [0.98, 0.9, 0.62],
  [B_WING]: [0.5, 0.38, 0.24],
  [B_WINGBAR]: [0.86, 0.76, 0.5],
  [B_PRIMARY]: [0.4, 0.31, 0.2],
  [B_TAIL]: [0.84, 0.72, 0.46],
  [B_TAILBAR]: [0.27, 0.21, 0.14],
}
const BIRD_PARTS = [B_SHADOW, B_BODY, B_BACK, B_HEAD, B_FACE, B_BEAK, B_WING, B_WINGBAR, B_PRIMARY, B_TAIL, B_TAILBAR]
/** nearest part code for a sampled blue value */
const birdPart = (b: number) => {
  let best = B_BODY
  let bd = 1e9
  for (const p of BIRD_PARTS) if (Math.abs(p - b) < bd) (bd = Math.abs(p - b)), (best = p)
  return best
}
interface Bird {
  x: number
  y: number
  heading: number
  /** wing-beat phase and how hard it flaps (0 glide .. 1) */
  phase: number
  flap: number
  /** 0 = at the water .. 1 = high up (bigger, shadow further away) */
  alt: number
  /** in / grab / out: taking a koi. land / perch / leave: the finale, sitting on Enten's handle */
  state: 'in' | 'grab' | 'out' | 'land' | 'perch' | 'leave'
  t: number
  /** 0 = wings spread .. 1 = folded along the body (perched) */
  fold?: number
  /** head bob forward (0..1) and a sideways turn of the head (−1..1, preening / looking around) */
  bob?: number
  look?: number
  /** shadow offset scale (perched it sits close above the sword, so its shadow falls close) */
  shadow?: number
  sx: number
  sy: number
  cx: number
  cy: number
  ex: number
  ey: number
  vx: number
  vy: number
  prey: Fish | null
}

/**
 * A green pheasant seen from above, facing +heading: long barred tail, brown wings with a pale bar and
 * dark primaries, a dark-green body, an iridescent green head with red face wattles and a pale beak.
 * Its shadow is drawn first, offset by altitude, so the bird always sits on top of it.
 */
function drawBird(ctx: CanvasRenderingContext2D, b: Bird) {
  const s = BIRD_SCALE * (1 + 0.22 * b.alt)
  const c = Math.cos(b.heading)
  const n = Math.sin(b.heading)
  const theta = 0.95 * Math.sin(b.phase) * b.flap
  const fold = b.fold ?? 0
  const span = (100 * (0.45 + 0.55 * Math.cos(theta)) + 8) * (1 - 0.8 * fold)
  const hb = (b.bob ?? 0) * 5
  const hl = (b.look ?? 0) * 5
  const sweep = 10 * Math.sin(b.phase + 0.6) * b.flap
  const fill = (shade: number, flag: number) => `rgb(${Math.round(clamp(shade, 0, 1) * 255)},${BIRD_G},${flag})`
  const shape = (ox: number, oy: number, shadow: boolean) => {
    const P = (fx: number, ly: number) => [ox + b.x + (c * fx - n * ly) * s, oy + b.y + (n * fx + c * ly) * s] as const
    const poly = (pts: [number, number][], style: string) => {
      ctx.fillStyle = style
      ctx.beginPath()
      pts.forEach(([fx, ly], k) => {
        const [x, y] = P(fx, ly)
        if (k) ctx.lineTo(x, y)
        else ctx.moveTo(x, y)
      })
      ctx.closePath()
      ctx.fill()
    }
    const ell = (fx: number, ly: number, rx: number, ry: number, style: string) => {
      const [x, y] = P(fx, ly)
      ctx.fillStyle = style
      ctx.beginPath()
      ctx.ellipse(x, y, rx * s, ry * s, b.heading, 0, Math.PI * 2)
      ctx.fill()
    }
    const sh = (shade: number, flag: number) => (shadow ? fill(0.5, B_SHADOW) : fill(shade, flag))
    // the long tail, swaying a little, with dark bars
    const tailPt = (u: number, side: number) => {
      const fx = -16 - u * 140
      const w = (9 * (1 - u) + 3.5) * side
      return [fx, w + Math.sin(b.t * 2.1 + u * 2.4) * 7 * u] as [number, number]
    }
    const tp: [number, number][] = []
    for (let k = 0; k <= 10; k++) tp.push(tailPt(k / 10, 1))
    for (let k = 10; k >= 0; k--) tp.push(tailPt(k / 10, -1))
    poly(tp, sh(0.82, B_TAIL))
    if (!shadow)
      for (let u = 0.12; u < 0.98; u += 0.12) {
        const a0 = tailPt(u, 1)
        const a1 = tailPt(u + 0.035, 1)
        const b1 = tailPt(u + 0.035, -1)
        const b0 = tailPt(u, -1)
        poly([a0, a1, b1, b0], fill(0.7, B_TAILBAR))
      }
    // short, broad, rounded wings (pheasants are built for a burst of flight), dark fingered primaries at the tip
    for (const sd of [-1, 1]) {
      const L = span * 0.72
      // folded: the wing lies back along the body
      const w = (fx: number, k: number): [number, number] => [fx + sweep * k - fold * 14 * k, (10 - 2 * fold + k * L) * sd]
      const wing: [number, number][] = [[15, 9 * sd], w(12, 0.35), w(6, 0.7), w(-4, 0.95), w(-16, 1), w(-27, 0.88), w(-31, 0.55), w(-26, 0.22), [-15, 11 * sd]]
      poly(wing, sh(0.8, B_WING))
      if (!shadow) {
        // pale coverts along the front of the wing, dark primaries at the tip
        poly([[13, 10 * sd], w(10, 0.4), w(4, 0.55), w(-6, 0.45), w(-8, 0.15)], fill(0.92, B_WINGBAR))
        poly([w(5, 0.72), w(-4, 0.95), w(-16, 1), w(-27, 0.88), w(-24, 0.7)], fill(0.72, B_PRIMARY))
      }
    }
    // body, back, head
    ell(0, 0, 27, 14, sh(0.78, B_BODY))
    if (!shadow) ell(-4, 0, 15, 6.5, fill(0.9, B_BACK))
    ell(27 + hb, hl, 12, 8.5, sh(0.92, B_HEAD))
    if (!shadow) {
      for (const sd of [-1, 1]) ell(30 + hb, 5.5 * sd + hl * 1.2, 4.6, 3.8, fill(0.95, B_FACE))
      ell(40 + hb * 1.2, hl * 1.8, 4.5, 2.8, fill(0.95, B_BEAK))
    }
  }
  // shadow on the water: further away (down-right) the higher it flies
  const so = b.shadow ?? 1
  shape((20 + 90 * b.alt) * so, (26 + 120 * b.alt) * so, true)
  shape(0, 0, false)
}

// ---------------------------------------------------------------- component

/** Samples per cell along each axis in the offscreen fields. */
const SUB = 2

export function AsciiSharks({
  variant = 'small',
  sharkCount,
  koiCount,
  schoolCount,
  schoolSize,
  speciesCounts,
  ghostCount,
  entenRadius,
  entenSpeed = 62,
  entenDirection = 'cw',
  entenKoi = DEFAULT_ENTEN_KOI,
  appearOnIdle = false,
  easterEgg = true,
  kanjiEgg,
  onEasterEgg,
  water = 'calm',
  decorations = false,
  safeArea = DEFAULT_SAFE,
  cellWidth = 9,
  cellHeight = 14,
  speed = 1,
  minLength = 320,
  maxLength = 520,
  species = ['hammerhead', 'hammerhead', 'reef', 'leopard', 'reef'],
  glyphs = DEFAULT_GLYPHS,
  accentColors = DEFAULT_ACCENTS,
  accentChance = 0.06,
  depth = true,
  gridColor = 'rgba(255,255,255,0.055)',
  background = '#000',
  interactive = false,
  paused = false,
  waterIntensity = 'low',
  transitions = true,
  seed = 7,
  className,
  style,
}: AsciiSharksProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const preset = VARIANT_PRESETS[variant] ?? VARIANT_PRESETS.small
  const enten = variant === 'enten'
  const counts = {
    sharks: sharkCount ?? preset.sharkCount,
    koi: koiCount ?? preset.koiCount,
    schools: schoolCount ?? preset.schoolCount,
    schoolSize: schoolSize ?? preset.schoolSize,
    ghosts: ghostCount ?? preset.ghostCount,
    sharkScale: preset.sharkScale,
    extra: NEW_SPECIES.map((sp) => Math.max(0, Math.round(speciesCounts?.[sp] ?? SPECIES_PRESETS[variant]?.[sp] ?? 0))),
    enten,
    entenKoi: enten ? entenKoi : null,
  }
  const countsKey = JSON.stringify(counts)
  const decor = resolveDecor(decorations)
  const decorKey = JSON.stringify({ decor, safe: safeArea, ring: enten ? entenRadius ?? null : false })
  // live-tunable values are read through a ref so prop changes don't restart the sim
  const liveValues = { speed, paused, interactive, glyphs, accentColors, accentChance, gridColor, background, depth, entenSpeed, entenDirection, entenRadius, appearOnIdle, easterEgg, kanjiEgg, onEasterEgg, variant, water, waterIntensity, transitions }
  const live = useRef(liveValues)
  live.current = liveValues
  const speciesKey = species.join(',')
  // the fish survive decoration toggles; only counts / sizes / seed rebuild them
  const simRef = useRef<{ key: string; fish: Fish[]; ghosts: Fish[]; schools: Map<number, School>; t: number; ring: number } | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    // opaque canvas: the tile blit paints every pixel, so no separate background clear is needed
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return
    const mk = () => {
      const c = document.createElement('canvas')
      return [c, c.getContext('2d', { willReadFrequently: true })!] as const
    }
    const [field, fctx] = mk()
    const [ghostField, gctx] = mk()
    const [underField, uctx] = mk()
    const [overField, octx] = mk()
    const [tileCanvas, tctx] = mk()
    const [birdField, bctx] = mk()
    const gridLayer = document.createElement('canvas')
    const atlas = document.createElement('canvas')
    const glyphLayer = document.createElement('canvas')
    const lctx = glyphLayer.getContext('2d')!

    const rand = mulberry32(seed)
    const C = JSON.parse(countsKey) as typeof counts
    const { decor: D, safe } = JSON.parse(decorKey) as { decor: DecorConfig; safe: SafeArea }
    const hasDecor = D.level > 0
    const sharkSpecies = speciesKey.split(',') as FishSpecies[]
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const simKey = `${countsKey}|${speciesKey}|${minLength}|${maxLength}|${seed}`

    let W = 0
    let H = 0
    let dpr = 1
    let cols = 0
    let rows = 0
    let trail = new Float32Array(0)
    let tileImg = new ImageData(1, 1)
    let occupied = new Uint8Array(0)
    let bgKey = ''
    let bgPacked = 0
    /** Any CSS colour → an opaque RGBA pixel packed for a Uint32Array view of ImageData. */
    const packColor = (css: string) => {
      const c = document.createElement('canvas')
      c.width = c.height = 1
      const x = c.getContext('2d', { willReadFrequently: true })!
      x.fillStyle = '#000'
      x.fillRect(0, 0, 1, 1)
      x.fillStyle = css
      x.fillRect(0, 0, 1, 1)
      const d = new Uint8ClampedArray(4)
      d.set(x.getImageData(0, 0, 1, 1).data)
      d[3] = 255
      return new Uint32Array(d.buffer)[0]
    }
    let fish: Fish[] = []
    let ghosts: Fish[] = []
    let pond: Pond = EMPTY_POND
    const petals: Petal[] = []
    let petalClock = 2
    interface Dragonfly { x: number; y: number; tx: number; ty: number; heading: number; rest: number; phase: number }
    const dragonflies: Dragonfly[] = []
    const current = { x: 0, y: 0 }
    const events: { x: number; y: number }[] = []
    const bubbles: Bubble[] = []
    const ripples: Ripple[] = []
    let groupSeq = 0
    // ------------------------------------------------ water surface
    interface Wave { x: number; y: number; age: number; life: number; speed: number; amp: number }
    const waves: Wave[] = []
    /** water intensity as a number: 0 low, 1 medium, 2 high */
    /** during a water crossfade the outgoing look is rendered once more per frame with these settings */
    let waterOld: { water: AsciiSharksProps['water']; waterIntensity: WaterIntensity } | null = null
    const waterLevelN = () => {
      const v = (waterOld ?? live.current).waterIntensity
      return v === 'high' ? 2 : v === 'medium' ? 1 : 0
    }
    const waterConfig = () => {
      const v = (waterOld ?? live.current).water
      if (!v || v === 'none') return null
      const o: WaterConfig = typeof v === 'object' ? v : { level: v === 'lively' ? 'lively' : 'calm' }
      const lively = o.level === 'lively'
      return { lively, shimmer: o.shimmer ?? true, ripples: o.ripples ?? true, pointer: o.pointer ?? (lively || waterLevelN() > 0) }
    }
    /** a ripple ring on the surface (amp ~0.3 faint .. 1 strong) */
    const addWave = (x: number, y: number, amp: number, speed = 36, life = 2.2) => {
      const wc = waterConfig()
      if (!wc || !wc.ripples || reduceMotion.matches) return
      if (x < -40 || y < -40 || x > W + 40 || y > H + 40) return
      const lv = waterLevelN()
      if (waves.length >= (lv ? 20 : 48)) waves.shift()
      // medium / high: soft rings that fade sooner; the simulated surface only gets a small dip (gentle refraction)
      waves.push({ x, y, age: 0, life: life * (wc.lively ? 1.15 : 1), speed: speed * (lv ? 1.1 : 1), amp: Math.min(1, amp * (wc.lively ? 1.15 : 0.85)) })
      if (lv) splash(x, y, amp * (lv === 2 ? 1.1 : 0.8) * (wc.lively ? 1.1 : 1), 10 + amp * 6)
    }
    // ---- wave simulation (waterIntensity medium / high): a small damped 2-D wave equation, used only for gentle refraction
    let simCols = 0
    let simRows = 0
    let hCur = new Float32Array(0)
    let hPrev = new Float32Array(0)
    let simAcc = 0
    const simEnsure = () => {
      if (simCols === cols && simRows === rows) return
      simCols = cols
      simRows = rows
      hCur = new Float32Array(cols * rows)
      hPrev = new Float32Array(cols * rows)
    }
    /** push the surface down in a soft disc (a drop, a fin stroke); the ring grows from it */
    const splash = (x: number, y: number, amp: number, radius: number) => {
      if (!simCols) return
      const c0 = x / cellWidth
      const r0 = y / cellHeight
      const rc = radius / cellWidth
      const rr = radius / cellHeight
      const ca = Math.max(1, Math.floor(c0 - rc))
      const cb = Math.min(simCols - 2, Math.ceil(c0 + rc))
      const ra = Math.max(1, Math.floor(r0 - rr))
      const rb = Math.min(simRows - 2, Math.ceil(r0 + rr))
      for (let r = ra; r <= rb; r++)
        for (let c = ca; c <= cb; c++) {
          const dx = (c + 0.5 - c0) / rc
          const dy = (r + 0.5 - r0) / rr
          const d2 = dx * dx + dy * dy
          if (d2 < 1) {
            // displace both buffers: a dip at rest, which then rings outward (no huge initial velocity)
            const v = amp * (1 - d2) * (1 - d2)
            hCur[r * simCols + c] -= v
            hPrev[r * simCols + c] -= v
          }
        }
    }
    /** advance the surface at a fixed 60 Hz (at most 3 steps a frame) */
    const simStep = (dt: number, lv: number, lively: boolean) => {
      simEnsure()
      simAcc = Math.min(simAcc + dt, 3 / 60)
      const speed = (lv === 2 ? 150 : 120) * (lively ? 1.1 : 1)
      const kx = ((speed / 60) / cellWidth) ** 2
      const ky = ((speed / 60) / cellHeight) ** 2
      const damp = lv === 2 ? 0.986 : 0.983
      const C = simCols
      while (simAcc >= 1 / 60) {
        simAcc -= 1 / 60
        for (let r = 1; r < simRows - 1; r++) {
          let i = r * C + 1
          for (let c = 1; c < C - 1; c++, i++) {
            const h = hCur[i]
            hPrev[i] = (2 * h - hPrev[i] + kx * (hCur[i - 1] + hCur[i + 1] - 2 * h) + ky * (hCur[i - C] + hCur[i + C] - 2 * h)) * damp
          }
        }
        // soft reflection at the edges: the border follows its neighbour, a little weaker
        for (let c = 0; c < C; c++) {
          hPrev[c] = hPrev[C + c] * 0.55
          hPrev[(simRows - 1) * C + c] = hPrev[(simRows - 2) * C + c] * 0.55
        }
        for (let r = 0; r < simRows; r++) {
          hPrev[r * C] = hPrev[r * C + 1] * 0.55
          hPrev[r * C + C - 1] = hPrev[r * C + C - 2] * 0.55
        }
        const tmp = hPrev
        hPrev = hCur
        hCur = tmp
      }
    }
    /** high: splash droplets thrown from a click */
    interface Drop { x: number; y: number; vx: number; vy: number; z: number; vz: number }
    const drops: Drop[] = []
    /** pad sway (px) and swell speed for the current water level */
    const swayOf = () => {
      const wc = waterConfig()
      const k = 1 + waterLevelN() * 0.5
      return wc ? (wc.lively ? [3 * k, 1.6] : [1.4 * k, 1]) : [0, 1]
    }
    /** a point `dist` px back along a fish's path (its tail, for ripples) */
    const pathPoint = (f: Fish, dist: number) => {
      const p = f.path
      let acc = 0
      for (let k = p.length - 2; k >= 2; k -= 2) {
        acc += Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1])
        if (acc >= dist) return [p[k - 2], p[k - 1]] as const
      }
      return [p[0], p[1]] as const
    }

    // ------------------------------------------------ idle frogs
    const frogs: Frog[] = []
    let frogSeq = 1
    let frogSites: { x: number; y: number; lily: Lily | null }[] = []
    let frogClock = 0
    let lastActive = performance.now()
    interface Fly { x: number; y: number; frog: Frog | null; age: number; life: number; theta: number; phase: number }
    const flies: Fly[] = []
    let flyClock = 3
    const idleConfig = () => {
      const v = live.current.appearOnIdle
      if (!v) return null
      const o = typeof v === 'object' ? v : {}
      // richer ponds get more frogs, unless maxFrogs says otherwise
      const byLevel = [0, 2, 4, 6][pond.level] ?? 6
      return { delayMs: Math.max(0, o.delayMs ?? 8000), maxFrogs: clamp(Math.round(o.maxFrogs ?? byLevel), 0, 12) }
    }
    /** where a frog sits on its site right now (lily pads bob and sway with the swell) */
    const sitePos = (k: number) => {
      const st = frogSites[k]
      const l = st.lily
      if (!l) return [st.x, st.y] as const
      const [sway, mul] = swayOf()
      const sw = sway ? swell(l.x, l.y, t, mul) * 0.5 * sway : 0
      return [st.x + Math.sin(t * 0.35 + l.phase) * 2.5 + sw, st.y + Math.cos(t * 0.27 + l.phase) * 2 + sw * 0.6] as const
    }
    const freeSites = (exclude?: Frog) => {
      // a spot is free when no other frog sits on it or close enough to touch (bullfrogs need more room)
      const others = frogs.filter((f) => f !== exclude && f.state !== 'out')
      const out: number[] = []
      for (let k = 0; k < frogSites.length; k++) {
        const p = frogSites[k]
        if (others.every((f) => f.site !== k && Math.hypot(frogSites[f.site].x - p.x, frogSites[f.site].y - p.y) > 40 * (f.size + 1.25))) out.push(k)
      }
      return out
    }
    const startHop = (f: Frog, toX: number, toY: number, dur: number) => {
      f.fromX = f.x
      f.fromY = f.y
      f.toX = toX
      f.toY = toY
      f.u = 0
      f.dur = dur
      f.heading = f.face = Math.atan2(toY - f.y, toX - f.x)
      f.tongue = null
    }
    const span = (r: [number, number]) => lerp(r[0], r[1], rand())
    /** which kind of frog suits a spot on this pond */
    const frogKindFor = (site: number): FrogKind => {
      const st = frogSites[site]
      const lvl = pond.level
      if (!st.lily) return lvl >= 2 && rand() < 0.75 ? 'toad' : 'green'
      if (lvl >= 3 && st.lily.r >= 24 && frogs.filter((f) => f.kind === 'bull' && f.state !== 'out').length < 2 && rand() < 0.45) return 'bull'
      if (lvl >= 2 && rand() < (lvl >= 3 ? 0.35 : 0.4)) return 'tree'
      return 'green'
    }
    const spawnFrog = () => {
      const free = freeSites()
      if (!free.length) return
      // bare pads and rocks first: a frog sitting in a flower is hard to see
      const bare = free.filter((k) => !frogSites[k].lily?.flower)
      const pool = bare.length && rand() < 0.8 ? bare : free
      const site = pool[Math.floor(rand() * pool.length)]
      const [sx, sy] = sitePos(site)
      const kind = frogKindFor(site)
      const look = FROG_LOOK[kind]
      // hop in out of the water, from the side facing away from the middle of the page
      const a = Math.atan2(sy - H * 0.46, sx - W / 2) + (rand() - 0.5) * 1.4
      const d = (kind === 'toad' ? 45 : 60) + rand() * 30
      const f: Frog = {
        kind, site, x: sx + Math.cos(a) * d, y: sy + Math.sin(a) * d, heading: 0, face: 0, state: 'in',
        fromX: 0, fromY: 0, toX: sx, toY: sy, u: 0, dur: kind === 'toad' ? 1 : 0.8, wait: 0, alpha: 0,
        blink: 1 + rand() * 3, blinkLeft: 0, croak: 1.5 + rand() * 4, croakT: -1, hopIn: look.hop[0] * 0.3 + rand() * 4, size: span(look.size), tongue: null, tongueCd: 0, id: frogSeq++, glow: 1,
      }
      startHop(f, sx, sy, f.dur)
      addWave(f.x, f.y, 0.55, 30, 1.8) // it leaves the water
      frogs.push(f)
    }
    const leaveFrog = (f: Frog, delay: number) => {
      f.state = 'out'
      f.wait = delay
      f.tongue = null
      // hop away from the cursor if there is one, else back into the water away from the middle
      const ax = pointer.active ? f.x - pointer.x : f.x - W / 2
      const ay = pointer.active ? f.y - pointer.y : f.y - H * 0.46
      const a = Math.atan2(ay, ax) + (rand() - 0.5) * 0.8
      f.toX = f.x + Math.cos(a) * 85
      f.toY = f.y + Math.sin(a) * 85
    }
    const mouth = frogMouth
    const stepFrogs = (dt: number) => {
      const cfg = idleConfig()
      const can = !!cfg && cfg.maxFrogs > 0 && pond.level > 0 && frogSites.length > 0
      const idle = can && performance.now() - lastActive >= cfg!.delayMs
      if (idle) {
        frogClock -= dt
        const present = frogs.filter((f) => f.state !== 'out').length
        if (frogClock <= 0 && present < Math.min(cfg!.maxFrogs, frogSites.length)) {
          spawnFrog()
          frogClock = (1.5 + rand() * 2.5) / (pond.level >= 3 ? 1.4 : 1)
        }
      } else {
        frogClock = 0.4
        for (const f of frogs) if (f.state !== 'out') leaveFrog(f, rand() * 0.45)
      }

      // full pond: now and then a fly buzzes over to a sitting frog
      const sitting = frogs.filter((f) => f.state === 'sit')
      if (idle && pond.level >= 3) {
        flyClock -= dt
        if (flyClock <= 0 && sitting.length && flies.length < 2) {
          flyClock = 3 + rand() * 4
          const fr = sitting[Math.floor(rand() * sitting.length)]
          const a = rand() * Math.PI * 2
          flies.push({ x: fr.x + Math.cos(a) * 170, y: fr.y + Math.sin(a) * 170, frog: fr, age: 0, life: 7 + rand() * 3, theta: a, phase: rand() * 10 })
        }
      }
      for (let k = flies.length - 1; k >= 0; k--) {
        const fl = flies[k]
        fl.age += dt
        fl.phase += dt
        const fr = fl.frog && frogs.includes(fl.frog) && fl.frog.state === 'sit' ? fl.frog : null
        if (!fr || fl.age > fl.life || !idle) {
          // nobody to buzz around: fly off
          fl.frog = null
          fl.x += Math.cos(fl.theta) * 160 * dt
          fl.y += Math.sin(fl.theta) * 160 * dt - 30 * dt
          if (fl.age > fl.life + 3 || fl.x < -20 || fl.y < -20 || fl.x > W + 20 || fl.y > H + 20) flies.splice(k, 1)
          continue
        }
        // erratic loops around the frog's head, closing in
        fl.theta += dt * (1.8 + Math.sin(fl.phase * 3.1))
        const rr = Math.max(42, 120 - fl.age * 35) * fr.size + Math.sin(fl.phase * 7) * 10
        const tx = fr.x + Math.cos(fl.theta) * rr
        const ty = fr.y + Math.sin(fl.theta) * rr * 0.8
        fl.x += (tx - fl.x) * Math.min(1, dt * 4) + Math.sin(fl.phase * 23) * 30 * dt
        fl.y += (ty - fl.y) * Math.min(1, dt * 4) + Math.cos(fl.phase * 19) * 30 * dt
      }

      for (let k = frogs.length - 1; k >= 0; k--) {
        const f = frogs[k]
        const look = FROG_LOOK[f.kind]
        if (f.state === 'out') {
          if (f.wait > 0) {
            f.wait -= dt
            if (f.wait <= 0) startHop(f, f.toX, f.toY, 0.55)
            continue
          }
        }
        if (f.state === 'in' || f.state === 'hop' || (f.state === 'out' && f.wait <= 0)) {
          f.u = Math.min(1, f.u + dt / f.dur)
          const e = f.u < 0.5 ? 2 * f.u * f.u : 1 - Math.pow(-2 * f.u + 2, 2) / 2
          // a moving pad drags its landing spot along
          const [tx, ty] = f.state === 'out' ? [f.toX, f.toY] : sitePos(f.site)
          f.x = lerp(f.fromX, tx, e)
          f.y = lerp(f.fromY, ty, e)
          if (f.state === 'in') f.alpha = Math.min(1, f.u * 1.8)
          if (f.state === 'out') f.alpha = 1 - smoothstep(0.25, 1, f.u)
          if (f.u >= 1) {
            if (f.state === 'out') {
              addWave(f.x, f.y, 0.7, 34, 2) // plop
              frogs.splice(k, 1)
              continue
            }
            if (f.state === 'hop') addWave(f.x, f.y + 10, 0.32, 26, 1.4) // a soft landing ring
            f.state = 'sit'
            f.alpha = 1
          }
          continue
        }
        // sitting: follow the pad, blink, croak, now and then hop to another pad
        ;[f.x, f.y] = sitePos(f.site)
        f.glow = Math.max(0, f.glow - dt / 2.6)
        f.heading += wrapAngle(f.face - f.heading) * Math.min(1, dt * 7)
        f.blink -= dt
        if (f.blinkLeft > 0) f.blinkLeft -= dt
        if (f.blink <= 0) {
          f.blinkLeft = 0.14
          f.blink = rand() < 0.2 ? 0.3 : (f.kind === 'tree' ? 1.5 : 2) + rand() * 4.5 // sometimes a double blink
        }
        // the tongue: out to where the fly was, back in; a fly still near the tip is caught
        if (f.tongue) {
          f.tongue.u += dt / 0.34
          if (!f.tongue.done && f.tongue.u >= 0.5) {
            f.tongue.done = true
            const tg = f.tongue
            const fi = flies.findIndex((q) => Math.hypot(q.x - tg.tx, q.y - tg.ty) < 26)
            if (fi >= 0) {
              flies.splice(fi, 1)
              f.blinkLeft = 0.3 // a satisfied gulp
            }
            // a dragonfly is too quick: it darts away
            for (const d of dragonflies) {
              if (Math.hypot(d.x - tg.tx, d.y - tg.ty) < 40) {
                d.rest = 0
                d.tx = clamp(d.x + (d.x - f.x) * 4, 30, W - 30)
                d.ty = clamp(d.y + (d.y - f.y) * 4, 30, H - 30)
              }
            }
          }
          if (f.tongue.u >= 1) {
            f.tongue = null
            f.tongueCd = 1.1 + rand() * 1.4
          }
          continue
        }
        const [mx, my] = mouth(f)
        f.tongueCd -= dt
        const fly = flies.find((q) => q.frog === f && q.age > 1.4 && Math.hypot(q.x - mx, q.y - my) < 85 * f.size)
        if (fly) {
          // turn to the fly, then flick
          f.face = Math.atan2(fly.y - f.y, fly.x - f.x)
          if (f.tongueCd <= 0 && Math.abs(wrapAngle(f.face - f.heading)) < 0.25 && rand() < dt * 4) f.tongue = { tx: fly.x, ty: fly.y, u: 0, done: false }
          continue
        }
        if (pond.level >= 2 && f.kind !== 'tree') {
          // a resting dragonfly close by is tempting (it always gets away)
          const d = dragonflies.find((q) => q.rest > 0 && Math.hypot(q.x - mx, q.y - my) < 95 * f.size)
          if (d && f.tongueCd <= 0 && rand() < dt * 0.5) {
            f.face = Math.atan2(d.y - f.y, d.x - f.x)
            f.heading = f.face
            f.tongue = { tx: d.x, ty: d.y, u: 0, done: false }
            continue
          }
        }
        if (f.croakT >= 0) {
          f.croakT += dt
          if (f.croakT > 1.3) f.croakT = -1
        } else {
          f.croak -= dt
          if (f.croak <= 0) {
            f.croakT = 0
            f.croak = span(look.croak)
            if (D.ripples && ripples.length < 24) ripples.push({ x: mx, y: my, r0: 4, age: 1.2 })
            if (f.kind === 'bull') addWave(mx, my, 0.5, 28, 1.8) // a deep croak shakes the water
          }
        }
        f.hopIn -= dt
        if (f.hopIn <= 0 && f.croakT < 0) {
          f.hopIn = span(look.hop)
          const reach = f.kind === 'toad' ? 260 : f.kind === 'tree' ? 560 : 520
          const near = freeSites(f).filter((q) => {
            if (f.kind === 'bull' && !frogSites[q].lily) return false
            const [qx, qy] = sitePos(q)
            const d = Math.hypot(qx - f.x, qy - f.y)
            return d > 30 && d < reach
          })
          if (near.length && rand() < (f.kind === 'tree' ? 0.9 : 0.75)) {
            const q = near[Math.floor(rand() * near.length)]
            const [qx, qy] = sitePos(q)
            f.site = q
            f.state = 'hop'
            const dist = Math.hypot(qx - f.x, qy - f.y)
            startHop(f, qx, qy, (f.kind === 'toad' ? 0.7 : 0.45) + dist / (f.kind === 'tree' ? 800 : 650))
            // a long hop over open water lands with a splash on the way
            if (dist > 160) addWave((f.x + qx) / 2, (f.y + qy) / 2, 0.4, 30, 1.6)
          } else f.face += (rand() - 0.5) * 1.6 // shuffle round on the spot
        }
      }
    }
    const pointer = { x: 0, y: 0, vx: 0, vy: 0, t: 0, active: false }
    const schools = new Map<number, School>()
    let obstacles: Obstacle[] = []

    // ------------------------------------------------ Enten orbit
    const orbitGeom = () => {
      const r = live.current.entenRadius
      const cx = W / 2
      const cy = H * 0.46
      if (typeof r === 'number') return { cx, cy, rx: r, ry: r }
      if (r && typeof r === 'object') return { cx, cy, rx: r.x, ry: r.y }
      // default: one circle around the centred heading + composer, like a koi ring
      const rr = Math.max(130, Math.min(W * 0.4, H * 0.36))
      return { cx, cy, rx: rr, ry: rr }
    }
    const entenCount = () => clamp(C.entenKoi?.length ?? 3, 1, 6)
    /** whole fish (body + streamers): the tail nearly reaches the next koi's head */
    const entenLength = () => {
      const g = orbitGeom()
      return clamp((((Math.PI * 2 * (g.rx + g.ry)) / 2 / entenCount()) * 0.8) / BF_MAX, 160, 760)
    }

    // ------------------------------------------------ spawning
    const randomLength = (sp: FishSpecies, ghost: boolean) =>
      sp === 'koi' ? 150 + rand() * 70
      : sp === 'minnow' ? 80 + rand() * 35
      : sp === 'kodama' ? 72 + rand() * 26
      : sp === 'saury' ? 120 + rand() * 30
      : sp === 'tuna' ? 270 + rand() * 80
      : sp === 'mackerel' ? 115 + rand() * 30
      : sp === 'cod' ? 175 + rand() * 50
      : (ghost ? 0.85 : 1) * C.sharkScale * lerp(minLength, maxLength, rand())

    /** Spawn a solo fish or a whole school; returns every new fish. */
    const spawn = (sp: FishSpecies, ghost: boolean, inside: boolean, size = 1): Fish[] => {
      const len = randomLength(sp, ghost)
      let pl = placement(rand, W, H, len * 0.6, inside)
      if (inside && !ghost) {
        // spread initial positions out so the first frame isn't a pile-up
        let bestD = -1
        for (let k = 0; k < 10; k++) {
          const c = placement(rand, W, H, 0, true)
          const d = Math.min(1e9, ...fish.map((o) => Math.hypot(o.x - c.x, o.y - c.y)))
          if (d > bestD) {
            bestD = d
            pl = c
          }
        }
      }
      const first = makeFish(rand, sp, len, pl.x, pl.y, pl.heading, ghost)
      if (size <= 1) return [first]
      // a school: a loose cluster sharing a goal, steered by boids rules
      const id = groupSeq++
      const wp = pickWaypoint(pl, rand, W, H, fish)
      schools.set(id, { id, tx: wp.x, ty: wp.y, retargetIn: 5 + rand() * 4, exiting: false, calm: 4 + rand() * 6, cx: pl.x, cy: pl.y, hx: 0, hy: 0, n: size })
      const out = [first]
      first.group = id
      for (let k = 1; k < size; k++) {
        const fl = len * (0.85 + rand() * 0.3)
        const back = len * (0.5 + rand() * 1.6)
        const side = (rand() - 0.5) * len * 2.2
        const cx = Math.cos(pl.heading)
        const cy = Math.sin(pl.heading)
        const f = makeFish(rand, sp, fl, pl.x - cx * back - cy * side, pl.y - cy * back + cx * side, pl.heading + (rand() - 0.5) * 0.3, ghost)
        f.group = id
        f.depthBase = first.depthBase + (rand() - 0.5) * 0.1
        out.push(f)
      }
      return out
    }

    /** Point on the orbit for koi i at angle a: the ring breathes very slightly, each koi drifts a hair in and out. */
    const orbitPoint = (g: ReturnType<typeof orbitGeom>, a: number, i: number, tt: number) => {
      const k = (1 + 0.012 * Math.sin(tt * 0.19)) * (1 + 0.018 * Math.sin(tt * 0.31 + i * 2.1 + a * 0.5))
      return [g.cx + Math.cos(a) * g.rx * k, g.cy + Math.sin(a) * g.ry * k] as const
    }
    /** formation angle of the ring (all koi share it, so the spacing stays even) */
    let ringAngle = 0
    const entenSlot = (o: NonNullable<Fish['orbit']>, tt: number) => {
      const dir = live.current.entenDirection === 'ccw' ? -1 : 1
      // each koi surges and eases a little around its slot (±2°), never leaving it
      return ringAngle + dir * o.frac * Math.PI * 2 + 0.035 * Math.sin(tt * 0.43 + o.i * 2.4) + 0.015 * Math.sin(tt * 0.9 + o.i)
    }
    /** even out the ring: every koi gets an evenly spaced target slot, keeping their order and moving each as little as possible */
    const respace = () => {
      const os = fish.filter((f) => f.orbit).sort((a, b) => (((a.orbit!.target % 1) + 1) % 1) - (((b.orbit!.target % 1) + 1) % 1))
      const n = os.length
      if (!n) return
      let sx = 0
      let sy = 0
      os.forEach((f, k) => {
        const a = (f.orbit!.target - k / n) * Math.PI * 2
        sx += Math.cos(a)
        sy += Math.sin(a)
      })
      const base = Math.atan2(sy, sx) / (Math.PI * 2)
      os.forEach((f, k) => {
        const tg = base + k / n
        f.orbit!.target = tg + Math.round(f.orbit!.frac - tg)
      })
    }

    /** the koi the ring started with (the pheasant takes these first, in order) */
    let originals: Fish[] = []
    const makeEnten = () => {
      const g = orbitGeom()
      const dir = live.current.entenDirection === 'ccw' ? -1 : 1
      const len = entenLength()
      const kinds = (C.entenKoi ?? DEFAULT_ENTEN_KOI).slice(0, entenCount())
      // the first koi's body is centred at the top of the ring (head a little ahead, in the swim direction)
      const R0 = (g.rx + g.ry) / 2
      ringAngle = -Math.PI / 2 + (dir * len * BF_BODY * 0.55) / R0
      for (let i = 0; i < kinds.length; i++) {
        const orbit = { i, angle: 0, frac: i / kinds.length, target: i / kinds.length, joining: false, off: null }
        const a = entenSlot(orbit, 0)
        orbit.angle = a
        const [x, y] = orbitPoint(g, a, i, 0)
        const f = makeFish(rand, 'koi', len * (1 - 0.03 * i), x, y, 0, false, kinds[i])
        f.butterfly = true
        f.orbit = orbit
        f.depthBase = f.depth = 0
        f.speed = f.v = f.prevV = live.current.entenSpeed
        // body history along the arc behind the head
        const path: number[] = []
        const R = (g.rx + g.ry) / 2
        for (let d = Math.ceil(len * 1.3); d >= 0; d -= 3) path.push(...orbitPoint(g, a - (dir * d) / R, i, -d / live.current.entenSpeed))
        f.path = path
        const [px, py] = orbitPoint(g, a - (dir * 3) / R, i, 0)
        f.heading = Math.atan2(y - py, x - px)
        fish.push(f)
      }
      originals = fish.filter((f) => f.orbit)
    }

    const makeFishes = () => {
      fish = []
      for (let i = 0; i < C.sharks; i++) fish.push(...spawn(sharkSpecies[Math.floor(rand() * sharkSpecies.length)], false, true))
      // koi come singly or in loose pairs and trios
      for (let i = 0; i < C.koi; ) {
        const size = Math.min(C.koi - i, rand() < 0.35 ? 1 : rand() < 0.6 ? 2 : 3)
        const lead = spawn('koi', false, true)[0]
        fish.push(lead)
        for (let k = 1; k < size; k++) {
          const len = randomLength('koi', false)
          const side = k % 2 ? 1 : -1
          const b = lead.length * (0.9 + k * 0.4)
          const fo = makeFish(rand, 'koi', len, lead.x - Math.cos(lead.heading) * b - Math.sin(lead.heading) * side * len * 0.45, lead.y - Math.sin(lead.heading) * b + Math.cos(lead.heading) * side * len * 0.45, lead.heading, false)
          fo.leader = lead
          fo.followSide = side
          fish.push(fo)
        }
        i += size
      }
      for (let i = 0; i < C.schools; i++) fish.push(...spawn('minnow', false, true, Math.max(1, C.schoolSize)))
      // extra species: saury and mackerel in schools (up to 6 / 5), the rest alone
      NEW_SPECIES.forEach((sp, k) => {
        const n = C.extra?.[k] ?? 0
        const group = sp === 'saury' ? 6 : sp === 'mackerel' ? 5 : 1
        for (let i = 0; i < n; i += group) fish.push(...spawn(sp, false, true, Math.min(group, n - i)))
      })
      if (C.enten) makeEnten()
      ghosts = []
      for (let i = 0; i < C.ghosts; i++) ghosts.push(...spawn(sharkSpecies[Math.floor(rand() * sharkSpecies.length)], true, true))
    }

    // ------------------------------------------------ smooth config changes: fish swim in from / out to the edges
    /** send a fish off-screen to (tx, ty); it is removed once it is out (never respawned) */
    const sendAway = (f: Fish, list: Fish[], tx: number, ty: number) => {
      f.orbit = null
      f.kj = undefined
      f.leap = undefined
      f.nibble = null
      f.group = -1
      f.leader = null
      for (const o of list) if (o.leader === f) o.leader = null
      f.kjExit = true
      f.exiting = true
      f.tx = tx
      f.ty = ty
      f.retargetIn = 1e9
      // a little brisker on the way out, so leaving doesn't drag on
      if (f.mode === 'hover') f.mode = 'cruise'
      f.speed *= 1.4
      f.vTarget = Math.max(f.vTarget, f.speed)
    }
    /** the nearest edge from (x, y), as a point well beyond it */
    const nearestExit = (x: number, y: number) => {
      const far = W + H
      const m = Math.min(x, W - x, y, H - y)
      return m === x ? ([-far, y] as const) : m === W - x ? ([W + far, y] as const) : m === y ? ([x, -far] as const) : ([x, H + far] as const)
    }
    const leave = (f: Fish, list: Fish[]) => {
      const [tx, ty] = nearestExit(f.x, f.y)
      sendAway(f, list, tx, ty)
    }
    /** pick n of the list at random */
    const pickN = <T,>(arr: T[], n: number) => {
      const a = arr.slice()
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1))
        ;[a[i], a[j]] = [a[j], a[i]]
      }
      return a.slice(0, Math.max(0, n))
    }
    /** a kanji formation or a leap the previous run left half-done: let those fish go back to normal */
    const settleLeftovers = () => {
      for (const list of [fish, ghosts])
        for (const f of list.slice()) {
          if (f.kj) {
            const k = f.kj
            f.kj = undefined
            f.lenTo = k.len0
            if (k.extra) leave(f, list)
          }
          if (f.leap) {
            f.length = f.leap.len0
            f.leap = undefined
            f.surface = 0
          }
        }
    }
    /** one Enten koi swimming in from a random edge to its slot on the ring */
    const ringJoiner = (variety: KoiVariety, frac: number, i: number) => {
      const side = Math.floor(rand() * 4)
      const x = side === 1 ? W + 90 : side === 3 ? -90 : 60 + rand() * (W - 120)
      const y = side === 0 ? -90 : side === 2 ? H + 90 : 60 + rand() * (H - 120)
      const g = orbitGeom()
      const len = entenLength() * (1 - 0.03 * i)
      const h = Math.atan2(g.cy - y, g.cx - x)
      const f = makeFish(rand, 'koi', len, x, y, h, false, variety)
      f.butterfly = true
      f.depthBase = f.depth = 0
      f.speed = f.v = f.prevV = live.current.entenSpeed
      const path: number[] = []
      for (let d = Math.ceil(len * 1.3); d >= 0; d -= 3) path.push(x - Math.cos(h) * d, y - Math.sin(h) * d)
      f.path = path
      f.heading = h
      f.orbit = { i, angle: 0, frac, target: frac, joining: true, off: null }
      return f
    }
    /** from the previous counts to the new ones: add fish at the edges, send the extra ones off */
    const reconcile = () => {
      const alive = (f: Fish) => !f.kjExit && !f.carried && !f.leap && !f.leapKoi
      // sharks and ghosts
      for (const [list, ghost, want] of [[fish, false, C.sharks], [ghosts, true, C.ghosts]] as const) {
        const have = list.filter((f) => alive(f) && f.ghost === ghost && isShark(f.species))
        if (have.length > want) for (const f of pickN(have, have.length - want)) leave(f, list)
        for (let k = have.length; k < want; k++) list.push(...spawn(sharkSpecies[Math.floor(rand() * sharkSpecies.length)], ghost, false))
      }
      // koi (not the Enten ring)
      const koi = fish.filter((f) => alive(f) && f.species === 'koi' && !f.orbit)
      if (koi.length > C.koi) for (const f of pickN(koi, koi.length - C.koi)) leave(f, fish)
      for (let k = koi.length; k < C.koi; k++) fish.push(spawn('koi', false, false)[0])
      // minnow schools: whole schools come and go, and each school grows or shrinks to the new size
      const byGroup = new Map<number, Fish[]>()
      for (const f of fish) if (alive(f) && f.species === 'minnow' && f.group >= 0) byGroup.set(f.group, [...(byGroup.get(f.group) ?? []), f])
      const ids = [...byGroup.keys()]
      if (ids.length > C.schools)
        for (const id of pickN(ids, ids.length - C.schools)) {
          const members = byGroup.get(id)!
          const cx = members.reduce((a, f) => a + f.x, 0) / members.length
          const cy = members.reduce((a, f) => a + f.y, 0) / members.length
          const [tx, ty] = nearestExit(cx, cy)
          for (const f of members) sendAway(f, fish, tx + (rand() - 0.5) * 120, ty + (rand() - 0.5) * 120)
          schools.delete(id)
          byGroup.delete(id)
        }
      const size = Math.max(1, C.schoolSize)
      for (const [id, members] of byGroup) {
        if (members.length > size) for (const f of pickN(members, members.length - size)) leave(f, fish)
        for (let k = members.length; k < size; k++) {
          const f = spawn('minnow', false, false)[0]
          f.group = id
          fish.push(f)
        }
      }
      for (let k = byGroup.size; k < C.schools; k++) fish.push(...spawn('minnow', false, false, size))
      // the extra species
      NEW_SPECIES.forEach((sp, k) => {
        const want = C.extra?.[k] ?? 0
        const have = fish.filter((f) => alive(f) && f.species === sp && !f.kj)
        if (have.length > want) for (const f of pickN(have, have.length - want)) leave(f, fish)
        const group = sp === 'saury' ? 6 : sp === 'mackerel' ? 5 : 1
        for (let i = have.length; i < want; i += group) fish.push(...spawn(sp, false, false, Math.min(group, want - i)))
      })
      // the Enten ring
      const ring = fish.filter((f) => f.orbit)
      if (!C.enten) {
        for (const f of ring) leave(f, fish)
        return
      }
      const kinds = (C.entenKoi ?? DEFAULT_ENTEN_KOI).slice(0, entenCount())
      const keep: Fish[] = []
      const rest = ring.slice()
      const missing: KoiVariety[] = []
      for (const v of kinds) {
        const j = rest.findIndex((f) => f.variety === v)
        if (j >= 0) keep.push(rest.splice(j, 1)[0])
        else missing.push(v)
      }
      for (const f of rest) leave(f, fish)
      if (!keep.length) {
        // a new ring: every koi swims in from an edge to its slot
        const g = orbitGeom()
        const dir = live.current.entenDirection === 'ccw' ? -1 : 1
        ringAngle = -Math.PI / 2 + (dir * entenLength() * BF_BODY * 0.55) / ((g.rx + g.ry) / 2)
        const made = missing.map((v, i) => ringJoiner(v, i / missing.length, i))
        fish.push(...made)
        originals = made
        return
      }
      let i = Math.max(0, ...keep.map((f) => f.orbit!.i)) + 1
      for (const v of missing) {
        const f = ringJoiner(v, rand(), i++)
        fish.push(f)
      }
      respace()
    }

    // ------------------------------------------------ glyph atlas: every glyph pre-rendered once per ink colour
    const BLACK = 0
    const WHITE = 1
    const REED = 2
    const RIPPLE = 3
    const BUBBLE = 4
    const SEAWEED = 5
    const CAUSTIC = 6
    const DRAGON = 7
    const WING = 8
    // 9: frog ink (unused since frogs became sprites)
    const WATER_INK = 10
    const RING_INK = 11
    const TONGUE_INK = 12
    const FLY_INK = 13
    const CREST_INK = 14
    const CREST_HI = 15
    const GLINT = 16
    const CAUSTIC_LT = 17
    const DROP_INK = 18
    const BIRD_EDGE = 19
    const BIRD_IRIS = 20
    const DECOR_INK: Record<number, number> = {}
    let ACCENT_INK = 0
    /** first atlas ink of the kanji border effects (eggs.ts FX_INKS), and of the finale's three ink colours */
    let FX_INK0 = 0
    let FIN_INK0 = 0
    /** ink colours as little-endian RGB words, ready to OR with an alpha byte */
    let inkRGB = new Uint32Array(0)
    let aw = 1
    let ah = 1
    /** one coverage mask (aw×ah bytes) per character, rasterised once with the real font */
    let masks = new Uint8Array(0)
    // sparse copy of the masks: only covered pixels, so stamping skips the empty ~75% of each cell
    let maskStart = new Int32Array(0)
    let maskY = new Uint8Array(0)
    let maskX = new Uint8Array(0)
    let maskV = new Uint8Array(0)
    const charIndex = new Map<string, number>()
    let atlasKey = ''
    const buildAtlas = () => {
      const L = live.current
      const key = `${dpr}|${cellWidth}|${cellHeight}|${L.accentColors.join()}|${Object.values(L.glyphs).join()}`
      if (key === atlasKey) return
      atlasKey = key
      const inks = ['#000', '#fff', 'rgb(105,175,125)', 'rgb(150,185,200)', 'rgb(180,214,228)', 'rgb(70,165,140)', 'rgb(165,212,232)', 'rgb(80,215,205)', 'rgb(205,228,240)', 'rgb(128,210,108)', 'rgb(92,150,165)', 'rgb(150,196,212)', 'rgb(255,120,140)', 'rgb(196,196,178)', 'rgb(64,168,184)', 'rgb(140,226,240)', 'rgb(236,252,255)', 'rgb(80,156,176)', 'rgb(186,234,246)', 'rgb(196,168,120)', 'rgb(150,124,255)']
      for (const k of [K_ROCK, K_CATTAIL, K_LILY, K_PETAL, K_CENTER, K_MOSS]) {
        DECOR_INK[k] = inks.length
        const t = DECOR_TINT[k]
        inks.push(`rgb(${(t[0] * 255) | 0},${(t[1] * 255) | 0},${(t[2] * 255) | 0})`)
      }
      FX_INK0 = inks.length
      inks.push(...FX_INKS)
      FIN_INK0 = inks.length
      for (const c of FIN_TINT) inks.push(`rgb(${(c[0] * 255) | 0},${(c[1] * 255) | 0},${(c[2] * 255) | 0})`)
      ACCENT_INK = inks.length
      inks.push(...L.accentColors)
      inkRGB = new Uint32Array(inks.map((c) => packColor(c) & 0xffffff))
      const chars = new Set<string>(
        [...Object.values(L.glyphs), ...Object.values(DECOR_GLYPHS), ...REED_GLYPHS, ...SUBCELL_GLYPHS, 'o.O~-=+x|/\\*,^\'≈·‿⌒<>v#()w_@&%8', FROG_GLYPHS, FX_CHARS].join('').split(''),
      )
      charIndex.clear()
      for (const ch of chars) charIndex.set(ch, charIndex.size)
      aw = Math.ceil(cellWidth * dpr)
      ah = Math.ceil(cellHeight * dpr)
      atlas.width = aw * charIndex.size
      atlas.height = ah
      const a = atlas.getContext('2d', { willReadFrequently: true })!
      a.clearRect(0, 0, atlas.width, atlas.height)
      a.font = `600 ${Math.round(cellHeight * 0.84 * dpr)}px 'Geist Mono Variable', 'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace`
      a.textAlign = 'center'
      a.textBaseline = 'middle'
      a.fillStyle = '#fff'
      for (const [ch, k] of charIndex) a.fillText(ch, (k + 0.5) * aw, (cellHeight / 2 + 0.5) * dpr)
      const d = a.getImageData(0, 0, atlas.width, ah).data
      masks = new Uint8Array(charIndex.size * aw * ah)
      for (let k = 0; k < charIndex.size; k++)
        for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) masks[(k * ah + y) * aw + x] = d[(y * atlas.width + k * aw + x) * 4 + 3]
      let nz = 0
      for (let q = 0; q < masks.length; q++) if (masks[q]) nz++
      maskStart = new Int32Array(charIndex.size + 1)
      maskY = new Uint8Array(nz)
      maskX = new Uint8Array(nz)
      maskV = new Uint8Array(nz)
      let w = 0
      for (let k = 0; k < charIndex.size; k++) {
        maskStart[k] = w
        for (let y = 0; y < ah; y++)
          for (let x = 0; x < aw; x++) {
            const m = masks[(k * ah + y) * aw + x]
            if (m) {
              maskY[w] = y
              maskX[w] = x
              maskV[w++] = m
            }
          }
      }
      maskStart[charIndex.size] = w
    }

    // per-frame draw lists (filled during the cell pass, flushed afterwards)
    let gX = new Float32Array(0)
    let gY = new Float32Array(0)
    let gC = new Uint16Array(0)
    let gI = new Uint8Array(0)
    let gA = new Uint8Array(0)
    // glyph layer: a CPU pixel buffer the glyphs are stamped into, uploaded once per frame
    let glyphImg = new ImageData(1, 1)
    let glyph32 = new Uint32Array(0)
    let stamped = new Int32Array(0) // top-left pixel offset of last frame's stamps, to clear just those
    let stampedN = 0
    let gN = 0
    const glyph = (ch: string, ink: number, x: number, y: number, alpha: number) => {
      const k = charIndex.get(ch)
      const lv = Math.round(clamp(alpha, 0, 1) * 255)
      if (k === undefined || lv < 3 || gN >= gX.length) return
      gX[gN] = x
      gY[gN] = y
      gC[gN] = k
      gI[gN] = ink
      gA[gN] = lv
      gN++
    }
    // small marks (wake dots, far-shark dashes), bucketed by alpha so each bucket is one fill
    const MARK_BUCKETS = 16
    const marks: number[][] = Array.from({ length: MARK_BUCKETS * 2 }, () => [])

    const resize = () => {
      const r = canvas.getBoundingClientRect()
      W = Math.max(1, r.width)
      H = Math.max(1, r.height)
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(W * dpr)
      canvas.height = Math.round(H * dpr)
      cols = Math.ceil(W / cellWidth)
      rows = Math.ceil(H / cellHeight)
      for (const f of [field, ghostField, underField, overField, birdField]) {
        f.width = cols * SUB
        f.height = rows * SUB
      }
      tileCanvas.width = cols
      tileCanvas.height = rows
      tileImg = new ImageData(cols, rows)
      occupied = new Uint8Array(cols * rows)
      trail = new Float32Array(cols * rows)
      const n = cols * rows + 1024
      gX = new Float32Array(n)
      gY = new Float32Array(n)
      gC = new Uint16Array(n)
      gI = new Uint8Array(n)
      gA = new Uint8Array(n)
      glyphLayer.width = canvas.width
      glyphLayer.height = canvas.height
      glyphImg = new ImageData(canvas.width, canvas.height)
      glyph32 = new Uint32Array(glyphImg.data.buffer)
      stamped = new Int32Array(n)
      stampedN = 0
      // grid: a 1px gap in the background colour between tiles, then the faint grid line on top
      gridLayer.width = canvas.width
      gridLayer.height = canvas.height
      const g = gridLayer.getContext('2d')!
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, W, H)
      g.fillStyle = live.current.background
      for (let c = 0; c <= cols; c++) g.fillRect(c * cellWidth, 0, 1, H)
      for (let rr = 0; rr <= rows; rr++) g.fillRect(0, rr * cellHeight, W, 1)
      g.fillStyle = live.current.gridColor
      const lw = 1 / dpr
      for (let c = 0; c <= cols; c++) g.fillRect(c * cellWidth, 0, lw, H)
      for (let rr = 0; rr <= rows; rr++) g.fillRect(0, rr * cellHeight, W, lw)
      atlasKey = ''
      decorCache = null
      buildAtlas()
      if (!fish.length && !ghosts.length) {
        const prev = simRef.current
        if (prev && (prev.key === simKey || live.current.transitions !== false)) {
          // keep the fish that are already swimming (decoration changes, or a smooth config change)
          fish = prev.fish.filter((f) => !f.carried)
          ghosts = prev.ghosts
          for (const [id, sc] of prev.schools) schools.set(id, sc)
          groupSeq = Math.max(0, ...schools.keys()) + 1
          // carry on the clock and the ring's angle, so nothing jumps
          t = prev.t
          ringAngle = prev.ring
          settleLeftovers()
          if (prev.key !== simKey) reconcile()
          simRef.current = { key: simKey, fish, ghosts, schools, t, ring: ringAngle }
        } else {
          makeFishes()
          simRef.current = { key: simKey, fish, ghosts, schools, t, ring: ringAngle }
        }
      }
      const ring: Ring | null = C.enten ? { ...orbitGeom(), pad: entenLength() * 0.16 + 24 } : null
      pond = hasDecor ? layoutPond(seed, W, H, safe, D, ring) : EMPTY_POND
      petals.length = 0
      dragonflies.length = 0
      if (hasDecor && D.dragonflies && pond.level >= 2)
        for (let k = 0; k < pond.level - 1; k++) dragonflies.push({ x: rand() * W, y: rand() * H * 0.3, tx: rand() * W, ty: rand() * H, heading: 0, rest: 0, phase: rand() * 10 })
      // fish slide around rocks and (loosely) lily pads
      obstacles = [
        ...pond.rocks.map((r) => ({ x: r.x, y: r.y, r: Math.max(r.rx, r.ry), firm: 0.8 })),
        ...pond.lilies.map((l) => ({ x: l.x, y: l.y, r: l.r, firm: 0.45, pad: true })),
      ]
      bubbles.length = 0
      ripples.length = 0
      // frogs sit on bigger lily pads (beside the flower) and on the larger rocks
      frogSites = []
      for (const l of pond.lilies) {
        if (l.r < 15) continue
        const a = l.flower ? Math.atan2(-l.flower.dy, -l.flower.dx) : l.rot + Math.PI
        const o = l.flower ? l.r * 0.42 : l.r * 0.12
        frogSites.push({ x: l.x + Math.cos(a) * o, y: l.y + Math.sin(a) * o, lily: l })
      }
      for (const r of pond.rocks) if (Math.max(r.rx, r.ry) >= 13) frogSites.push({ x: r.x, y: r.y - r.ry * 0.15, lily: null })
      // on screen, and never two spots so close that two frogs would overlap
      frogSites = frogSites.filter((p, k) => p.x > 20 && p.y > 20 && p.x < W - 20 && p.y < H - 20 && frogSites.slice(0, k).every((q) => Math.hypot(q.x - p.x, q.y - p.y) > 60))
      frogs.length = 0
    }

    const rgb = (r: number, g: number, b: number) => [clamp(r, 0, 255) | 0, clamp(g, 0, 255) | 0, clamp(b, 0, 255) | 0] as const

    // scratch result of sampling one cell's 2×2 block in a field
    const S = { a: 0, r: 0, g: 0, b: 0, mask: 0 }
    /** sample the 2×2 block whose top-left field pixel is (fx, fy) — lets the water shift by half cells */
    const sampleAt = (d: Uint8ClampedArray, fx: number, fy: number, fw: number) => {
      const o0 = (fy * fw + fx) * 4
      const o1 = o0 + 4
      const o2 = o0 + fw * 4
      const o3 = o2 + 4
      const a0 = d[o0 + 3]
      const a1 = d[o1 + 3]
      const a2 = d[o2 + 3]
      const a3 = d[o3 + 3]
      const sum = a0 + a1 + a2 + a3
      S.a = sum / 1020
      S.mask = 0
      if (sum === 0) return S
      S.r = (d[o0] * a0 + d[o1] * a1 + d[o2] * a2 + d[o3] * a3) / sum
      // identity channels come from the most-covered sample (no blending across fish)
      let best = o0
      let ba = a0
      if (a1 > ba) (best = o1), (ba = a1)
      if (a2 > ba) (best = o2), (ba = a2)
      if (a3 > ba) best = o3
      S.g = d[best + 1]
      S.b = d[best + 2]
      S.mask = (a0 > 90 ? 1 : 0) | (a1 > 90 ? 2 : 0) | (a2 > 90 ? 4 : 0) | (a3 > 90 ? 8 : 0)
      return S
    }

    let frameNo = 0
    let wA = new Float32Array(0)
    let wB = new Float32Array(0)
    let wC = new Float32Array(0)
    let wD = new Float32Array(0)
    let ringA = new Float32Array(0)
    let ringG = new Uint8Array(0)
    let ringTouched: number[] = []
    let wvX = new Float32Array(0)
    let wvY = new Float32Array(0)
    let caT = new Float32Array(0)
    let feather = new Float32Array(0)
    let moonC = new Float32Array(0)
    let nearDecor = new Float32Array(0)
    // kanji egg: the faint ink under the fish (2×2 masks per cell) and the border effect buffer
    let kjMask = new Uint8Array(0)
    let kjVer = -1
    let fxBuf = makeFxBuf(0, 0)
    // Enten finale: ink masks, column (colour) and brush order per cell
    let finMask = new Uint8Array(0)
    let finCol = new Uint8Array(0)
    let finOrder = new Float32Array(0)
    let finKey = ''
    // Enten itself, standing point-down in the 剣 column: its cells, and a per-cell index into them
    let sword: SwordLayout | null = null
    let swGeom: [number, number, number] | null = null
    let swDraw = 1
    let swIdx = new Int32Array(0)
    // the little red goldfish (Aka) circling the blade and ink dripping from the tip: rebuilt every frame
    let frogCell = new Int32Array(0)
    let haloK = new Float32Array(0)
    let frogTouched: number[] = []
    const fcTile: (readonly [number, number, number])[] = []
    const fcGlyph: string[] = []
    const fcA: number[] = []
    let featherKey = ''
    let decorCache: { w: number; un: Uint8ClampedArray; ov: Uint8ClampedArray } | null = null
    // a water / intensity change crossfades: for 1.5 s each frame is drawn twice, with the old and the new water,
    // and the old one fades out on top (same fish, so nothing ghosts)
    let waterKey = ''
    let waterPrev: typeof waterOld = null
    const fadeCanvas = document.createElement('canvas')
    let fadeLeft = 0
    let fadeAt = 0
    const WATER_FADE = 1.5
    const render = (t: number) => {
      const L = live.current
      const wk = JSON.stringify([L.water, L.waterIntensity])
      if (waterKey && wk !== waterKey && L.transitions !== false && !reduceMotion.matches && canvas.width > 0) {
        // (a change mid-fade restarts from the look that was showing most)
        if (!(fadeLeft > WATER_FADE / 2 && waterPrev)) {
          const [water, waterIntensity] = JSON.parse(waterKey)
          waterPrev = { water, waterIntensity }
        }
        fadeLeft = WATER_FADE
        fadeAt = performance.now()
      }
      waterKey = wk
      if (fadeLeft > 0) {
        const now = performance.now()
        fadeLeft -= (now - fadeAt) / 1000
        fadeAt = now
      }
      if (fadeLeft > 0 && waterPrev) {
        waterOld = waterPrev
        renderScene(t, false)
        waterOld = null
        if (fadeCanvas.width !== canvas.width || fadeCanvas.height !== canvas.height) {
          fadeCanvas.width = canvas.width
          fadeCanvas.height = canvas.height
        }
        const fc = fadeCanvas.getContext('2d')!
        fc.clearRect(0, 0, fadeCanvas.width, fadeCanvas.height)
        fc.drawImage(canvas, 0, 0)
        renderScene(t, true)
        const k = fadeLeft / WATER_FADE
        ctx.globalAlpha = k * k * (3 - 2 * k)
        ctx.drawImage(fadeCanvas, 0, 0)
        ctx.globalAlpha = 1
      } else {
        fadeLeft = 0
        waterPrev = null
        renderScene(t, true)
      }
    }
    const renderScene = (t: number, captions: boolean) => {
      const L = live.current
      buildAtlas()
      // --- rasterise vector shapes into the 2×2-per-cell fields
      const fw = cols * SUB
      const fh = rows * SUB
      const prep = (c2: CanvasRenderingContext2D) => {
        c2.setTransform(1, 0, 0, 1, 0, 0)
        c2.clearRect(0, 0, fw, fh)
        c2.setTransform(SUB / cellWidth, 0, 0, SUB / cellHeight, 0, 0)
      }
      prep(fctx)
      // deepest first, so nearer fish sit on top
      const order = L.depth ? [...fish].sort((a, b) => b.depth - a.depth) : fish
      for (const s of order) drawFish(fctx, s, L.depth)
      for (const tu of turtles) drawTurtle(fctx, tu)
      for (const fr of frogs) drawFrogTongue(fctx, fr)
      const fg = fctx.getImageData(0, 0, fw, fh).data
      // the pheasant (Enten easter egg) and its shadow, in a field of their own
      let bd: Uint8ClampedArray | null = null
      if (bird || perch) {
        prep(bctx)
        if (bird) drawBird(bctx, bird)
        if (perch) drawBird(bctx, perch)
        bd = bctx.getImageData(0, 0, fw, fh).data
      }
      // while it carries the koi, the fish hangs out behind the body and shows around the tail and over the wingtips
      const birdCarrying = !!bird?.prey?.carried
      let gh = fg
      if (ghosts.length) {
        prep(gctx)
        for (const s of ghosts) drawFish(gctx, s, false)
        gh = gctx.getImageData(0, 0, fw, fh).data
      }
      // decor moves slowly (reed sway, ripples): re-rasterise it every third frame only
      let un: Uint8ClampedArray | null = null
      let ov: Uint8ClampedArray | null = null
      if (hasDecor) {
        if (!decorCache || decorCache.w !== fw || frameNo % 3 === 0) {
          prep(uctx)
          drawUnder(uctx, pond, ripples, t, W, H)
          prep(octx)
          drawOver(octx, pond, t, petals, ...(swayOf() as [number, number]))
          decorCache = { w: fw, un: uctx.getImageData(0, 0, fw, fh).data, ov: octx.getImageData(0, 0, fw, fh).data }
          if (waterLevelN() === 2) {
            // high water: how close each cell is to a pad, flower or rock (for the caustic shimmer around them)
            const n = cols * rows
            if (nearDecor.length !== n) nearDecor = new Float32Array(n)
            const du = decorCache.un
            const dov = decorCache.ov
            for (let r = 0; r < rows; r++)
              for (let c = 0; c < cols; c++) {
                const o = ((r * SUB + 1) * fw + c * SUB + 1) * 4 + 3
                nearDecor[r * cols + c] = dov[o] > 90 || du[o] > 90 ? 1 : 0
              }
            for (let it = 0; it < 4; it++)
              for (let r = 0; r < rows; r++)
                for (let c = 0; c < cols; c++) {
                  const i = r * cols + c
                  const m = Math.max(c > 0 ? nearDecor[i - 1] : 0, c < cols - 1 ? nearDecor[i + 1] : 0, r > 0 ? nearDecor[i - cols] : 0, r < rows - 1 ? nearDecor[i + cols] : 0) * 0.7
                  if (m > nearDecor[i]) nearDecor[i] = m
                }
          }
        }
        un = decorCache.un
        ov = decorCache.ov
      }
      frameNo++

      const { dense, medium, light, edge } = L.glyphs
      const tick = Math.floor(t * 7) // glyph shuffle clock
      const slow = Math.floor(t * 1.5) // tile shimmer clock
      const cw = cellWidth
      const ch = cellHeight
      const tiles = tileImg.data
      if (bgKey !== L.background) {
        bgKey = L.background
        bgPacked = packColor(L.background)
      }
      new Uint32Array(tiles.buffer).fill(bgPacked)
      occupied.fill(0)
      gN = 0
      for (const m of marks) m.length = 0
      let wLight = 1 // water: crests brighten what is underneath, troughs darken it
      const setTile = (i: number, c: readonly [number, number, number]) => {
        const o = i * 4
        if (wLight !== 1) {
          tiles[o] = Math.min(255, c[0] * wLight)
          tiles[o + 1] = Math.min(255, c[1] * wLight)
          tiles[o + 2] = Math.min(255, c[2] * wLight)
        } else {
          tiles[o] = c[0]
          tiles[o + 1] = c[1]
          tiles[o + 2] = c[2]
        }
        tiles[o + 3] = 255
        occupied[i] = 1
      }
      const mark = (kind: number, alpha: number, x: number, y: number) => {
        const b = Math.min(MARK_BUCKETS - 1, Math.floor(alpha * MARK_BUCKETS))
        if (b > 0) marks[kind * MARK_BUCKETS + b].push(x, y)
      }

      /** A decoration tile (lily, petal, flower center, cattail, rock). */
      const decorTile = (i: number, x: number, y: number, kind: number, shadeIn: number, a: number, flag: number) => {
        const hi = hash(i * 7919 + 3)
        const tint = kind === K_PETAL ? petalTint(flag) : DECOR_TINT[kind] ?? DECOR_TINT[K_LILY]
        let shade = clamp(shadeIn + (hash(i * 31 + Math.floor(slow * 0.5 + hi * 3)) - 0.5) * 0.1, 0.15, 1)
        if (a < 0.7) shade *= 0.75
        const lum = 255 * Math.pow(shade, 1.55)
        setTile(i, rgb(lum * tint[0], lum * tint[1], lum * tint[2]))
        const set = DECOR_GLYPHS[kind] ?? DECOR_GLYPHS[K_LILY]
        glyph(set[Math.floor(hash(i * 2654435 + Math.floor(tick * 0.3) + Math.floor(hi * 50)) * set.length)], BLACK, x, y, lum > 120 ? 0.58 : 0.4)
      }

      // --- water: swell tables for the shimmer, and ripple rings rasterised along their circumference
      const wc = reduceMotion.matches ? null : waterConfig()
      const shimmer = !!wc && wc.shimmer
      const shimmerThr = wc?.lively ? 1.75 : 2.15
      const shimmerA = wc?.lively ? 0.34 : 0.24
      if (shimmer) {
        const m = wc!.lively ? 1.6 : 1
        if (wA.length !== cols) {
          wA = new Float32Array(cols)
          wB = new Float32Array(rows)
          wC = new Float32Array(cols + 2 * rows)
          wD = new Float32Array(cols + rows + 1)
        }
        for (let k = 0; k < cols; k++) wA[k] = Math.sin(k * 0.23 + t * 0.55 * m)
        for (let k = 0; k < rows; k++) wB[k] = Math.sin(k * 0.37 - t * 0.42 * m)
        for (let k = 0; k < wC.length; k++) wC[k] = Math.sin(k * 0.11 + t * 0.7 * m)
        for (let k = 0; k < wD.length; k++) wD[k] = Math.sin(k * 0.16 - t * 0.35 * m + 1.3)
      }
      if (ringA.length !== cols * rows) {
        ringA = new Float32Array(cols * rows)
        ringG = new Uint8Array(cols * rows)
        ringTouched = []
      }
      for (const k of ringTouched) ringA[k] = 0
      ringTouched = []
      // medium / high: moonlit water — thin crest lines from three warped wave trains, plus the (gentle) simulated ripples
      const lvR = wc ? waterLevelN() : 0
      if (lvR) simEnsure()
      const dispK = lvR === 2 ? 55 : 40 // half-cells of shift per unit of ripple slope: only fresh rings shift things, by one
      const fH = rows * SUB
      if (lvR) {
        // per-frame 1-D tables: phase_j(c, r) = X_j(c) + Y_j(r), so sin = sX·cY + cX·sY (a few multiplies per cell)
        if (wvX.length !== 6 * cols || wvY.length !== 6 * rows) {
          wvX = new Float32Array(6 * cols)
          wvY = new Float32Array(6 * rows)
        }
        const sp = wc?.lively ? 1.45 : 1
        for (let j = 0; j < 3; j++) {
          const T = WAVE_TRAINS[j]
          const k = (Math.PI * 2) / T.lam
          const kx = Math.cos(T.dir) * k
          const ky = Math.sin(T.dir) * k
          const om = k * T.v * sp
          for (let q = 0; q < cols; q++) {
            const px = q * cw + cw / 2
            const ph = px * kx + T.wa * Math.sin(px * T.wkx + t * 0.19 * (j + 1) * sp) - om * t
            wvX[6 * q + 2 * j] = Math.sin(ph)
            wvX[6 * q + 2 * j + 1] = Math.cos(ph)
          }
          for (let q = 0; q < rows; q++) {
            const py = q * ch + ch / 2
            const ph = py * ky + T.wa * 0.8 * Math.sin(py * T.wky - t * 0.15 * (j + 1) * sp + j * 1.7)
            wvY[6 * q + 2 * j] = Math.sin(ph)
            wvY[6 * q + 2 * j + 1] = Math.cos(ph)
          }
        }
        if (lvR === 2) {
          if (caT.length !== cols + rows + 16) caT = new Float32Array(cols + rows + 16)
          for (let k = 0; k < cols + 8; k++) caT[k] = Math.sin((k - 4) * cw * 0.043 + t * 0.9)
          for (let k = 0; k < rows + 8; k++) caT[cols + 8 + k] = Math.sin((k - 4) * ch * 0.061 - t * 0.7)
        }
      }
      if (lvR === 2) {
        if (moonC.length !== cols) moonC = new Float32Array(cols)
        const mx = W * (0.7 + 0.03 * Math.sin(t * 0.05))
        const mw = W * 0.1
        for (let q = 0; q < cols; q++) moonC[q] = Math.exp(-(((q * cw + cw / 2 - mx) / mw) ** 2))
      }
      // a wide, soft elliptical feather under the overlay (no edges): water continues under the heading, a little dimmer
      const fKey = `${cols}|${rows}|${W}|${H}|${safe.x}|${safe.y}|${safe.w}|${safe.h}`
      if (featherKey !== fKey) {
        featherKey = fKey
        feather = new Float32Array(cols * rows)
        const fcx = (safe.x + safe.w / 2) * W
        const fcy = (safe.y + safe.h / 2) * H
        const frx = Math.max(1, (safe.w * W) / 2)
        const fry = Math.max(1, (safe.h * H) / 2)
        for (let r = 0; r < rows; r++)
          for (let c = 0; c < cols; c++) {
            const d = Math.hypot((c * cw + cw / 2 - fcx) / frx, (r * ch + ch / 2 - fcy) / fry)
            feather[r * cols + c] = 0.5 + 0.5 * smoothstep(0.35, 1.45, d)
          }
      }
      for (const wv of waves) {
        const k = wv.age / wv.life
        const al = wv.amp * Math.pow(1 - k, 1.4) * Math.min(1, wv.age * 6)
        if (al < 0.05) continue
        // low: one ring (two when lively); medium / high: three thin rings spaced apart, inner ones fainter
        const rings = lvR ? 3 : wc?.lively ? 2 : 1
        for (let q = 0; q < rings; q++) {
          const R = lvR ? 4 + wv.speed * wv.age - q * 22 : (4 + wv.speed * wv.age) * (q ? 0.62 : 1)
          if (R < 3) break
          const aq = lvR ? al * (1 - q * 0.3) : q ? al * 0.55 : al
          const n = Math.max(8, Math.ceil((Math.PI * 2 * R) / (cw * 0.75)))
          for (let s2 = 0; s2 < n; s2++) {
            const ang = (s2 / n) * Math.PI * 2
            const px = wv.x + Math.cos(ang) * R
            const py = wv.y + Math.sin(ang) * R * 0.82
            const cc = Math.floor(px / cw)
            const rr = Math.floor(py / ch)
            if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue
            const id = rr * cols + cc
            if (aq <= ringA[id]) continue
            if (!ringA[id]) ringTouched.push(id)
            ringA[id] = aq
            // tangent direction → | / \ -
            const deg = ((Math.atan2(Math.cos(ang) * 0.82, -Math.sin(ang)) * 180) / Math.PI + 360) % 180
            ringG[id] = deg < 25 || deg >= 155 ? 3 : deg < 70 ? 2 : deg < 110 ? 0 : 1
          }
        }
      }

      // --- frog sprites, cell by cell; a soft dark halo around each (a glow while it has just arrived) and a shadow under a hop
      if (frogCell.length !== cols * rows) {
        frogCell = new Int32Array(cols * rows).fill(-1)
        haloK = new Float32Array(cols * rows).fill(1)
        frogTouched = []
      }
      for (const k of frogTouched) {
        frogCell[k] = -1
        haloK[k] = 1
      }
      frogTouched = []
      fcTile.length = 0
      fcGlyph.length = 0
      fcA.length = 0
      for (const fr of frogs) {
        const spr = FROG_SPRITES[fr.kind]
        const pt = FROG_PAINT[fr.kind]
        const moving = fr.state !== 'sit' && !(fr.state === 'out' && fr.wait > 0)
        const hopU = moving ? Math.sin(Math.PI * fr.u) : 0
        const rs = hopU > 0.2 ? spr.hop : spr.sit
        const sw = rs[0].length
        const sh = spr.sit.length
        const lift = hopU * (fr.state === 'hop' ? 24 + Math.hypot(fr.toX - fr.fromX, fr.toY - fr.fromY) * 0.12 : 30)
        const c0 = Math.round(fr.x / cw - sw / 2)
        const r0 = Math.round((fr.y - lift) / ch - sh / 2)
        const puff = fr.croakT >= 0 ? Math.max(0, Math.sin((fr.croakT / 1.3) * Math.PI * 2)) * smoothstep(0, 0.1, fr.croakT) : 0
        const breathe = 0.92 + 0.08 * Math.sin(t * 2.6 + fr.id * 1.7)
        const eyesOpen = fr.blinkLeft <= 0 && !(fr.state === 'out' && fr.wait <= 0 && fr.u > 0.6)
        const bright = 1 + 0.3 * fr.glow
        const mid = (sw - 1) / 2
        const mine: number[] = []
        for (let rr = 0; rr < rs.length; rr++)
          for (let cc = 0; cc < sw; cc++) {
            const ch0 = rs[rr][cc]
            if (ch0 === '.') continue
            const c = c0 + cc
            const r = r0 + rr
            if (c < 0 || r < 0 || c >= cols || r >= rows) continue
            if (hash(fr.id * 977 + rr * 31 + cc) > fr.alpha * 1.02) continue // dissolves in and out
            const id = r * cols + c
            let tl: RGB = pt.body
            let g = ''
            let ga = 0
            const left = cc < mid
            if (ch0 === 'E') {
              if (eyesOpen) {
                tl = pt.eye
                g = pt.pupil
                ga = 0.95
              } else {
                tl = pt.head
                g = '-'
                ga = 0.75
              }
            } else if (ch0 === 'H') tl = pt.head
            else if (ch0 === 'M') {
              tl = pt.head
              g = '_'
              ga = 0.7
            } else if (ch0 === 'L') {
              const throat = Math.abs(cc - mid) <= (fr.kind === 'bull' ? 1 : 0.5)
              if (puff > 0.25 && throat) {
                tl = [250, 246, 206]
                g = 'O'
                ga = 0.4
              } else tl = [pt.belly[0] * breathe, pt.belly[1] * breathe, pt.belly[2] * breathe]
            } else if (ch0 === 'K') {
              tl = pt.leg
              g = left ? '(' : ')'
              ga = 0.4
            } else if (ch0 === 'F') {
              tl = pt.foot
              g = moving ? (left ? '\\' : '/') : 'w'
              ga = 0.45
            } else if (ch0 === 'f') {
              tl = pt.foot
              g = 'v'
              ga = 0.45
            } else if (ch0 === 'T') {
              tl = pt.toe
              g = 'o'
              ga = 0.45
            } else if (ch0 === 'W') {
              tl = pt.wart
              g = 'o'
              ga = 0.35
            } else if (ch0 === 'B' && fr.kind === 'toad' && hash(id * 7 + 1) < 0.5) {
              g = '.'
              ga = 0.35
            }
            // light from above: the top rows a touch brighter
            const lk = bright * (1.05 - (0.1 * rr) / rs.length)
            frogCell[id] = fcTile.length
            fcTile.push(rgb(tl[0] * lk, tl[1] * lk, tl[2] * lk))
            fcGlyph.push(g)
            fcA.push(ga)
            frogTouched.push(id)
            mine.push(id)
          }
        // halo: the cells around the silhouette, darker (or lit while the glow lasts) so it stands off the pad
        const hk = fr.glow > 0.02 ? 1 + 1.1 * fr.glow : 0.42
        for (const id of mine) {
          const c = id % cols
          const r = (id - c) / cols
          for (let dr = -1; dr <= 1; dr++)
            for (let dc = -1; dc <= 1; dc++) {
              const cc = c + dc
              const r2 = r + dr
              if (cc < 0 || r2 < 0 || cc >= cols || r2 >= rows) continue
              const n2 = r2 * cols + cc
              if (frogCell[n2] >= 0) continue
              haloK[n2] = hk
              frogTouched.push(n2)
            }
        }
        if (hopU > 0.05) {
          // a small shadow on the ground under a hop
          const gr = Math.round(fr.y / ch + sh / 2 - 0.5)
          const gw = Math.max(2, sw - 2)
          const gc = Math.round(fr.x / cw - gw / 2)
          for (let q = 0; q < gw; q++) {
            const cc = gc + q
            if (cc < 0 || gr < 0 || cc >= cols || gr >= rows) continue
            const n2 = gr * cols + cc
            if (frogCell[n2] >= 0) continue
            haloK[n2] = 0.3 + 0.5 * (1 - hopU)
            frogTouched.push(n2)
          }
        }
      }

      // ---- easter eggs: the kanji's faint ink + its border effect, and the Enten finale's brushed kanji
      const nCells = cols * rows
      const kjOn = kegg.vis > 0.01
      if (kjOn && (kjVer !== kegg.ver || kjMask.length !== nCells)) {
        if (kjMask.length !== nCells) kjMask = new Uint8Array(nCells)
        else kjMask.fill(0)
        inkCells(kegg.blade.kanji, false, kegg.x0, kegg.y0, kegg.size, 0, cols, rows, cw, ch, kjMask, null, 0, null, 0, 0)
        kjVer = kegg.ver
      }
      if (fxBuf.cols !== cols || fxBuf.rows !== rows) fxBuf = makeFxBuf(cols, rows)
      else clearFx(fxBuf)
      if (kjOn) paintBorder(kegg.blade.id, fxBuf, cw, ch, t, kegg.vis)
      const kjInk = kegg.blade.ink
      const kjK = kegg.vis * 0.34
      const kjDim = 1 - 0.42 * kegg.vis
      const kjFish: RGB = [(kjInk[0] / 255) * 0.6 + 0.42, (kjInk[1] / 255) * 0.6 + 0.42, (kjInk[2] / 255) * 0.6 + 0.42]
      const finOn = finVis > 0.01 && finT >= 0
      if (finOn) {
        const g = orbitGeom()
        const key = `${cols}|${rows}|${Math.round(g.cx)}|${Math.round(g.cy)}|${Math.round(g.rx)}|${Math.round(g.ry)}`
        if (key !== finKey) {
          finKey = key
          if (finMask.length !== nCells) {
            finMask = new Uint8Array(nCells)
            finCol = new Uint8Array(nCells)
            finOrder = new Float32Array(nCells)
          } else finMask.fill(0)
          // three vertical words inside the ring, around the heading: 復讐 (right) · 剣 · 平和 (left)
          const R = Math.min(g.rx, g.ry)
          const cs = clamp(R * 0.46, 60, 230)
          const gap = cs * 0.06
          const spans = [
            [0, 2.0],
            [2.2, 1.2],
            [3.6, 2.0],
          ]
          FIN_WORDS.forEach((w, k) => {
            const n = [...w.chars].length
            const hgt = n * cs + (n - 1) * gap
            const x = g.cx + (1 - k) * cs * 1.3
            const y0 = g.cy - hgt / 2
            inkCells(w.chars, true, x - cs / 2, y0, cs, gap, cols, rows, cw, ch, finMask, finCol, k, finOrder, spans[k][0], spans[k][1])
          })
          // Enten and its saya lie on a diagonal across the ring (hilts top right, tips bottom left), as in the reference photo;
          // R = the free radius inside the koi
          swGeom = [g.cx, g.cy, Math.min(g.rx, g.ry) * 0.86]
          sword = entenSword(swGeom[0], swGeom[1], swGeom[2], 1, cw, ch, cols, rows)
          swDraw = 1
          if (swIdx.length !== nCells) swIdx = new Int32Array(nCells)
          swIdx.fill(-1)
          sword.cells.forEach((sc, k) => (swIdx[sc.i] = k))
        }
      }
      // the sword: inked in from the pommel to the tip once the three kanji are drawn, then a glint runs down the blade now and then
      const swT = finT - FIN_SWORD_AT
      const swOn = finOn && !!sword && swT > 0
      const swK = swOn ? clamp(swT / FIN_SWORD_REVEAL, 0, 1) : 0
      const glintPos = swT > FIN_SWORD_REVEAL ? ((swT - FIN_SWORD_REVEAL) % 4.2) / 1.1 - 0.15 : -9
      // the blade slides out of the habaki, point first, once the hilt is inked
      if (finOn && sword && swGeom) {
        const u = clamp((swT / FIN_SWORD_REVEAL - 0.3) / 0.55, 0, 1)
        const e = swT <= 0 ? 1 : 1 - (1 - u) ** 2
        if (e !== swDraw) {
          swDraw = e
          for (const sc of sword.cells) swIdx[sc.i] = -1
          sword = entenSword(swGeom[0], swGeom[1], swGeom[2], e, cw, ch, cols, rows)
          sword.cells.forEach((sc, k) => (swIdx[sc.i] = k))
        }
      }

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c
          const x = c * cw
          const y = r * ch
          const hi = hash(i * 9973 + 17)
          let fx = c * SUB
          let fy = r * SUB
          let p0 = 0
          let p1 = 0
          let p2 = 0
          const kf = feather[i]
          wLight = 1
          if (lvR) {
            const ox = 6 * c
            const oy = 6 * r
            p0 = wvX[ox] * wvY[oy + 1] + wvX[ox + 1] * wvY[oy]
            p1 = wvX[ox + 2] * wvY[oy + 3] + wvX[ox + 3] * wvY[oy + 2]
            p2 = wvX[ox + 4] * wvY[oy + 5] + wvX[ox + 5] * wvY[oy + 4]
            const hv = hCur[i]
            const sgx = (hCur[i + (c < cols - 1 ? 1 : 0)] - hCur[i - (c > 0 ? 1 : 0)]) / (2 * cw)
            const sgy = (hCur[i + (r < rows - 1 ? cols : 0)] - hCur[i - (r > 0 ? cols : 0)]) / (2 * ch)
            // gentle refraction: at most one half-cell, and only on the steep face of a fresh ring
            const dx = clamp(Math.round(sgx * dispK * kf), -1, 1)
            const dy = clamp(Math.round(sgy * dispK * kf * 0.8), -1, 1)
            fx = clamp(fx + dx, 0, fw - 2)
            fy = clamp(fy + dy, 0, fH - 2)
            wLight = 1 + clamp((hv * 0.35 + p0 * 0.035 + p1 * 0.025) * kf, -0.12, 0.16)
          }
          // kanji egg: the rest of the pond dims a little, so the kanji and its border effect stand out
          if (kjOn && !kjMask[i] && fxBuf.a[i] === 0) wLight *= kjDim
          if (bd) {
            sampleAt(bd, c * SUB, r * SUB, fw)
            if (S.a > 0.08) {
              const part = birdPart(S.b)
              if (part === B_SHADOW) {
                if (S.a > 0.3) {
                  wLight *= 0.42
                  // over open water a shadow can't be darker than black: a sparse stipple stands in for it
                  sampleAt(fg, fx, fy, fw)
                  const fa = S.a
                  let da = 0
                  if (ov) da = sampleAt(ov, fx, fy, fw).a
                  if (un) da = Math.max(da, sampleAt(un, fx, fy, fw).a)
                  if (fa < 0.1 && da < 0.1) {
                    if ((c + r) % 2 === 0) glyph('·', BIRD_EDGE, x, y, 0.3)
                    continue
                  }
                }
              } else if (birdCarrying && (part === B_PRIMARY || S.a <= 0.34) && sampleAt(fg, fx, fy, fw).a > 0.3) {
                // falls through to the fish below
              } else if (S.a > 0.34) {
                // ---- the pheasant: tiles in its part's colour, iridescent glints on the head and body
                const tint = BIRD_TINT[part]
                const shade = clamp(S.r / 255 + (hash(i * 31 + Math.floor(slow * 2 + hi * 3)) - 0.5) * 0.12, 0.2, 1) * (S.a < 0.7 ? 0.85 : 1)
                const lum = 255 * Math.pow(shade, 1.2)
                setTile(i, rgb(lum * tint[0], lum * tint[1], lum * tint[2]))
                const roll = hash(i * 131 + Math.floor(t * 6 + hi * 9))
                if ((part === B_HEAD || part === B_BODY) && roll < (part === B_HEAD ? 0.35 : 0.15)) glyph(roll < 0.08 ? '*' : '%', BIRD_IRIS, x, y, 0.9)
                else {
                  const set = part === B_HEAD ? '@&' : part === B_FACE ? 'oo' : part === B_BEAK ? '>>' : part === B_WING ? '=<>' : part === B_WINGBAR ? '==' : part === B_PRIMARY ? '/\\|' : part === B_TAIL ? '==' : part === B_TAILBAR ? '##' : '%&8'
                  const dark = part === B_PRIMARY || part === B_TAILBAR
                  glyph(set[Math.floor(hash(i * 2654435 + Math.floor(t * 4) + Math.floor(hi * 50)) * set.length)], dark ? WHITE : BLACK, x, y, dark ? 0.32 : 0.5)
                }
                continue
              } else {
                glyph(SUBCELL_GLYPHS[S.mask] || edge[Math.floor(hi * edge.length)], BIRD_EDGE, x, y, 0.4 + S.a)
                continue
              }
            }
          }
          if (swOn) {
            const si = swIdx[i]
            // the pair lies behind 復讐's and 平和's strokes (they stay legible where it crosses their corners) and over 剣, which steps back
            if (si >= 0 && !(finMask[i] && finCol[i] !== 1 && finT > finOrder[i] && POPCOUNT4[finMask[i]] >= 3)) {
              // ---- Enten: the hilt inked in, the blade sliding out, a glint running down the blade
              const sc = sword!.cells[si]
              const rt = swT - sc.ord * FIN_SWORD_REVEAL
              if (rt > 0) {
                const a = finVis * Math.min(1, rt * 4)
                const gl = sc.part === 1 ? Math.exp(-(((sc.along - glintPos) / 0.05) ** 2)) : 0
                const star = gl > 0.5 && sc.part === 1 && sc.tile !== null
                if (sc.tile) {
                  const m = a * (1 + 0.3 * Math.exp(-rt * 3))
                  setTile(i, rgb(Math.min(255, sc.tile[0] * m + gl * 60), Math.min(255, sc.tile[1] * m + gl * 60), Math.min(255, sc.tile[2] * m + gl * 60)))
                }
                if (star || sc.ch !== ' ') glyph(star ? '*' : sc.ch, star ? FX_INK0 + 26 : FX_INK0 + sc.ink, x, y, (sc.tile ? 0.9 : 0.85) * a)
                continue
              }
            }
          }
          if (finOn && finMask[i]) {
            // ---- Enten finale: brushed kanji, revealed down each column, wet (brighter) for a moment
            const rt = finT - finOrder[i]
            if (rt > 0) {
              const m = finMask[i]
              const tint = FIN_TINT[finCol[i]]
              // 剣 steps back a little behind the sword
              const a = finVis * Math.min(1, rt * 3) * (finCol[i] === 1 ? 1 - 0.15 * swK : 1)
              if (POPCOUNT4[m] >= 3) {
                const lum = 230 * a * (1 + 0.45 * Math.exp(-rt * 2.4))
                setTile(i, rgb(lum * tint[0], lum * tint[1], lum * tint[2]))
                glyph('%#8@'[Math.floor(hi * 4)], BLACK, x, y, 0.2 * a)
              } else glyph(SUBCELL_GLYPHS[m] || '.', FIN_INK0 + finCol[i], x, y, 0.85 * a)
              continue
            }
          }
          const fci = frogCell[i]
          if (fci >= 0) {
            // ---- 0. idle frog sprite cell
            setTile(i, fcTile[fci])
            if (fcGlyph[fci]) glyph(fcGlyph[fci], BLACK, x, y, fcA[fci])
            continue
          }
          if (haloK[i] !== 1) wLight *= haloK[i]
          sampleAt(fg, fx, fy, fw)
          const a = S.a
          const fr = S.r
          const fgG = S.g
          const fgB = S.b
          const fMask = S.mask
          if (fgG >= FROG_G - 3 && a > 0.06) {
            // ---- 0b. a frog's tongue
            if (a > 0.36) {
              setTile(i, rgb(255 * FROG_TONGUE_TINT[0], 255 * FROG_TONGUE_TINT[1], 255 * FROG_TONGUE_TINT[2]))
              glyph('=', BLACK, x, y, 0.5)
            } else glyph('-', TONGUE_INK, x, y, 0.35 + a)
            continue
          }
          if (kjOn && fxBuf.a[i] > 0 && a < 0.42) {
            // ---- kanji egg: the blade's border effect (only in the border band)
            const tl = fxBuf.tile[i]
            if (tl >= 0) setTile(i, rgb(tl & 255, (tl >> 8) & 255, (tl >> 16) & 255))
            if (fxBuf.ch[i]) glyph(fxBuf.ch[i], FX_INK0 + fxBuf.ink[i], x, y, fxBuf.a[i])
            continue
          }
          if (a > 0.08) trail[i] = Math.max(trail[i], Math.min(1, a))
          let oa = 0
          let okind = 0
          let oshade = 0
          let oflag = 0
          if (ov && !(kjOn && kjMask[i])) {
            // (pads and flowers give way to the kanji's strokes)
            sampleAt(ov, fx, fy, fw)
            oa = S.a
            if (oa > 0) {
              okind = Math.round(S.g / KIND_STEP)
              oshade = S.r
              oflag = S.b
            }
          }

          // ---- 1. floating decor above the fish (lily pads, flowers, cattails)
          // (a turtle swims at the surface, over the pads)
          if (oa > 0.42 && okind !== K_REED && !(a > 0.42 && turtles.length && fgG >= TURTLE_G - 8 && fgG < FROG_G - 3)) {
            decorTile(i, x, y, okind, oshade / 255, oa, oflag)
            continue
          }
          if (a > 0.42) {
            // ---- 2. solid fish tile
            const rawIdx = Math.floor(fgG / SPECIES_STEP)
            const spIdx = clamp(rawIdx, 0, SPECIES_CODE.length - 1)
            const sp = SPECIES_CODE[spIdx]
            const shp = rawIdx === SPECIES_CODE.length ? TURTLE_SHAPE : SHAPES[sp]
            let tint: RGB
            const variety = sp === 'koi' ? KOI_VARIETIES[clamp(Math.round((fgG - spIdx * SPECIES_STEP - 8) / 3), 0, KOI_VARIETIES.length - 1)] : null
            if (fgB > 225) tint = variety ? KOI_FIN_TINT[variety] ?? KOI_FIN : shp.finTint ?? shp.tint
            else if (variety) tint = fgB < 25 ? KOI_BASE[variety] : PATTERN_TINT[clamp(Math.round(fgB / 50) * 50, P_RED, P_GOLD)]
            else if (sp === 'minnow' && fgB >= 175 && fgB <= 225) tint = kjFish // a minnow holding a kanji stroke
            else if (shp.pattern && fgB >= 25) tint = shp.pattern[clamp(Math.round(fgB / 50) * 50, P_RED, P_GOLD)] ?? shp.tint
            else tint = shp.tint
            if (rawIdx === SPECIES_CODE.length) {
              // ---- a sea turtle: glyphs by part (amber scutes, dark seams, pale rim, spotted grey-green skin)
              const fin = fgB > 225
              const flag = fin ? 255 : clamp(Math.round(fgB / 50) * 50, 0, P_GOLD)
              const sh2 = clamp(fr / 255, 0.15, 1) * (a < 0.7 ? 0.75 : 1)
              const l2 = 255 * Math.pow(sh2, 1.25)
              setTile(i, rgb(l2 * tint[0], l2 * tint[1], l2 * tint[2]))
              const tg = fin ? (hash(i * 7 + Math.floor(slow)) < 0.3 ? 'o' : '=') : flag === P_GOLD ? '@' : flag === P_BLACK ? '#' : flag === P_RED ? '=' : flag === P_WHITE ? 'o' : '%'
              glyph(tg, flag === P_BLACK ? WHITE : BLACK, x, y, flag === P_BLACK ? 0.28 : 0.55)
              continue
            }
            const shimmer = (hash(i * 31 + Math.floor(slow + hi * 3)) - 0.5) * 0.16
            let shade = clamp(fr / 255 + shimmer, 0.12, 1)
            if (a < 0.7) shade *= 0.72 // soft edge cells are dimmer
            // koi scales are glossy: a flatter curve keeps their whites and reds bright
            const lum = 255 * Math.pow(shade, sp === 'koi' ? 1.2 : sp === 'kodama' ? 0.85 : 1.55)
            let tr = lum * tint[0]
            let tg = lum * tint[1]
            let tb = lum * tint[2]
            const roll = hash(i * 131 + Math.floor(tick * 0.35 + hi * 9))
            const set = shade > 0.8 ? dense : shade > 0.55 ? medium : light
            const g = set[Math.floor(hash(i * 2654435 + tick + Math.floor(hi * 50)) * set.length)]
            const tileLum = (tr + tg + tb) / 3
            if (roll < L.accentChance * 0.3) {
              // tinted tile
              const ac = hexToRgb(L.accentColors[Math.floor(hash(i + tick) * L.accentColors.length)])
              tr = tr * 0.45 + ac[0] * 0.45
              tg = tg * 0.45 + ac[1] * 0.45
              tb = tb * 0.45 + ac[2] * 0.45
              glyph(g, BLACK, x, y, 0.55)
            } else if (roll < L.accentChance) {
              glyph(g, ACCENT_INK + Math.floor(hash(i * 7 + slow) * L.accentColors.length), x, y, 1)
            } else if (roll > 0.965) {
              glyph(g, WHITE, x, y, 0.96)
            } else if (tileLum < 55 || (variety === 'karasu' && fgB < 25)) {
              // dark (black) tiles get a light glyph, so a black koi still reads on a black page
              glyph(g, WHITE, x, y, variety === 'karasu' ? 0.34 + 0.3 * shade : 0.3)
            } else {
              glyph(g, BLACK, x, y, lum > 120 ? 0.64 : 0.45)
            }
            setTile(i, rgb(tr, tg, tb))
            continue
          }
          if (okind === K_REED && oa > 0.22) {
            // ---- 3. reed stem: a directional glyph, no tile
            glyph(REED_GLYPHS[clamp(Math.round((oshade - 10) / 50), 0, 4)], REED, x, y, (0.55 + oa * 0.4) * 0.95)
            continue
          }
          if (oa > 0.12 && okind !== K_REED) {
            // ---- 4. ragged edge of a pad / flower
            glyph(edge[Math.floor(hash(i * 977 + Math.floor(tick * 0.2)) * edge.length)], DECOR_INK[okind] ?? DECOR_INK[K_LILY], x, y, ((70 + oa * 120) / 255) * 0.85)
            continue
          }
          if (a > 0.1) {
            // ---- 5. fish edge: pick the glyph by which part of the cell is covered
            const pick = hash(i * 977 + Math.floor(tick * 0.5))
            let g = SUBCELL_GLYPHS[fMask]
            if (fgB > 225 && a < 0.3) g = pick < 0.3 ? '~' : g && fMask !== 15 ? g : edge[Math.floor(pick * edge.length)] // wispy fin tips
            else if (fgB > 225 && pick < 0.45) g = 'o'
            else if (!g || fMask === 15 || pick > 0.8) g = edge[Math.floor(pick * edge.length)]
            glyph(g, WHITE, x, y, ((110 + a * 120) / 255) * 0.85)
            continue
          }
          if (kjOn && kjMask[i]) {
            // ---- kanji egg: faint ink of the kanji under the fish, so the character reads at a glance
            const cov = POPCOUNT4[kjMask[i]] / 4
            const k2 = kjK * cov
            setTile(i, rgb(kjInk[0] * k2, kjInk[1] * k2, kjInk[2] * k2))
            continue
          }
          if (ringA[i] > 0.05) {
            // ---- 5b. water ripple ring: a directional glyph along the ring (soft teal at medium / high)
            if (lvR) glyph(RING_GLYPHS[ringG[i]], RING_INK, x, y, Math.min(1, ringA[i]) * (lvR === 2 ? 0.6 : 0.46) * (0.3 + 0.7 * kf))
            else glyph(RING_GLYPHS[ringG[i]], RING_INK, x, y, Math.min(1, ringA[i]) * 0.5 * (0.2 + 0.8 * kf))
            continue
          }
          if (un) {
            sampleAt(un, fx, fy, fw)
            const ua = S.a
            if (ua > 0.1) {
              const uk = Math.round(S.g / KIND_STEP)
              if ((uk === K_ROCK || uk === K_MOSS) && ua > 0.42) {
                // ---- 6. pebbles and moss on the floor
                decorTile(i, x, y, uk, S.r / 255, ua, 0)
                continue
              }
              if (uk === K_SEAWEED && ua > 0.15) {
                glyph(REED_GLYPHS[clamp(Math.round((S.r - 10) / 50), 0, 4)], SEAWEED, x, y, 0.3 + ua * 0.45)
                continue
              }
              if (uk === K_CAUSTIC) {
                if (hash(i * 389 + Math.floor(t * 0.7 + hi * 5)) < 0.55) glyph(hi < 0.4 ? '~' : hi < 0.75 ? '-' : '.', CAUSTIC, x, y, (0.1 + ua * 0.22) * kf)
                continue
              }
              if (uk === K_RIPPLE && ua > 0.18) {
                glyph(hi < 0.5 ? '~' : '.', RIPPLE, x, y, ua * 0.55 * kf)
                continue
              }
            }
          }
          if (trail[i] > 0.12 && hi < 0.75) {
            // ---- 7. wake: small fading squares where a fish just passed
            mark(0, trail[i] * 0.4, x + cw / 2 - 1.5, y + ch / 2 - 1.5)
            continue
          }
          if (ghosts.length) {
            sampleAt(gh, fx, fy, fw)
            if (S.a > 0.35 && hash(i * 613 + Math.floor(t * 0.8 + hi * 4)) < 0.3) {
              // ---- 8. distant shark: sparse dashes
              mark(1, 0.35 + 0.35 * hi, x + cw / 2 - 3, y + ch / 2)
              continue
            }
          }
          if (lvR) {
            // ---- 9b. medium / high: moonlit water — thin broken crest lines, specks of light, rare glints
            const hl = lvR === 2
            const sum = p0 + p1 + p2
            if (hl) {
              // ---- high: richer moonlit water — longer flowing crests, a soft band of moonlight,
              // glints that fade in and out smoothly, and caustic shimmer around the pads and rocks
              const moon = moonC[c]
              const tw = 0.5 + 0.5 * Math.sin(t * (0.9 + hi * 1.3) + hi * 40) // smooth per-cell twinkle
              const gl = (sum - 2.42) / 0.58 + moon * 0.45
              if (gl > 0 && tw > 0.6) {
                const k = Math.min(1, gl) * ((tw - 0.6) / 0.4)
                glyph(k > 0.7 && hi < 0.35 ? '*' : k > 0.4 && hi < 0.6 ? '+' : '·', GLINT, x, y, (0.3 + 0.6 * k) * kf)
                continue
              }
              let e = -1
              let other = 0
              // in the moonlight band the crests run a little wider and brighter
              const mT = 0.05 * moon
              const e0 = (p0 - 0.962 + mT) / (0.038 + mT)
              const e1 = (p1 - 0.96 + mT) / (0.04 + mT)
              const e2 = (p2 - 0.962 + mT) / (0.038 + mT)
              if (e0 > e) { e = e0; other = p1 + p2 }
              if (e1 > e) { e = e1; other = p0 + p2 }
              if (e2 > e) { e = e2; other = p0 + p1 }
              // a slow, smooth break-up (no per-frame noise), so the lines stay long and flow
              if (e > 0 && other * 0.5 + 0.25 * Math.sin(c * 0.21 + r * 0.13 + t * 0.4) > -0.62) {
                const g2 = hash(i * 29 + 3)
                const lit = e * (0.75 + 0.25 * tw) + moon * 0.6
                if (moon > 0.25 && e > 0.35 && tw > 0.72) {
                  // moonlight catching a crest
                  glyph(tw > 0.93 && moon > 0.6 && hi < 0.3 ? '+' : '·', GLINT, x, y, (0.35 + 0.55 * moon * ((tw - 0.72) / 0.28)) * kf)
                  continue
                }
                const g = e > 0.85 && g2 < 0.1 ? '·' : e > 0.6 && g2 < 0.16 ? '⌒' : e < 0.25 ? '-' : '~'
                glyph(g, lit > 0.7 ? CREST_HI : CREST_INK, x, y, Math.min(0.9, 0.22 + e * 0.32 + moon * 0.38) * kf)
                continue
              }
              const nd = nearDecor[i]
              if (nd > 0.06) {
                // caustics: light dancing on the floor close to the decor
                // a fine moving web: where the two bands cancel (bent by the long swell)
                const sh = clamp(Math.round(p0 * 2), -2, 2)
                const web = Math.abs(caT[c + 4 + sh] + caT[cols + 8 + r + 4 - sh] + 0.3 * p1)
                if (web < 0.06 + 0.2 * nd) glyph(web < 0.08 ? '·' : hi < 0.5 ? '.' : ',', web < 0.1 ? CREST_HI : CAUSTIC_LT, x, y, (0.2 + 0.6 * nd) * (0.55 + 0.45 * tw) * kf)
              }
              continue
            }
            const fl = hash(i * 13 + Math.floor(t * 2.2 + hi * 7)) // slow twinkle
            if (sum > (hl ? 2.5 : 2.62) && fl < (hl ? 0.42 : 0.3)) {
              // where all three trains peak together: a glint
              glyph(hl ? (fl < 0.05 ? '*' : fl < 0.13 ? '+' : '·') : '·', GLINT, x, y, (hl ? 0.55 : 0.42) * kf)
              continue
            }
            // the strongest crest here (medium uses the two long trains, high all three)
            let e = -1
            let other = 0
            const e0 = (p0 - WAVE_TRAINS[0].thr) / (1 - WAVE_TRAINS[0].thr)
            const e1 = (p1 - WAVE_TRAINS[1].thr) / (1 - WAVE_TRAINS[1].thr)
            const e2 = hl ? (p2 - WAVE_TRAINS[2].thr) / (1 - WAVE_TRAINS[2].thr) : -1
            if (e0 > e) { e = e0; other = p1 + p2 }
            if (e1 > e) { e = e1; other = p0 + p2 }
            if (e2 > e) { e = e2; other = p0 + p1 }
            if (e > 0 && other * 0.5 + (fl - 0.5) * 0.55 > (hl ? -0.42 : -0.18)) {
              // broken where the other trains are in a trough, so lines come and go as they drift
              const g2 = hash(i * 29 + 3)
              const g = e > 0.8 && g2 < 0.14 ? '·' : e > 0.55 && g2 < 0.22 ? '⌒' : e < 0.3 ? '-' : '~'
              glyph(g, e > 0.65 ? CREST_HI : CREST_INK, x, y, ((hl ? 0.22 : 0.17) + e * (hl ? 0.3 : 0.22)) * kf)
              continue
            }
            if (hl) {
              // caustics: faint flecks on the floor, bent by the long swell
              const sh = clamp(Math.round(p0 * 2), -2, 2)
              const cv = caT[c + 4 + sh] * caT[cols + 8 + r + 4 - sh] * 1.25 + 0.25 * p1 + 0.25
              if (cv > 1.25 + (hi - 0.5) * 0.06) glyph(hi < 0.5 ? '.' : ',', CAUSTIC_LT, x, y, (0.1 + (cv - 1.25) * 0.3) * kf)
            }
            continue
          }
          if (shimmer) {
            // ---- 9. open water: the swell's crests as faint drifting ~ - . glyphs
            const hgt = wA[c] + wB[r] + wC[c + 2 * r] + wD[c - r + rows]
            const thr = shimmerThr + (hi - 0.5) * 0.7
            if (hgt > thr) {
              const k = hgt - thr
              glyph(k > 0.9 ? '~' : k > 0.45 ? '-' : '.', WATER_INK, x, y, shimmerA * Math.min(1, 0.45 + k * 0.6) * (0.2 + 0.8 * kf))
            }
          }
        }
      }

      const gCellN = gN
      // --- bubbles on top, except where a tile already sits
      for (const b of bubbles) {
        const c = Math.floor(b.x / cw)
        const r = Math.floor(b.y / ch)
        if (c < 0 || r < 0 || c >= cols || r >= rows) continue
        if (occupied[r * cols + c]) continue
        const k = b.age / b.life
        const alpha = Math.min(1, b.age * 3) * (1 - k * k)
        glyph(k < 0.3 ? '.' : k < 0.75 ? 'o' : 'O', BUBBLE, c * cw, r * ch, alpha * 0.85)
      }

      // --- splash droplets (high): flying specks, drawn above their landing point
      for (const d of drops) {
        const c = Math.floor(d.x / cw)
        const r = Math.floor((d.y - d.z * 0.7) / ch)
        if (c < 0 || r < 0 || c >= cols || r >= rows) continue
        glyph(d.z > 12 ? '·' : '.', DROP_INK, c * cw, r * ch, 0.55)
      }

      // --- dragonflies: a bright body and tail, flickering wings
      for (const d of dragonflies) {
        const c = Math.floor(d.x / cw)
        const r = Math.floor(d.y / ch)
        const hx = Math.cos(d.heading)
        const hy = Math.sin(d.heading)
        const dirGlyph = ['|', '/', '\\', '-'][strandCode(0, 0, hx, hy)]
        const put = (cc: number, rr: number, g: string, ink: number, al: number) => {
          if (cc >= 0 && rr >= 0 && cc < cols && rr < rows) glyph(g, ink, cc * cw, rr * ch, al)
        }
        put(c, r, 'o', DRAGON, 1)
        for (let k = 1; k <= 2; k++) put(Math.round(c - (hx * k * ch) / cw), Math.round(r - hy * k), k === 1 ? '=' : dirGlyph, DRAGON, 0.9 - k * 0.15)
        const flap = Math.sin(d.phase * 20) > 0
        const wx = Math.round((-hy * ch) / cw)
        const wy = Math.round(hx)
        put(c + wx, r + wy, flap ? 'x' : '+', WING, 0.75)
        put(c - wx, r - wy, flap ? 'x' : '+', WING, 0.75)
      }

      // --- flies: a buzzing speck
      for (const fl of flies) {
        const c = Math.floor(fl.x / cw)
        const r = Math.floor(fl.y / ch)
        if (c < 0 || r < 0 || c >= cols || r >= rows || occupied[r * cols + c]) continue
        glyph(Math.sin(fl.phase * 40) > 0 ? '*' : '+', FLY_INK, c * cw, r * ch, 0.85)
      }

      // --- composite: background → tiles (one scaled blit) → gaps + grid → marks → glyphs
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.globalAlpha = 1
      tctx.putImageData(tileImg, 0, 0)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(tileCanvas, 0, 0, cols, rows, 0, 0, cols * cw * dpr, rows * ch * dpr)
      ctx.drawImage(gridLayer, 0, 0)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      for (let k = 0; k < 2; k++) {
        for (let b = 1; b < MARK_BUCKETS; b++) {
          const list = marks[k * MARK_BUCKETS + b]
          if (!list.length) continue
          const al = (b + 0.5) / MARK_BUCKETS
          ctx.fillStyle = k === 0 ? `rgba(150,158,165,${al})` : `rgba(210,210,215,${al})`
          ctx.beginPath()
          for (let j = 0; j < list.length; j += 2) {
            if (k === 0) ctx.rect(list[j], list[j + 1], 3, 3)
            else ctx.rect(list[j], list[j + 1], 6, 1.2)
          }
          ctx.fill()
        }
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      // stamp glyphs into the pixel buffer (cells never overlap, so plain writes, no blending)
      const CW = canvas.width
      const CH = canvas.height
      for (let k = 0; k < stampedN; k++) {
        const o = stamped[k]
        for (let yy = 0; yy < ah; yy++) glyph32.fill(0, o + yy * CW, o + yy * CW + aw)
      }
      stampedN = 0
      for (let k = 0; k < gN; k++) {
        const ox = Math.round(gX[k] * dpr)
        const oy = Math.round(gY[k] * dpr)
        if (ox < 0 || oy < 0 || ox + aw > CW || oy + ah > CH) continue
        const o = oy * CW + ox
        stamped[stampedN++] = o
        // glyphs added after the cell pass (bubbles, dragonflies) may share a cell: clear it first
        if (k >= gCellN) for (let yy = 0; yy < ah; yy++) glyph32.fill(0, o + yy * CW, o + yy * CW + aw)
        const rgbw = inkRGB[gI[k]]
        const al = gA[k] + 1
        const ch0 = gC[k]
        for (let q = maskStart[ch0], qe = maskStart[ch0 + 1]; q < qe; q++) glyph32[o + maskY[q] * CW + maskX[q]] = (rgbw | (((maskV[q] * al) >> 8) << 24)) >>> 0
      }
      lctx.putImageData(glyphImg, 0, 0)
      ctx.drawImage(glyphLayer, 0, 0)
      if (captions) drawCaptions()
    }
    /** small captions for the easter eggs (canvas text, so the kanji use whatever CJK font the system has) */
    const drawCaptions = () => {
      const kv = kegg.vis
      const fv = finVis > 0.01 && finT >= 0
      if (kv < 0.02 && !fv) return
      ctx.save()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.shadowColor = 'rgba(0,0,0,0.95)'
      ctx.shadowBlur = 10
      ctx.textBaseline = 'alphabetic'
      const serif = `'Noto Serif JP', 'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif CJK JP', serif`
      const mono = `'Geist Mono Variable', 'Geist Mono', ui-monospace, monospace`
      const capMode = kanjiConfig()?.captions ?? 'kanji'
      if (kv >= 0.02 && capMode) {
        const bl = kegg.blade
        let x = kegg.x0 + kegg.size + 28
        let align: CanvasTextAlign = 'left'
        if (x > W - 300) {
          x = kegg.x0 - 28
          align = 'right'
        }
        const y = kegg.y0 + kegg.size * 2 - 40
        const c = bl.ink
        ctx.textAlign = align
        ctx.globalAlpha = kv
        ctx.fillStyle = `rgb(${Math.min(255, c[0] * 0.6 + 110)},${Math.min(255, c[1] * 0.6 + 110)},${Math.min(255, c[2] * 0.6 + 110)})`
        ctx.font = `600 22px ${serif}`
        if (capMode === 'full') {
          ctx.fillText(`${bl.kanji} · ${bl.name}`, x, y)
          ctx.globalAlpha = kv * 0.62
          ctx.fillStyle = 'rgb(220,224,230)'
          ctx.font = `400 11.5px ${mono}`
          ctx.fillText(bl.note, x, y + 20)
        } else ctx.fillText(bl.kanji, x, y)
      }
      ctx.restore()
    }

    // ------------------------------------------------ simulation step
    let raf = 0
    let last = performance.now()
    let t = 0
    let bubbleClock = 0
    let rippleClock = 1

    /** a newcomer swims in from the edge, curves onto the ring behind its slot, then settles into it */
    const stepJoin = (f: Fish, tx: number, ty: number, dt: number, speedMul: number) => {
      const o = f.orbit!
      const px = f.x
      const py = f.y
      const dist = Math.hypot(tx - f.x, ty - f.y)
      if (!o.off && dist < 30) o.off = [f.x - tx, f.y - ty]
      if (o.off) {
        const k = Math.exp(-dt * speedMul * 1.6)
        o.off[0] *= k
        o.off[1] *= k
        f.x = tx + o.off[0]
        f.y = ty + o.off[1]
        if (Math.hypot(o.off[0], o.off[1]) < 0.8) {
          o.joining = false
          o.off = null
        }
      } else {
        // aim a little ahead of the slot while far off, straight at it when close
        const g = orbitGeom()
        const dir = live.current.entenDirection === 'ccw' ? -1 : 1
        const [ax, ay] = dist > 170 ? orbitPoint(g, o.angle + dir * 0.22, o.i, t) : [tx, ty]
        const dh = wrapAngle(Math.atan2(ay - f.y, ax - f.x) - f.heading)
        f.heading += clamp(dh, -2.2 * dt * speedMul, 2.2 * dt * speedMul)
        const v = clamp(dist * 0.9, live.current.entenSpeed * 1.2, live.current.entenSpeed * 2.4)
        f.x += Math.cos(f.heading) * v * dt * speedMul
        f.y += Math.sin(f.heading) * v * dt * speedMul
      }
      const mv = Math.hypot(f.x - px, f.y - py)
      if (mv > 1e-3) {
        const h = Math.atan2(f.y - py, f.x - px)
        f.angVel += ((wrapAngle(h - f.heading) / Math.max(dt, 1e-3)) / Math.max(speedMul, 0.05) - f.angVel) * Math.min(1, dt * 6)
        f.heading = h
      }
      f.v = mv / Math.max(dt * speedMul, 1e-4)
      bodyUpdate(f, dt, speedMul, 0.5, false, false)
    }

    // ------------------------------------------------ Enten easter egg: a green pheasant takes a koi
    const eggConfig = () => {
      const v = live.current.easterEgg
      if (!C.enten || v === false) return null
      const o = typeof v === 'object' ? v : {}
      return { idleMs: Math.max(0, o.idleMs ?? 45000), respawnMs: Math.max(0, o.respawnMs ?? 5000), persist: o.persist === undefined ? ('session' as const) : o.persist }
    }
    let bird: Bird | null = null
    let takenCount = 0
    let lastTakenVariety: KoiVariety | null = null
    // ---- the finale: once the original koi have all been taken, the next idle brings the kanji 復讐 · 剣 · 平和
    // into the middle of the ring instead of another pheasant, and the pheasant never comes again
    const FINALE_KEY = 'ascii-sharks:enten-finale'
    const store = (kind: 'session' | 'local' | false) => {
      try {
        return kind === 'local' ? window.localStorage : kind === 'session' ? window.sessionStorage : null
      } catch {
        return null
      }
    }
    const initCfg = eggConfig()
    let finaleDone = !!initCfg && store(initCfg.persist)?.getItem(FINALE_KEY) === '1'
    /** seconds since the finale's first reveal in this page load (−1 = not shown yet) */
    let finT = -1
    let finVis = 0
    let finShown = false
    const FIN_REVEAL = 5.6
    const notify = (e: EasterEggEvent) => {
      try {
        live.current.onEasterEgg?.(e)
      } catch {
        /* a throwing callback must not stop the animation */
      }
    }
    const startFinale = () => {
      finaleDone = true
      finT = 0
      const cfg = eggConfig()
      try {
        if (cfg) store(cfg.persist)?.setItem(FINALE_KEY, '1')
      } catch {
        /* storage may be unavailable */
      }
    }
    const finaleDue = () => originals.length > 0 && takenCount >= originals.length && !originals.some((f) => fish.includes(f))
    const stepFinale = (dt: number, speedMul: number, cfg: ReturnType<typeof eggConfig>) => {
      if (!finaleDone) return
      const idle = performance.now() - lastActive >= (cfg?.idleMs ?? 45000)
      // after a reload (persisted), the first idle brings the kanji back with the brush reveal
      if (finT < 0 && idle && cfg && !reduceMotion.matches) finT = 0
      if (finT >= 0) finT += dt * speedMul
      const want = finT >= 0 && (finT < FIN_REVEAL + 2 || idle)
      finVis += ((want ? 1 : 0) - finVis) * Math.min(1, dt * (want ? 3 : 0.9))
      if (want !== finShown) {
        finShown = want
        notify({ egg: 'enten-finale', active: want })
      }
    }
    // ---- the finale's pheasant: once Enten appears it flies in and sits on the handle until the user moves
    let perch: Bird | null = null
    /** it has perched (and left) during this showing of the finale; it comes back the next time the finale shows */
    let perchDone = false
    let perchStart = 0
    const PERCH_HEADING = Math.PI
    const spawnPerch = () => {
      if (!sword) return
      const ex = sword.perchX
      const ey = sword.perchY
      const cx = ex - Math.cos(PERCH_HEADING) * 340
      const cy = ey - Math.sin(PERCH_HEADING) * 340 - 60
      const sx = W + 320
      const sy = Math.min(-200, ey - H * 0.7)
      perch = { x: sx, y: sy, heading: Math.atan2(cy - sy, cx - sx), phase: 0, flap: 1, alt: 1, state: 'land', t: 0, fold: 0, bob: 0, look: 0, shadow: 1, sx, sy, cx, cy, ex, ey, vx: 0, vy: 0, prey: null }
    }
    const stepPerch = (dt: number, speedMul: number) => {
      const now = performance.now()
      if (!perch) {
        if (!finShown) perchDone = false
        else if (!perchDone && sword && finT > FIN_SWORD_AT + FIN_SWORD_REVEAL * 0.8 && !reduceMotion.matches && now - lastActive > 600) spawnPerch()
        return
      }
      const b = perch
      const sd = dt * speedMul
      b.t += sd
      const px = b.x
      const py = b.y
      if (b.state === 'land') {
        // a long glide in from the top right, then a flare and down onto the tsuka
        const T = 3.4
        const u = Math.min(1, b.t / T)
        const e = smoothstep(0, 1, u)
        const q = 1 - e
        b.x = q * q * b.sx + 2 * q * e * b.cx + e * e * b.ex
        b.y = q * q * b.sy + 2 * q * e * b.cy + e * e * b.ey
        b.alt = 1 - 0.88 * smoothstep(0.3, 1, u)
        b.flap = u < 0.3 ? 1 : u < 0.78 ? 0.3 : 1
        b.phase += sd * (u < 0.3 ? 9 : u < 0.78 ? 3 : 14)
        if (u >= 1) {
          b.state = 'perch'
          b.t = 0
          perchStart = now
        }
      } else if (b.state === 'perch') {
        // wings fold, then it idles: head bobs, the tail sways, now and then a wing ruffle or a preen
        b.x = b.ex
        b.y = b.ey
        b.alt = 0.12
        b.shadow = (b.shadow ?? 1) + (0.35 - (b.shadow ?? 1)) * Math.min(1, sd * 3)
        b.heading += wrapAngle(PERCH_HEADING - b.heading) * Math.min(1, sd * 3)
        const cyc = b.t % 6.5
        const ruffle = b.t > 3 && cyc > 5.6 ? Math.sin(((cyc - 5.6) / 0.9) * Math.PI) : 0
        b.fold = (b.fold ?? 0) + ((1 - 0.5 * ruffle) - (b.fold ?? 0)) * Math.min(1, sd * (ruffle ? 10 : 3))
        b.flap = Math.max(0.18 * ruffle, (b.flap ?? 0) * Math.exp(-sd * 6))
        b.phase += sd * (ruffle ? 16 : 2)
        const pc = b.t % 9.5
        b.look = pc > 6 && pc < 8 ? Math.sin(((pc - 6) / 2) * Math.PI * 2) * 0.9 : Math.sin(b.t * 0.37) * 0.2
        const bc = b.t % 1.7
        b.bob = bc < 0.35 ? Math.sin((bc / 0.35) * Math.PI) : 0
        if (lastActive > perchStart) {
          b.state = 'leave'
          b.t = 0
          const a = -Math.PI / 2 - 0.7 + rand() * 0.3
          b.ex = b.x + Math.cos(a) * (W + H)
          b.ey = b.y + Math.sin(a) * (W + H)
        }
        return
      } else {
        // off it goes: a burst of flapping, wings out, climbing away off-screen
        b.fold = (b.fold ?? 0) * Math.exp(-sd * 9)
        b.shadow = Math.min(1, (b.shadow ?? 1) + sd)
        b.bob = 0
        b.look = 0
        const want = Math.atan2(b.ey - b.y, b.ex - b.x)
        const turn = clamp(wrapAngle(want - b.heading), -2.2 * sd, 2.2 * sd)
        const v = 40 + 420 * smoothstep(0, 1.6, b.t)
        const hd = b.heading + turn
        b.x += Math.cos(hd) * v * sd
        b.y += Math.sin(hd) * v * sd
        b.alt = Math.min(1, 0.12 + b.t * 0.6)
        b.flap = 1
        b.phase += sd * 14
        const m = 420
        if (b.x < -m || b.y < -m || b.x > W + m || b.y > H + m) {
          perch = null
          perchDone = true
          return
        }
      }
      const mv = Math.hypot(b.x - px, b.y - py)
      if (mv > 0.05) b.heading += wrapAngle(Math.atan2(b.y - py, b.x - px) - b.heading) * Math.min(1, sd * 8)
    }
    let eggRest = performance.now()
    let eggRunning = false
    let eggForce = false
    let respawnIn = -1
    const startBird = () => {
      const pool = fish.filter((f) => f.orbit && !f.orbit.joining)
      if (!pool.length) return false
      // the original koi first, in order; after that never the same variety as last time
      const orig = originals.filter((f) => pool.includes(f)).sort((a, b) => a.orbit!.i - b.orbit!.i)
      const other = pool.filter((f) => f.variety !== lastTakenVariety)
      const prey = orig.length ? orig[0] : other.length ? other[Math.floor(rand() * other.length)] : pool[Math.floor(rand() * pool.length)]
      const fromLeft = rand() < 0.5
      const sx = fromLeft ? -280 : W + 280
      const sy = H * (0.05 + rand() * 0.3) - 140
      bird = {
        x: sx, y: sy, heading: Math.atan2(prey.y - sy, prey.x - sx), phase: 0, flap: 1, alt: 1, state: 'in', t: 0,
        sx, sy, cx: (sx + prey.x) / 2, cy: Math.min(sy, prey.y) - H * 0.12, ex: 0, ey: 0, vx: 0, vy: 0, prey,
      }
      return true
    }
    // ---- while Enten is out, small koi leap off its edge into the pond and swim away to a random border
    let leapIn = 0.6
    const LEAP_MAX = 6
    const stepLeaps = (dt: number, speedMul: number) => {
      const out = !!sword && finShown && finVis > 0.6 && finT > FIN_SWORD_AT + FIN_SWORD_REVEAL * 0.9 && !reduceMotion.matches
      if (!out) {
        leapIn = 0.6
        return
      }
      leapIn -= dt * speedMul
      if (leapIn > 0) return
      leapIn = 1 + rand()
      if (fish.filter((f) => f.leapKoi).length >= LEAP_MAX) return
      const sw = sword!
      // a point along the edge, clear of the habaki and the point
      const u = 0.08 + rand() * 0.8
      const [x0, y0] = sw.edgeAt(u)
      const dist = 70 + rand() * 60
      const side = (rand() - 0.5) * 0.7 // a little forwards or back along the blade
      const x1 = x0 + (sw.outX + sw.alongX * side) * dist
      const y1 = y0 + (sw.outY + sw.alongY * side) * dist
      const ring = fish.filter((f) => f.orbit).map((f) => f.variety)
      const kinds = ring.length ? ring : (C.entenKoi ?? DEFAULT_ENTEN_KOI)
      const len = 96 + rand() * 24
      const h = Math.atan2(y1 - y0, x1 - x0)
      const f = makeFish(rand, 'koi', len, x0, y0, h, false, kinds[Math.floor(rand() * kinds.length)])
      f.leapKoi = true
      f.speed = 42 + rand() * 12 // brisk for a koi (×1.4 once it heads off)
      f.depthBase = f.depth = 0
      const path: number[] = []
      for (let d = Math.ceil(len * 1.3); d >= 0; d -= 3) path.push(x0 - Math.cos(h) * d, y0 - Math.sin(h) * d)
      f.path = path
      f.leap = { t: 0, T: 0.55 + rand() * 0.2, x0, y0, x1, y1, len0: len }
      fish.push(f)
      addWave(x0, y0, 0.35, 30, 1.2)
    }
    const stepLeap = (f: Fish, dt: number, speedMul: number) => {
      const l = f.leap!
      l.t += dt * speedMul
      const u = Math.min(1, l.t / l.T)
      const e = 1 - (1 - u) * (1 - u) * 0.6 - 0.4 * (1 - u) // quick out, easing at the end
      const lift = Math.sin(Math.PI * u) // height of the jump: it looks bigger and brighter in the air
      const px = f.x
      const py = f.y
      f.x = l.x0 + (l.x1 - l.x0) * e
      f.y = l.y0 + (l.y1 - l.y0) * e - lift * 14
      f.length = l.len0 * (1 + 0.3 * lift)
      f.surface = lift
      const mv = Math.hypot(f.x - px, f.y - py)
      if (mv > 1e-3) f.heading = Math.atan2(f.y - py, f.x - px) * 0.3 + Math.atan2(l.y1 - l.y0, l.x1 - l.x0) * 0.7
      f.v = mv / Math.max(dt * speedMul, 1e-4)
      bodyUpdate(f, dt, speedMul, 0.9, false, false)
      if (u < 1) return
      // the splash where it lands, then it swims off to a random border
      f.leap = undefined
      f.length = l.len0
      f.surface = 0
      f.heading = Math.atan2(l.y1 - l.y0, l.x1 - l.x0)
      addWave(f.x, f.y, 0.75, 40, 1.8)
      if (hasDecor && D.ripples && ripples.length < 24) ripples.push({ x: f.x, y: f.y, r0: 4, age: 0 })
      for (let k = 0; k < 3; k++) bubbles.push({ x: f.x + (rand() - 0.5) * 24, y: f.y + (rand() - 0.5) * 16, vy: 14 + rand() * 12, phase: rand() * 10, age: 0, life: 0.8 + rand() * 0.6 })
      const edge = Math.floor(rand() * 4)
      const far = 240
      const tx = edge === 0 ? -far : edge === 1 ? W + far : rand() * W
      const ty = edge === 2 ? -far : edge === 3 ? H + far : rand() * H
      sendAway(f, fish, tx, ty)
      f.mode = 'burst'
      f.vTarget = f.speed * 1.5
      f.modeLeft = 0.6
    }
    const spawnJoiner = () => {
      const g = orbitGeom()
      const dir = live.current.entenDirection === 'ccw' ? -1 : 1
      const side = Math.floor(rand() * 4)
      const x = side === 1 ? W + 90 : side === 3 ? -90 : 60 + rand() * (W - 120)
      const y = side === 0 ? -90 : side === 2 ? H + 90 : 60 + rand() * (H - 120)
      // the slot: the biggest gap on the ring, preferring one near where it comes in
      const fr = fish.filter((f) => f.orbit).map((f) => ((f.orbit!.target % 1) + 1) % 1).sort((a, b) => a - b)
      let mid = rand()
      let best = -1e9
      for (let k = 0; k < fr.length; k++) {
        const next = k + 1 < fr.length ? fr[k + 1] : fr[0] + 1
        const m = fr[k] + (next - fr[k]) / 2
        const [qx, qy] = orbitPoint(g, ringAngle + dir * m * Math.PI * 2, 0, t)
        const sc = (next - fr[k]) * 2 - Math.hypot(qx - x, qy - y) / Math.max(W, H)
        if (sc > best) {
          best = sc
          mid = m
        }
      }
      const len = entenLength() * 0.97
      const h = Math.atan2(g.cy - y, g.cx - x)
      // a variety that isn't already on the ring and isn't the one just taken
      const present = new Set(fish.filter((q) => q.orbit).map((q) => q.variety))
      const choices = KOI_VARIETIES.filter((v) => !present.has(v) && v !== lastTakenVariety)
      const pickFrom = choices.length ? choices : KOI_VARIETIES
      const f = makeFish(rand, 'koi', len, x, y, h, false, pickFrom[Math.floor(rand() * pickFrom.length)])
      f.butterfly = true
      f.depthBase = f.depth = 0
      f.speed = f.v = f.prevV = live.current.entenSpeed
      const path: number[] = []
      for (let d = Math.ceil(len * 1.3); d >= 0; d -= 3) path.push(x - Math.cos(h) * d, y - Math.sin(h) * d)
      f.path = path
      f.heading = h
      f.orbit = { i: Math.max(0, ...fish.map((q) => q.orbit?.i ?? 0)) + 1, angle: 0, frac: mid, target: mid, joining: true, off: null }
      fish.push(f)
      respace()
    }
    const stepEgg = (dt: number, speedMul: number) => {
      const cfg = eggConfig()
      const now = performance.now()
      stepFinale(dt, speedMul, cfg)
      stepPerch(dt, speedMul)
      stepLeaps(dt, speedMul)
      if (!bird && respawnIn < 0 && !fish.some((f) => f.orbit?.joining)) {
        if (eggRunning) {
          // the new koi has joined: the idle clock starts over
          eggRunning = false
          eggRest = now
        }
        if (cfg && !reduceMotion.matches && !finaleDone && (eggForce || now - Math.max(lastActive, eggRest) >= cfg.idleMs)) {
          eggForce = false
          if (finaleDue()) startFinale()
          else if (startBird()) eggRunning = true
        }
      }
      if (respawnIn >= 0) {
        respawnIn -= dt * speedMul
        if (respawnIn < 0) spawnJoiner()
      }
      const b = bird
      if (!b) return
      const sd = dt * speedMul
      b.t += sd
      const px = b.x
      const py = b.y
      const prey = b.prey!
      if (b.state === 'in') {
        // a swoop: a curve from off-screen down onto the koi (which keeps moving), gliding in the middle, flaring at the end
        const T = 2.6
        const u = Math.min(1, b.t / T)
        const e = smoothstep(0, 1, u)
        const q = 1 - e
        b.x = q * q * b.sx + 2 * q * e * b.cx + e * e * prey.x
        b.y = q * q * b.sy + 2 * q * e * b.cy + e * e * prey.y
        b.alt = 1 - 0.95 * smoothstep(0.35, 1, u)
        b.flap = u < 0.3 ? 1 : u < 0.75 ? 0.3 : 1
        b.phase += sd * (u < 0.3 ? 9 : u < 0.75 ? 3 : 13)
        if (u >= 1) {
          b.state = 'grab'
          b.t = 0
          // the strike: a splash and the koi is lifted out of the ring
          addWave(prey.x, prey.y, 1, 50, 2.8)
          addWave(prey.x + 14, prey.y - 8, 0.7, 34, 2.2)
          if (hasDecor && D.ripples && ripples.length < 24) ripples.push({ x: prey.x, y: prey.y, r0: 6, age: 0 })
          for (let k = 0; k < 6; k++) bubbles.push({ x: prey.x + (rand() - 0.5) * 50, y: prey.y + (rand() - 0.5) * 30, vy: 20 + rand() * 20, phase: rand() * 10, age: 0, life: 1.2 + rand() })
          prey.orbit = null
          prey.carried = { len0: prey.length }
          takenCount++
          lastTakenVariety = prey.variety
          respace()
          respawnIn = (cfg?.respawnMs ?? 5000) / 1000
        }
      } else if (b.state === 'grab') {
        // a beat of hard flapping right at the water, then up and away
        b.flap = 1
        b.phase += sd * 15
        b.x += Math.cos(b.heading) * 30 * sd
        b.y += Math.sin(b.heading) * 30 * sd
        b.alt = 0.05
        if (b.t > 0.55) {
          b.state = 'out'
          b.t = 0
          const g = orbitGeom()
          // away from the middle, roughly the way it was already going
          const a0 = Math.atan2(b.y - g.cy, b.x - g.cx)
          const a = Math.atan2(Math.sin(a0) + Math.sin(b.heading) * 0.8, Math.cos(a0) + Math.cos(b.heading) * 0.8)
          b.ex = b.x + Math.cos(a) * (W + H)
          b.ey = b.y + Math.sin(a) * (W + H) - H * 0.3
        }
      } else {
        const want = Math.atan2(b.ey - b.y, b.ex - b.x)
        const turn = clamp(wrapAngle(want - b.heading), -1.4 * sd, 1.4 * sd)
        const v = 50 + 400 * smoothstep(0, 1.8, b.t)
        const hd = b.heading + turn
        b.x += Math.cos(hd) * v * sd
        b.y += Math.sin(hd) * v * sd
        b.alt = Math.min(1, 0.05 + b.t * 0.55)
        b.flap = 1 - 0.25 * smoothstep(1, 2.5, b.t)
        b.phase += sd * 12
        const m = 420
        if (b.x < -m || b.y < -m || b.x > W + m || b.y > H + m) {
          const k = fish.indexOf(prey)
          if (k >= 0) fish.splice(k, 1)
          bird = null
          return
        }
      }
      const mv = Math.hypot(b.x - px, b.y - py)
      if (mv > 0.05 && b.state !== 'grab') b.heading += wrapAngle(Math.atan2(b.y - py, b.x - px) - b.heading) * Math.min(1, sd * 8)
      if (prey.carried) {
        // the koi hangs in its talons, wriggling, folding its fins as it leaves the water
        prey.length = lerp(prey.carried.len0, prey.carried.len0 * 0.68, smoothstep(0, 0.9, b.state === 'grab' ? b.t : 0.55 + b.t))
        // gripped by the head under the body, so most of the koi trails out behind and wriggles
        const back = prey.length * 0.42
        prey.x = b.x - Math.cos(b.heading) * back
        prey.y = b.y - Math.sin(b.heading) * back
        prey.v = Math.max(40, mv / Math.max(sd, 1e-4))
        prey.angVel = 0
        prey.heading = b.heading
        prey.phase += sd * 9
        bodyUpdate(prey, dt, speedMul, 1.5, false, false)
      }
    }

    // ------------------------------------------------ Kagurabachi kanji easter egg: the minnows write the blades' names
    const kanjiConfig = () => {
      const L = live.current
      const v = L.kanjiEgg
      if (v === false || C.enten) return null
      const o: KanjiEggOptions = typeof v === 'object' ? v : {}
      const trigger = o.trigger ?? 'variant-full'
      const explicit = v !== undefined
      const ok =
        trigger === 'always' ||
        (trigger === 'water-high' && L.waterIntensity === 'high') ||
        (trigger === 'variant-full' && (L.variant === 'full' || (explicit && C.schools > 0)))
      if (!ok) return null
      return {
        idleMs: Math.max(0, o.idleMs ?? 15000),
        holdMs: Math.max(800, o.holdMs ?? 4500),
        blades: resolveBlades(o.blades),
        fish: o.fish,
        finaleMs: o.finaleMs === false || o.finaleMs === 0 ? 0 : Math.max(1, o.finaleMs ?? 60000),
        turtles: clamp(Math.round(o.turtles ?? 10), 0, 24),
        captions: o.captions === undefined ? ('kanji' as const) : o.captions,
      }
    }
    type KPhase = 'off' | 'gather' | 'hold' | 'scatter'
    /** the blade the next formation starts with: an interrupted run picks up after the last kanji shown */
    let kNext = 0
    const kegg = {
      phase: 'off' as KPhase,
      t: 0,
      idx: 0,
      blades: BLADES as Blade[],
      blade: BLADES[0] as Blade,
      members: [] as Fish[],
      /** 0..1: how visible the kanji's ink, caption and border effect are */
      vis: 0,
      start: 0,
      /** bumps when the layout / blade changes (the ink cells are rebuilt) */
      ver: 0,
      x0: 0,
      y0: 0,
      size: 0,
      flen: 30,
      holdMs: 4500,
      /** the ending: 六平, held until activity, with turtles */
      roku: false,
    }
    let kForce = false
    let kRokuForce = false
    // ---- the 六平 ending's sea turtles
    const turtles: Turtle[] = []
    let turtleClock = 0
    const turtleSpawn = () => {
      const len = 190 + rand() * 50
      const kx = kegg.x0 + kegg.size / 2
      const nearKanji = (x: number, y: number) => Math.abs(x - kx) < kegg.size * 0.5 + len * 0.6 && y > kegg.y0 - len * 0.5 && y < kegg.y0 + kegg.size * 2 + len * 0.5
      const tu: Turtle = { x: 0, y: 0, heading: 0, len, phase: rand() * 6, vis: 1, v: 20 + rand() * 12, state: 'swim', t: 0, turn: 0, exitA: 0 }
      if (rand() < 0.5) {
        // pops up from below with rings and a few bubbles
        for (let k = 0; k < 24; k++) {
          const mg = len * 0.6 + Math.min(W, H) * 0.1
          tu.x = mg + rand() * Math.max(1, W - 2 * mg)
          tu.y = mg + rand() * Math.max(1, H - 2 * mg)
          if (!nearKanji(tu.x, tu.y) && !(Math.abs(tu.x - W / 2) < W * 0.2 && Math.abs(tu.y - H / 2) < H * 0.16)) break
        }
        tu.heading = rand() * Math.PI * 2
        tu.vis = 0
        tu.t = 5
        addWave(tu.x, tu.y, 0.9, 40, 2.6)
        addWave(tu.x + 12, tu.y - 8, 0.6, 30, 2.0)
        for (let k = 0; k < 5; k++) bubbles.push({ x: tu.x + (rand() - 0.5) * 60, y: tu.y + (rand() - 0.5) * 40, vy: 16 + rand() * 16, phase: rand() * 10, age: 0, life: 1.2 + rand() })
      } else {
        // swims in from an edge
        const side = Math.floor(rand() * 4)
        tu.x = side === 1 ? W + len : side === 3 ? -len : len + rand() * (W - 2 * len)
        tu.y = side === 0 ? -len : side === 2 ? H + len : len + rand() * (H - 2 * len)
        tu.heading = Math.atan2(H * (0.2 + rand() * 0.6) - tu.y, W * (0.15 + rand() * 0.7) - tu.x)
      }
      turtles.push(tu)
    }
    const turtlesLeave = () => {
      for (const tu of turtles) {
        if (tu.state !== 'swim') continue
        if (rand() < 0.5) {
          tu.state = 'dive'
          addWave(tu.x, tu.y, 0.7, 34, 2.2)
        } else {
          tu.state = 'off'
          const d = [tu.x, W - tu.x, tu.y, H - tu.y]
          const m = d.indexOf(Math.min(...d))
          tu.exitA = [Math.PI, 0, -Math.PI / 2, Math.PI / 2][m]
        }
      }
    }
    const stepTurtles = (dt: number, speedMul: number) => {
      const sd = dt * speedMul
      for (let k = turtles.length - 1; k >= 0; k--) {
        const tu = turtles[k]
        tu.t += sd
        tu.phase += sd * (tu.state === 'swim' ? 1.9 : 3.4)
        const stroke = Math.max(0, Math.sin(tu.phase))
        const v = tu.v * (0.6 + 0.65 * stroke) * (tu.state === 'off' ? 2.4 : tu.state === 'dive' ? 1.3 : 1)
        let steer = 0
        if (tu.state === 'swim') {
          tu.vis = Math.min(1, tu.vis + sd / 1.8)
          tu.turn = (tu.turn + (rand() - 0.5) * sd * 0.8) * Math.exp(-sd * 0.4)
          steer = tu.turn
          // stay clear of the edges (and the border effect's band)
          const m = tu.len * 0.6 + Math.min(W, H) * 0.1
          if (tu.t > 3 && (tu.x < m || tu.x > W - m || tu.y < m || tu.y > H - m)) steer += clamp(wrapAngle(Math.atan2(H / 2 - tu.y, W / 2 - tu.x) - tu.heading), -1, 1) * 1.2
          if (kegg.phase !== 'off') {
            // keep off the kanji
            const kx = kegg.x0 + kegg.size / 2
            if (Math.abs(tu.x - kx) < kegg.size * 0.5 + tu.len * 0.6 && tu.y > kegg.y0 - tu.len * 0.5 && tu.y < kegg.y0 + kegg.size * 2 + tu.len * 0.5)
              steer += clamp(wrapAngle((tu.x < kx ? Math.PI : 0) - tu.heading), -1, 1) * 0.8
          }
        } else if (tu.state === 'dive') {
          tu.vis -= sd / 1.6
        } else steer = clamp(wrapAngle(tu.exitA - tu.heading), -1, 1) * 1.2
        tu.heading += clamp(steer, -0.7, 0.7) * sd
        tu.x += Math.cos(tu.heading) * v * sd
        tu.y += Math.sin(tu.heading) * v * sd
        const off = tu.x < -tu.len * 1.2 || tu.x > W + tu.len * 1.2 || tu.y < -tu.len * 1.2 || tu.y > H + tu.len * 1.2
        if (tu.vis <= 0 || (off && tu.state !== 'swim') || (off && tu.t > 40)) turtles.splice(k, 1)
      }
    }
    const kLayout = () => {
      // two kanji stacked in one tall column, beside the page's centre UI (left and right in turn)
      const size = Math.min(H * 0.41, W * 0.3)
      kegg.size = size
      const side = kegg.idx % 2 === 0 ? -1 : 1
      const cx = W / 2 + side * Math.max(W * 0.3, Math.min(W * 0.34, W / 2 - size * 0.7))
      kegg.x0 = cx - size / 2
      kegg.y0 = H / 2 - size
    }
    const kAssign = () => {
      const bl = kegg.roku ? ROKUHIRA : kegg.blades[kegg.idx % kegg.blades.length]
      kegg.blade = bl
      kLayout()
      const ms = kegg.members
      const { pts, spacing } = kanjiTargets(bl.kanji, ms.length, kegg.x0, kegg.y0, kegg.size, 7 + kegg.idx)
      kegg.flen = clamp(spacing * 1.75, 22, 48)
      // outer targets choose first, each takes the nearest free fish
      const cx = kegg.x0 + kegg.size / 2
      const cy = H / 2
      const order = pts.map((_, i) => i).sort((a, b) => Math.hypot(pts[b].x - cx, pts[b].y - cy) - Math.hypot(pts[a].x - cx, pts[a].y - cy))
      const used = new Uint8Array(ms.length)
      for (const ti of order) {
        const p = pts[ti]
        let bi = -1
        let bd = Infinity
        for (let j = 0; j < ms.length; j++) {
          if (used[j]) continue
          const d = (ms[j].x - p.x) ** 2 + (ms[j].y - p.y) ** 2
          if (d < bd) {
            bd = d
            bi = j
          }
        }
        if (bi < 0) break
        used[bi] = 1
        const k = ms[bi].kj!
        // all fish on a stroke face the same way: rightwards, or down for vertical strokes
        let th = wrapAngle(p.th)
        if (th <= -Math.PI / 2 || th > Math.PI / 2) th = wrapAngle(th + Math.PI)
        k.tx = p.x
        k.ty = p.y
        k.th = th
        k.settled = false
      }
      kegg.ver++
      notify({ egg: 'kanji', active: true, blade: bl.id })
    }
    const kStart = (cfg: NonNullable<ReturnType<typeof kanjiConfig>>) => {
      const want = Math.round(clamp(cfg.fish ?? (W * H) / 14000, 40, 170))
      const pool = fish.filter((f) => f.species === 'minnow' && !f.ghost && !f.kjExit)
      const ms = pool.slice(0, want)
      while (ms.length < want) {
        // extra minnows swim in from the edges
        const pl = placement(rand, W, H, 60, false)
        const f = makeFish(rand, 'minnow', 80 + rand() * 35, pl.x, pl.y, pl.heading, false)
        f.depthBase = f.depth = 0.15 + rand() * 0.2
        fish.push(f)
        ms.push(f)
      }
      for (const f of ms) {
        const len0 = f.lenTo ?? f.length
        f.lenTo = undefined
        f.kj = { tx: f.x, ty: f.y, th: f.heading, sx: f.x, sy: f.y, len0, extra: !pool.includes(f), settled: false, ph: rand() * Math.PI * 2 }
      }
      kegg.members = ms
      kegg.blades = cfg.blades
      kegg.holdMs = cfg.holdMs
      kegg.idx = kNext % Math.max(1, cfg.blades.length)
      kegg.roku = kRokuForce
      kRokuForce = false
      kegg.phase = 'gather'
      kegg.t = 0
      kegg.start = performance.now()
      kAssign()
    }
    const kRelease = () => {
      kNext = kegg.idx + (kegg.phase === 'gather' ? 0 : 1)
      for (const f of kegg.members) {
        const k = f.kj
        if (!k) continue
        f.kj = undefined
        f.lenTo = k.len0
        f.mode = 'burst'
        f.vTarget = f.speed * 1.6
        f.v = Math.max(f.v, f.speed)
        f.modeLeft = 0.8
        if (k.extra) {
          // the extra minnows swim back out and are gone
          f.kjExit = true
          f.exiting = true
          const a = Math.atan2(f.y - H / 2, f.x - W / 2) + (rand() - 0.5) * 0.6
          f.tx = f.x + Math.cos(a) * (W + H)
          f.ty = f.y + Math.sin(a) * (W + H)
          f.retargetIn = 1e9
        } else startle(f, W / 2, H / 2, rand, 0.6)
      }
      kegg.members = []
      kegg.phase = 'off'
      kegg.roku = false
      turtlesLeave()
      notify({ egg: 'kanji', active: false })
    }
    const stepKanji = (dt: number, speedMul: number) => {
      const cfg = kanjiConfig()
      const now = performance.now()
      const sd = dt * speedMul
      if (kegg.phase === 'off') {
        kegg.vis = Math.max(0, kegg.vis - dt * 1.2)
        if (cfg && !reduceMotion.matches && (kForce || now - lastActive >= cfg.idleMs)) {
          kForce = false
          kStart(cfg)
        }
        return
      }
      // any activity (or the egg being switched off) scatters the formation and restarts the idle clock
      if (!cfg || lastActive > kegg.start) {
        kRelease()
        return
      }
      kegg.t += sd
      const n = kegg.members.length
      let settled = 0
      for (const f of kegg.members) if (f.kj?.settled) settled++
      const frac = settled / Math.max(1, n)
      let want = 0
      if (kegg.phase === 'gather') {
        want = smoothstep(0.35, 0.95, frac)
        if (frac > 0.94 || kegg.t > 8) {
          kegg.phase = 'hold'
          kegg.t = 0
          turtleClock = 1.6
        }
      } else if (kegg.phase === 'hold') {
        want = 1
        if (kegg.roku) {
          // 六平 stays until there is activity; sea turtles turn up now and then
          turtleClock -= sd
          if (turtleClock <= 0) {
            if (turtles.filter((q) => q.state === 'swim').length < cfg.turtles) turtleSpawn()
            turtleClock = 2.5 + rand() * 3.5
          }
        } else if (kegg.t > kegg.holdMs / 1000) {
          kegg.phase = 'scatter'
          kegg.t = 0
          // a burst outward from the column, then on to the next blade
          const cx = kegg.x0 + kegg.size / 2
          const cy = H / 2
          for (const f of kegg.members) {
            const k = f.kj!
            const a = Math.atan2(f.y - cy, f.x - cx) + (rand() - 0.5) * 1.2
            const d = 110 + rand() * 170
            k.sx = clamp(f.x + Math.cos(a) * d, 30, W - 30)
            k.sy = clamp(f.y + Math.sin(a) * d, 30, H - 30)
            k.settled = false
          }
        }
      } else if (kegg.phase === 'scatter') {
        want = 0
        if (kegg.t > 1.5) {
          // after a minute of idle the cycle ends with 六平
          if (cfg.finaleMs && now - lastActive >= cfg.finaleMs) kegg.roku = true
          else kegg.idx++
          kegg.phase = 'gather'
          kegg.t = 0
          kAssign()
        }
      }
      kegg.vis += (want - kegg.vis) * Math.min(1, dt * 2.2)
    }
    /** one formation fish: swim to its spot on the stroke, then hold there, gently wobbling, lying along the stroke */
    const stepKanjiFish = (f: Fish, dt: number, speedMul: number) => {
      const k = f.kj!
      const sd = dt * speedMul
      const scatter = kegg.phase === 'scatter'
      f.length += ((scatter ? Math.max(kegg.flen, k.len0 * 0.55) : kegg.flen) - f.length) * Math.min(1, sd * 1.6)
      const L = f.length
      const tx = scatter ? k.sx : k.tx + Math.cos(k.th) * L * 0.42
      const ty = scatter ? k.sy : k.ty + Math.sin(k.th) * L * 0.42
      const dist = Math.hypot(tx - f.x, ty - f.y)
      if (!k.settled && !scatter && dist < 6) k.settled = true
      if (k.settled) {
        f.heading += wrapAngle(k.th - f.heading) * Math.min(1, sd * 4)
        const wob = Math.sin(t * 1.9 + k.ph) * 1.6
        const surge = Math.sin(t * 1.3 + k.ph * 1.7) * 1.2
        const nx = -Math.sin(k.th)
        const ny = Math.cos(k.th)
        f.x += (tx + nx * wob + Math.cos(k.th) * surge - f.x) * Math.min(1, sd * 8)
        f.y += (ty + ny * wob + Math.sin(k.th) * surge - f.y) * Math.min(1, sd * 8)
        f.v = 26
        f.angVel = 0
      } else {
        const want = Math.atan2(ty - f.y, tx - f.x)
        if (dist < 22) {
          // the last stretch: glide straight in
          f.x += (tx - f.x) * Math.min(1, sd * 5)
          f.y += (ty - f.y) * Math.min(1, sd * 5)
          f.heading += wrapAngle(want - f.heading) * Math.min(1, sd * 6)
          f.v = dist * 5
        } else {
          const turnMax = (dist < 80 ? 8 : 4.5) * sd
          f.heading += clamp(wrapAngle(want - f.heading), -turnMax, turnMax)
          const v = clamp(dist * 2.2, 60, scatter ? 230 : 300)
          f.x += Math.cos(f.heading) * v * sd
          f.y += Math.sin(f.heading) * v * sd
          f.v = v
        }
        f.angVel = 0
      }
      bodyUpdate(f, dt, speedMul, k.settled ? 0.55 : 1.0, false, false)
      if (k.settled) {
        // hold the body straight along the stroke (the tail beat still waves it)
        const pth: number[] = []
        const cx = Math.cos(f.heading)
        const cy = Math.sin(f.heading)
        for (let d = Math.ceil(L * 1.3); d >= 0; d -= 2) pth.push(f.x - cx * d, f.y - cy * d)
        f.path = pth
      }
    }

    const stepEnten = (f: Fish, dt: number, speedMul: number) => {
      const o = f.orbit!
      const g = orbitGeom()
      // the shared ring angle moves (in step); each koi just holds its slot on it (and eases to a new one after a re-spacing)
      // never faster than +70% / slower than −40% of the ring's own speed, so nobody swims backwards
      const turnRate = (live.current.entenSpeed * dt * speedMul) / (Math.PI * (g.rx + g.ry))
      o.frac += clamp((o.target - o.frac) * Math.min(1, dt * speedMul * 0.75), -0.4 * turnRate, 0.7 * turnRate)
      o.angle = entenSlot(o, t)
      const [tx, ty] = orbitPoint(g, o.angle, o.i, t)
      if (o.joining) {
        stepJoin(f, tx, ty, dt, speedMul)
        return
      }
      const dx = tx - f.x
      const dy = ty - f.y
      const dist = Math.hypot(dx, dy)
      if (dist > 1e-3) {
        const h = Math.atan2(dy, dx)
        const dh = wrapAngle(h - f.heading)
        f.angVel += ((dh / Math.max(dt, 1e-3)) / Math.max(speedMul, 0.05) - f.angVel) * Math.min(1, dt * 6)
        f.heading = h
      }
      f.x = tx
      f.y = ty
      f.v = dist / Math.max(dt * speedMul, 1e-4)
      // gentle beats: a little stronger while a koi surges ahead in its slot, near-glide as it eases back
      const surging = Math.cos(t * 0.43 + o.i * 2.4)
      bodyUpdate(f, dt, speedMul, 0.36 + 0.16 * Math.max(0, surging), surging < -0.6, false)
    }

    const step = (dt: number, speedMul: number) => {
      t += dt
      const decay = Math.exp(-dt / 0.3)
      for (let i = 0; i < trail.length; i++) trail[i] *= decay
      // the current slowly turns and changes strength
      current.x = 5 * Math.cos(t * 0.021) + 2 * Math.sin(t * 0.057)
      current.y = 3.5 * Math.sin(t * 0.017 + 1)
      events.length = 0
      // while the minnows hold a kanji, the other fish swim around the column instead of through it
      const kObs: Obstacle[] =
        kegg.phase === 'off'
          ? []
          : [0.5, 1.5].map((q) => ({ x: kegg.x0 + kegg.size / 2, y: kegg.y0 + kegg.size * q, r: kegg.size * 0.62, firm: 1 }))
      const world: World = { w: W, h: H, rand, schools, obstacles: kObs.length ? [...obstacles, ...kObs] : obstacles, pointer: live.current.interactive ? pointer : null, pads: pond.lilies, current, events }
      for (const f of fish) {
        // a point ~45% down the body, from the head's path
        const pth = f.path
        let acc = 0
        let mx = f.x
        let my = f.y
        for (let i = pth.length - 2; i >= 2; i -= 2) {
          acc += Math.hypot(pth[i] - pth[i - 2], pth[i + 1] - pth[i - 1])
          mx = pth[i - 2]
          my = pth[i - 1]
          if (acc > f.length * 0.45) break
        }
        f.midX = mx
        f.midY = my
      }
      // school aggregates (centroid, mean heading), goals, and the occasional startle
      for (const sc of schools.values()) {
        sc.cx = sc.cy = sc.hx = sc.hy = 0
        sc.n = 0
      }
      for (const f of fish) {
        const sc = f.group >= 0 ? schools.get(f.group) : undefined
        if (!sc) continue
        sc.cx += f.x
        sc.cy += f.y
        sc.hx += Math.cos(f.heading)
        sc.hy += Math.sin(f.heading)
        sc.n++
      }
      for (const sc of schools.values()) {
        if (!sc.n) continue
        sc.cx /= sc.n
        sc.cy /= sc.n
        sc.retargetIn -= dt
        sc.calm -= dt
        if (sc.retargetIn <= 0 || (!sc.exiting && Math.hypot(sc.tx - sc.cx, sc.ty - sc.cy) < 90)) {
          const wp = pickWaypoint({ x: sc.cx, y: sc.cy, heading: Math.atan2(sc.hy, sc.hx) }, rand, W, H, fish)
          sc.tx = wp.x
          sc.ty = wp.y
          sc.exiting = wp.exiting
          sc.retargetIn = 5 + rand() * 5
        }
        // startle: a shark close by, or now and then for no visible reason
        const shark = fish.find((o) => isShark(o.species) && Math.hypot(o.x - sc.cx, o.y - sc.cy) < o.length * 0.9)
        if (sc.calm <= 0 && (shark || rand() < dt / 14)) {
          sc.calm = 6 + rand() * 8
          for (const f of fish) if (f.group === sc.id) startle(f, shark ? shark.x : sc.cx, shark ? shark.y : sc.cy, rand)
        }
      }
      if (C.enten) {
        const g = orbitGeom()
        const v = live.current.entenSpeed * (1 + 0.06 * Math.sin(t * 0.17))
        ringAngle += ((live.current.entenDirection === 'ccw' ? -1 : 1) * v * dt * speedMul) / ((g.rx + g.ry) / 2)
      }
      if (C.enten) stepEgg(dt, speedMul)
      else stepKanji(dt, speedMul)
      if (turtles.length) stepTurtles(dt, speedMul)
      for (const list of [fish, ghosts]) {
        for (const s of list) {
          if (s.carried) continue
          if (s.leap) stepLeap(s, dt, speedMul)
          else if (s.kj) stepKanjiFish(s, dt, speedMul)
          else if (s.orbit) stepEnten(s, dt, speedMul)
          else stepFish(s, dt, speedMul, world, list)
          if (s.lenTo !== undefined) {
            // back to full size after the kanji egg
            s.length += (s.lenTo - s.length) * Math.min(1, dt * 1.2)
            if (Math.abs(s.lenTo - s.length) < 0.5) {
              s.length = s.lenTo
              s.lenTo = undefined
            }
          }
          // slow drift up and down in the water column
          s.depth = clamp(s.depthBase + 0.12 * Math.sin(t * 0.06 + s.length), 0, 1) * (1 - s.surface)
        }
        // respawn solo fish that left; schools respawn together once all members are out
        const out = (s: Fish) => {
          const m = s.length * 1.2
          return s.x < -m || s.y < -m || s.x > W + m || s.y > H + m
        }
        for (let k = 0; k < list.length; k++) {
          const s = list[k]
          if (s.orbit || s.carried || s.kj) continue
          if (s.kjExit) {
            if (out(s)) list.splice(k--, 1)
            continue
          }
          if (s.group < 0) {
            if (out(s)) {
              const sp = s.ghost || isShark(s.species) ? sharkSpecies[Math.floor(rand() * sharkSpecies.length)] : s.species
              const fresh = spawn(sp, s.ghost, false)[0]
              list[k] = fresh
              for (const o of list) if (o.leader === s) o.leader = null
              if (sp === 'koi' && rand() < 0.5) {
                // a newcomer often swims over to join a lone koi
                const lone = list.filter((o) => o.species === 'koi' && !o.orbit && !o.leader && o !== fresh && !list.some((q) => q.leader === o))
                if (lone.length) {
                  fresh.leader = lone[Math.floor(rand() * lone.length)]
                  fresh.followSide = rand() < 0.5 ? -1 : 1
                }
              }
            }
          } else {
            const members = list.filter((m) => m.group === s.group)
            if (members[0] === s && members.every(out)) {
              schools.delete(s.group)
              const fresh = spawn(s.species, s.ghost, false, members.length)
              let j = 0
              for (let q = 0; q < list.length; q++) if (list[q].group === s.group) list[q] = fresh[j++]
            }
          }
        }
      }
      if (pointer.active) {
        pointer.vx *= Math.exp(-dt * 8)
        pointer.vy *= Math.exp(-dt * 8)
      }
      if (simRef.current) {
        simRef.current.fish = fish
        simRef.current.ghosts = ghosts
        simRef.current.schools = schools
        simRef.current.t = t
        simRef.current.ring = ringAngle
      }
      // pond life
      if (D.bubbles && pond.sources.length) {
        bubbleClock -= dt
        if (bubbleClock <= 0) {
          bubbleClock = 0.25 + rand() * 0.6
          const [sx, sy] = pond.sources[Math.floor(rand() * pond.sources.length)]
          const n = 1 + Math.floor(rand() * 3)
          for (let k = 0; k < n; k++)
            bubbles.push({ x: clamp(sx + (rand() - 0.5) * 60, 4, W - 4), y: clamp(sy + (rand() - 0.5) * 30, 4, H - 4) + k * 14, vy: 16 + rand() * 18, phase: rand() * 10, age: 0, life: 2.5 + rand() * 3 })
        }
      }
      for (let k = bubbles.length - 1; k >= 0; k--) {
        const b = bubbles[k]
        b.age += dt
        b.y -= b.vy * dt
        b.x += Math.sin(t * 2.2 + b.phase) * 9 * dt
        if (b.age > b.life) bubbles.splice(k, 1)
      }
      if (D.ripples && pond.lilies.length) {
        rippleClock -= dt
        if (rippleClock <= 0) {
          rippleClock = (1.6 + rand() * 2.2) / (pond.level >= 3 ? 1.8 : pond.level === 2 ? 1.3 : 1)
          const l = pond.lilies[Math.floor(rand() * pond.lilies.length)]
          if (pond.level >= 3 && rand() < 0.35) {
            // a drop or an insect touching open water
            const x = rand() * W
            const y = rand() * H
            ripples.push({ x, y, r0: 4, age: 0 })
          } else ripples.push({ x: l.x, y: l.y, r0: l.r + 6, age: 0 })
        }
      }
      // koi touching the surface: a small ring and a bubble or two
      for (const e of events) {
        if (hasDecor && D.ripples && ripples.length < 24) ripples.push({ x: e.x, y: e.y, r0: 5, age: 0.9 })
        addWave(e.x, e.y, 0.8, 32, 2.2) // a koi touching the surface
        const n = 1 + Math.floor(rand() * 2)
        for (let k = 0; k < n; k++) bubbles.push({ x: e.x + (rand() - 0.5) * 14, y: e.y + (rand() - 0.5) * 10, vy: 6 + rand() * 8, phase: rand() * 10, age: 0, life: 0.8 + rand() * 0.8 })
      }
      // petals drift on the current and slowly sink
      if (D.petals && pond.level >= 2) {
        petalClock -= dt
        const max = pond.level >= 3 ? 10 : 4
        if (petalClock <= 0) {
          petalClock = pond.level >= 3 ? 1.2 + rand() * 1.5 : 3 + rand() * 3
          const fl = pond.lilies.filter((l) => l.flower)
          if (petals.length < max && fl.length) {
            const l = fl[Math.floor(rand() * fl.length)]
            const pt = { x: l.x + (rand() - 0.5) * l.r, y: l.y + (rand() - 0.5) * l.r, rot: rand() * Math.PI, vr: (rand() - 0.5) * 0.6, color: l.flower!.color, age: 0, life: 14 + rand() * 12, phase: rand() * 10 }
            petals.push(pt)
            addWave(pt.x, pt.y, 0.32, 22, 1.5) // a petal lands
          }
        }
      }
      for (let k = petals.length - 1; k >= 0; k--) {
        const pt = petals[k]
        pt.age += dt
        pt.x += (current.x * 2.2 + Math.sin(t * 0.4 + pt.phase) * 5) * dt
        pt.y += (current.y * 2.2 + Math.cos(t * 0.33 + pt.phase) * 4) * dt
        pt.rot += pt.vr * dt
        if (pt.age > pt.life || pt.x < -20 || pt.y < -20 || pt.x > W + 20 || pt.y > H + 20) petals.splice(k, 1)
      }
      // dragonflies: dart, hover, dart again; they avoid the overlay
      for (const d of dragonflies) {
        d.phase += dt
        if (d.rest > 0) {
          d.rest -= dt
          d.x += Math.sin(d.phase * 3.1) * 6 * dt
          d.y += Math.cos(d.phase * 2.3) * 4 * dt
          if (d.rest <= 0) {
            for (let k = 0; k < 8; k++) {
              d.tx = W * (0.03 + rand() * 0.94)
              d.ty = H * (0.05 + rand() * 0.9)
              const inSafe = d.tx > safe.x * W - 40 && d.tx < (safe.x + safe.w) * W + 40 && d.ty > safe.y * H - 40 && d.ty < (safe.y + safe.h) * H + 40
              if (!inSafe && Math.hypot(d.tx - d.x, d.ty - d.y) > 150) break
            }
          }
        } else {
          const dx = d.tx - d.x
          const dy = d.ty - d.y
          const dist = Math.hypot(dx, dy)
          const want = Math.atan2(dy, dx)
          d.heading += wrapAngle(want - d.heading) * Math.min(1, dt * 6)
          const v = Math.min(260, 40 + dist * 2.2)
          d.x += Math.cos(d.heading) * v * dt
          d.y += Math.sin(d.heading) * v * dt
          if (dist < 12) d.rest = 0.8 + rand() * 2.5
        }
      }
      stepFrogs(dt)
      // water: age the rings; fish near the surface ring the water when they turn hard or burst,
      // the Enten koi trail rings off their tails, fast fish leave a ringed wake when lively
      for (let k = waves.length - 1; k >= 0; k--) {
        waves[k].age += dt
        if (waves[k].age > waves[k].life) waves.splice(k, 1)
      }
      const wc = waterConfig()
      const cdK = wc && waterLevelN() ? 1.8 : 1 // medium / high: fish ring the water less often
      if (wc && wc.ripples) {
        for (const f of fish) {
          f.rippleCd -= dt
          if (f.rippleCd > 0 || f.ghost || f.carried) continue
          if (f.orbit) {
            const [tx, ty] = pathPoint(f, f.length * 0.92)
            addWave(tx, ty, wc.lively ? 0.6 : 0.42, 24, 2)
            f.rippleCd = (wc.lively ? 0.9 : 1.6) * (0.85 + rand() * 0.3) * cdK
            continue
          }
          if (f.depth > 0.35) continue
          const turning = Math.abs(f.angVel) > 1.1 && f.v > 22
          const fast = f.v > f.speed * 1.5 && f.v > 40
          if (turning || (fast && wc.lively)) {
            const [px, py] = fast && !turning ? pathPoint(f, f.length * 0.7) : [f.x, f.y]
            addWave(px, py, turning ? 0.65 : 0.35, turning ? 34 : 22, turning ? 2 : 1.2)
            f.rippleCd = (turning ? (wc.lively ? 0.7 : 1.5) : 0.35) * cdK
          }
        }
      }
      const lvW = wc && !reduceMotion.matches ? waterLevelN() : 0
      if (lvW && wc) {
        // wakes: fish near the surface drag a trail of small dips behind them (Enten koi always)
        if (wc.ripples)
          for (const f of fish) {
            if (f.ghost || f.carried) continue
            const near = f.orbit ? 1 : 1 - f.depth / 0.6
            if (near <= 0 || f.v < 8) continue
            const [px, py] = pathPoint(f, f.length * 0.75)
            splash(px, py, near * Math.min(1.2, f.v / 70) * dt * (lvW === 2 ? 0.7 : 0.4), 8)
          }
        simStep(dt, lvW, wc.lively)
        // splash droplets arc out and drip back in
        for (let k = drops.length - 1; k >= 0; k--) {
          const d = drops[k]
          d.x += d.vx * dt
          d.y += d.vy * dt
          d.vz -= 520 * dt
          d.z += d.vz * dt
          if (d.z <= 0) {
            drops.splice(k, 1)
            addWave(d.x, d.y, 0.22, 24, 1.1) // a tiny ring where it drips back in
          }
        }
      } else drops.length = 0
      for (let k = ripples.length - 1; k >= 0; k--) {
        ripples[k].age += dt
        if (ripples[k].age > 3.2) ripples.splice(k, 1)
      }
    }
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const L = live.current
      if (!L.paused && !reduceMotion.matches) {
        // fixed-size substeps keep the steering stable at any frame rate
        const n = Math.ceil(dt / (1 / 60) - 1e-6) || 1
        for (let k = 0; k < n; k++) step(dt / n, L.speed)
        render(t)
      }
      raf = requestAnimationFrame(frame)
    }

    resize()
    // test hook for headless recordings: read-only access to the live simulation
    const dbg = (window as unknown as { __ASCII_SHARKS_DEBUG__?: Record<string, unknown> }).__ASCII_SHARKS_DEBUG__
    if (dbg) Object.assign(dbg, { fish: () => fish, pond: () => pond, size: () => [W, H], frogs: () => frogs, flies: () => flies, waves: () => waves, height: () => [hCur, simCols, simRows], drops: () => drops, petals: () => petals, dragonflies: () => dragonflies, bird: () => bird, egg: () => (eggForce = true), nearDecor: () => nearDecor, finale: () => { if (C.enten && !finaleDone) startFinale() }, kanji: () => (kForce = true), rokuhira: () => { kForce = true; kRokuForce = true }, turtles: () => turtles, kanjiState: () => ({ phase: kegg.phase, blade: kegg.blade.id, roku: kegg.roku, vis: kegg.vis, members: kegg.members.length, settled: kegg.members.filter((f) => f.kj?.settled).length, turtles: turtles.length }), taken: () => takenCount, sword: () => { if (!C.enten) return; if (!finaleDone) startFinale(); finT = Math.max(finT, FIN_SWORD_AT - 0.3) }, perch: () => perch, leaps: () => fish.filter((f) => f.leapKoi).map((f) => [Math.round(f.x), Math.round(f.y), f.leap ? 1 : 0]) })
    // reduced motion: let the scene settle for a moment, then show one still frame
    if (reduceMotion.matches) {
      for (let k = 0; k < 90; k++) step(1 / 30, 1)
      trail.fill(0)
    }
    render(t)
    raf = requestAnimationFrame(frame)

    const ro = new ResizeObserver(() => {
      resize()
      render(t)
    })
    ro.observe(canvas)
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      const x = e.clientX - r.left
      const y = e.clientY - r.top
      const now = performance.now()
      const dtp = Math.max(8, now - pointer.t) / 1000
      if (pointer.active) {
        pointer.vx = (x - pointer.x) / dtp
        pointer.vy = (y - pointer.y) / dtp
      }
      pointer.x = x
      pointer.y = y
      pointer.t = now
      pointer.active = true
    }
    const onLeave = () => (pointer.active = false)
    // any activity sends the frogs away and restarts the idle timer
    const onActive = () => (lastActive = performance.now())
    // ripples: a click always rings the water; a moving pointer does too when lively (or water.pointer) and interactive
    let lastRipple = { x: -1e9, y: -1e9 }
    const onDown = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      const x = e.clientX - r.left
      const y = e.clientY - r.top
      const lvC = waterLevelN()
      addWave(x, y, lvC ? 0.75 : 1, 44, 2.6)
      if (lvC === 2 && waterConfig()?.ripples && !reduceMotion.matches) {
        // high: two or three small droplets that drip back in with their own tiny rings
        const n = 2 + Math.floor(rand() * 2)
        for (let k = 0; k < n && drops.length < 12; k++) {
          const a = rand() * Math.PI * 2
          const v = 35 + rand() * 35
          drops.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8, z: 0, vz: 110 + rand() * 50 })
        }
      }
    }
    const onMoveRipple = (e: PointerEvent) => {
      const wcfg = waterConfig()
      if (!wcfg?.pointer || !live.current.interactive) return
      const r = canvas.getBoundingClientRect()
      const x = e.clientX - r.left
      const y = e.clientY - r.top
      const lvP = waterLevelN()
      if (Math.hypot(x - lastRipple.x, y - lastRipple.y) < (lvP ? 140 : 90)) return
      lastRipple = { x, y }
      addWave(x, y, lvP ? 0.3 : 0.4, 30, 1.6)
    }
    window.addEventListener('pointerdown', onDown, { passive: true })
    window.addEventListener('pointermove', onMoveRipple, { passive: true })
    const activity = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    for (const ev of activity) window.addEventListener(ev, onActive, { passive: true, capture: true })
    window.addEventListener('scroll', onActive, { passive: true, capture: true })
    window.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('pointerleave', onLeave)
    // fonts may arrive after the first paint: re-render the atlas
    document.fonts?.ready.then(() => {
      atlasKey = ''
      buildAtlas()
      render(t)
    })

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('pointermove', onMove)
      for (const ev of activity) window.removeEventListener(ev, onActive, { capture: true })
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMoveRipple)
      window.removeEventListener('scroll', onActive, { capture: true })
      document.removeEventListener('pointerleave', onLeave)
    }
  }, [countsKey, decorKey, cellWidth, cellHeight, minLength, maxLength, speciesKey, seed])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={className}
      style={{ display: 'block', width: '100%', height: '100%', ...style }}
    />
  )
}

export default AsciiSharks
