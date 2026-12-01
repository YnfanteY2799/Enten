import { FROG_G, FROG_TONGUE_TINT, drawFrogTongue } from "../pond/frogs.ts";
import { FIN_TINT, POPCOUNT4, FIN_SWORD_REVEAL } from "../eggs/eggs.ts";
import { SUB, clamp, hash, hexToRgb } from "../math.ts";
import { createEggInk } from "../eggs/eggInk.ts";
import { createBladesInk } from "../blades/bladesInk.ts";
import { fillThemeMix, makeThemeMix } from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/bladeThemes.ts";
import { GROUND } from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/bladeEffects.ts";
import { CROW_TINT, drawCrow } from "../blades/companions.ts";
import { createFrogSprites } from "../pond/frogSprites.ts";
import { createWaterPaint, type RippleRing } from "../pond/waterPaint.ts";
import { drawOver, drawUnder, strandCode } from "../pond/pond.ts";
import { drawFish } from "../fish/draw.ts";
import {
	packColor,
	LIGHT_WATER_K,
	OUTLINE,
	decorLight,
	fishLight,
	fishRim,
	lt,
	mapTile,
	rainbowLight,
	view,
	wasWhite,
	type FishLightIn,
} from "./lightPalette.ts";
import type { SchemeState } from "./scheme.ts";
import {
	BLACK,
	BUBBLE,
	CAUSTIC,
	CAUSTIC_LT,
	CREST_HI,
	CREST_INK,
	DRAGON,
	DROP_INK,
	FLY_INK,
	GLINT,
	REED,
	RING_INK,
	RIPPLE,
	SEAWEED,
	TONGUE_INK,
	WATER_INK,
	WHITE,
	WING,
	createGlyphLayer,
	BIRD_EDGE,
	BIRD_IRIS,
	isWaterInk,
} from "./glyphLayer.ts";
import {
	drawBird,
	B_BACK,
	B_SHADOW,
	birdPart,
	B_PRIMARY,
	B_WINGBAR,
	B_TAILBAR,
	BIRD_TINT,
	B_BEAK,
	B_BODY,
	B_FACE,
	B_HEAD,
	B_TAIL,
	B_WING,
} from "../blades/bird.ts";
import {
	SUBCELL_GLYPHS,
	DECOR_GLYPHS,
	REED_GLYPHS,
	RING_GLYPHS,
	WAVE_TRAINS,
	DECOR_TINT,
	K_SEAWEED,
	petalTint,
	KIND_STEP,
	K_CAUSTIC,
	K_RIPPLE,
	K_PETAL,
	K_LILY,
	K_MOSS,
	K_REED,
	K_ROCK,
	K_CENTER,
} from "./decorConsts.ts";
import {
	P_RED,
	SHAPES,
	P_GOLD,
	KOI_FIN,
	KOI_BASE,
	SPECIES_CODE,
	KOI_FIN_TINT,
	PATTERN_TINT,
	SPECIES_STEP,
	KOI_VARIETIES,
	RAINBOW_BANDS,
	rainbowBand,
	rainbowRgb,
} from "../fish/species.ts";
import type { Dragonfly, Bubble, Petal, Pond, Ripple, RGB, SafeArea, WaterSnapshot } from "../types.ts";
import type { SwordLayout } from "../blades/bladeArt.ts";
import type { FishPopulation } from "../fish/population.ts";
import type { FrogSystem } from "../pond/frogSystem.ts";
import type { WaterSurface } from "../pond/waterSurface.ts";
import type { EntenEgg } from "../eggs/entenEgg.ts";
import type { BladesEgg } from "../blades/bladesEgg.ts";
import type { FishingEgg } from "@/components/ui/animated/backgrounds/asciiEnten/utils/eggs/fishingEgg.ts";
import type { SmallEgg } from "../eggs/smallEgg.ts";
import { createRainInk } from "../eggs/rainInk.ts";
import { createFishingInk } from "@/components/ui/animated/backgrounds/asciiEnten/utils/eggs/fishingInk.ts";
import type { LiveValues } from "../startAsciiSharks.ts";
import type { IntroView } from "@/components/ui/animated/backgrounds/asciiEnten/utils/intro/intro.ts";
import { createSpriteHalo } from "@/components/ui/animated/backgrounds/asciiEnten/utils/scene/glyphLayer.ts";
import {
	DECOR_DESAT,
	DECOR_GLYPH_K,
	DECOR_LUM,
	FISH_GLYPH_K,
	FLOOR_K,
	GLINT_K,
	HALO_DECOR,
	HALO_EGG,
	EGG,
	HALO_RING,
	RIM_LUM,
	RING_K,
	WATER_K,
	desaturate,
} from "@/components/ui/animated/backgrounds/asciiEnten/utils/scene/decorConsts.ts";

/** Samples per cell along each axis in the offscreen fields. */

/** What the renderer needs from the scene. Getters where the value is replaced over time; the rest is stable. */
export interface SceneRendererEnv {
	canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
	live: { current: LiveValues };
	cellWidth: number;
	cellHeight: number;
	safe: SafeArea;
	hasDecor: boolean;
	reduceMotion: MediaQueryList;
	population: FishPopulation;
	frogSystem: FrogSystem;
	water: WaterSurface;
	egg: EntenEgg;
	blades: BladesEgg;
	/** the small egg: how far it has stepped the scene back */
	small: SmallEgg;
	fishing: FishingEgg;
	petals: Array<Petal>;
	dragonflies: Array<Dragonfly>;
	bubbles: Array<Bubble>;
	ripples: Array<Ripple>;
	/** the opening animation, read each frame (intro.ts) */
	introView: IntroView;
	/** the colour scheme (scheme.ts): the canvas background to paint now */
	scheme: SchemeState;
	pond: () => Pond;
	width: () => number;
	height: () => number;
}

export interface SceneRenderer {
	/** draw the current state of the sim at simulation time `t` */
	render: (t: number) => void;
	/** re-measure for the canvas's size (CSS px) and rebuild everything sized by it */
	resize: (W: number, H: number) => void;
	buildAtlas: (force?: boolean) => void;
	/** the wake fades once a frame */
	decayTrail: (dt: number) => void;
	clearTrail: () => void;
	readonly cols: number;
	readonly rows: number;
	/** the finale's sword (cells), rebuilt each frame the finale shows */
	readonly sword: SwordLayout | null;
	/** the decor field around the cursor, for the debug hook */
	readonly nearDecor: Float32Array;
}

/** Turns the sim into pixels: rasterises the shapes into small fields, paints one tile per cell, then stamps the glyphs on top. */
export function createSceneRenderer(env: SceneRendererEnv): SceneRenderer {
	const { canvas, ctx, live, cellWidth, cellHeight, safe, hasDecor, reduceMotion, population, frogSystem, water, egg, blades, small } = env;
	const { petals, dragonflies, bubbles, ripples, introView: iv } = env;
	const { fish, ghosts, orbitGeom } = population;
	const { frogs, flies } = frogSystem;
	const { drops, waterLevelN, swayOf } = water;
	const mk = () => {
		const c = document.createElement("canvas");
		return [c, c.getContext("2d", { willReadFrequently: true })!] as const;
	};
	const [field, fctx] = mk();
	const [ghostField, gctx] = mk();
	const [underField, uctx] = mk();
	const [overField, octx] = mk();
	const [tileCanvas, tctx] = mk();
	const [birdField, bctx] = mk();
	// the fish held by the pointer, alone: it shows over the lily pads too
	const [liftField, lctx] = mk();
	const gridLayer = document.createElement("canvas");
	let dpr = 1;
	let cols = 0;
	let rows = 0;
	let trail = new Float32Array(0);
	let tileImg = new ImageData(1, 1);
	let occupied = new Uint8Array(0);
	/** light mode: 1 = a fish's body cell, 2 = its edge cell (the outline pass paints the empty cells next to a body cell) */
	let fishFlag = new Uint8Array(0);
	let bgKey = "";
	let gridBgKey = "";
	let viewW = 0;
	let viewH = 0;
	let bgPacked = 0;
	// ------------------------------------------------ glyphs: queued per frame, stamped from a pre-rendered atlas (glyphLayer.ts)
	const glyphLayer = createGlyphLayer(cellWidth, cellHeight);
	/** glyph alpha for the current cell (the blades egg hushes the rest of the scene) */
	let gA = 1;
	/** the frame being drawn is in light mode (ink on paper): see lightPalette.ts */
	let light = false;
	const glyph = (g: string, ink: number, x: number, y: number, a: number) =>
		glyphLayer.put(g, ink, x, y, light && isWaterInk(ink) ? Math.min(0.7, a * gA * LIGHT_WATER_K) : a * gA);
	const buildAtlas = (force = false): void => glyphLayer.build(dpr, live.current.accentColors, live.current.glyphs, force);
	// small marks (wake dots, far-shark dashes), bucketed by alpha so each bucket is one fill
	const MARK_BUCKETS = 16;
	const marks: Array<Array<number>> = Array.from({ length: MARK_BUCKETS * 2 }, () => []);

	// scratch result of sampling one cell's 2×2 block in a field
	const S = { a: 0, r: 0, g: 0, b: 0, mask: 0 };
	/** sample the 2×2 block whose top-left field pixel is (fx, fy) — lets the water shift by half cells */
	const sampleAt = (d: Uint8ClampedArray, fx: number, fy: number, fw: number) => {
		const o0 = (fy * fw + fx) * 4;
		const o1 = o0 + 4;
		const o2 = o0 + fw * 4;
		const o3 = o2 + 4;
		const a0 = d[o0 + 3];
		const a1 = d[o1 + 3];
		const a2 = d[o2 + 3];
		const a3 = d[o3 + 3];
		const sum = a0 + a1 + a2 + a3;
		S.a = sum / 1020;
		S.mask = 0;
		if (sum === 0) return S;
		S.r = (d[o0] * a0 + d[o1] * a1 + d[o2] * a2 + d[o3] * a3) / sum;
		// identity channels come from the most-covered sample (no blending across fish)
		let best = o0;
		let ba = a0;
		if (a1 > ba) {
			best = o1;
			ba = a1;
		}
		if (a2 > ba) {
			best = o2;
			ba = a2;
		}
		if (a3 > ba) best = o3;
		S.g = d[best + 1];
		S.b = d[best + 2];
		S.mask = (a0 > 90 ? 1 : 0) | (a1 > 90 ? 2 : 0) | (a2 > 90 ? 4 : 0) | (a3 > 90 ? 8 : 0);
		return S;
	};

	let frameNo = 0;
	let nearDecor = new Float32Array(0);
	let decorCache: { w: number; un: Uint8ClampedArray; ov: Uint8ClampedArray } | null = null;
	// a water / intensity change crossfades: for 1.5 s each frame is drawn twice, with the old and the new water,
	// and the old one fades out on top (same fish, so nothing ghosts)
	let waterKey = "";
	let waterNow: WaterSnapshot | null = null;
	let waterPrev: WaterSnapshot | null = null;
	const fadeCanvas = document.createElement("canvas");
	const schemeCanvas = document.createElement("canvas");
	let fadeLeft = 0;
	let fadeAt = 0;
	const WATER_FADE = 1.5;
	const frogSprites = createFrogSprites({ frogs });
	const bladesInk = createBladesInk({ blades });
	const fishingInk = createFishingInk({ fishing: env.fishing });
	const rainInk = createRainInk({ small: env.small });
	/** the blades egg's theme, blended into the decoration tints */
	const themeMix = makeThemeMix();
	const eggInk = createEggInk({ orbitGeom, entenLength: population.entenLength });
	const waterPaint = createWaterPaint({ safe, reduceMotion, water });
	const spriteHalo = createSpriteHalo();
	const dsat: [number, number, number] = [0, 0, 0];
	const RAINBOW_RIM: RGB = [0.78, 0.72, 1.0];
	const render = (t: number) => {
		const L = live.current;
		const wk = JSON.stringify([L.water, L.waterIntensity]);
		if (waterKey && wk !== waterKey && L.transitions !== false && !reduceMotion.matches && canvas.width > 0) {
			// (a change mid-fade restarts from the look that was showing most)
			if (!(fadeLeft > WATER_FADE / 2 && waterPrev)) {
				waterPrev = waterNow;
			}
			fadeLeft = WATER_FADE;
			fadeAt = performance.now();
		}
		waterKey = wk;
		waterNow = { water: L.water, waterIntensity: L.waterIntensity };
		if (fadeLeft > 0) {
			const now = performance.now();
			fadeLeft -= (now - fadeAt) / 1000;
			fadeAt = now;
		}
		if (!(fadeLeft > 0 && waterPrev)) {
			fadeLeft = 0;
			waterPrev = null;
		}
		/** one whole frame in one scheme (with the water crossfade when one is running) */
		const draw = (isLight: boolean) => {
			if (fadeLeft > 0 && waterPrev) {
				water.waterOld = waterPrev;
				renderScene(t, isLight);
				water.waterOld = null;
				if (fadeCanvas.width !== canvas.width || fadeCanvas.height !== canvas.height) {
					fadeCanvas.width = canvas.width;
					fadeCanvas.height = canvas.height;
				}
				const fc = fadeCanvas.getContext("2d")!;
				fc.clearRect(0, 0, fadeCanvas.width, fadeCanvas.height);
				fc.drawImage(canvas, 0, 0);
				renderScene(t, isLight);
				const k = fadeLeft / WATER_FADE;
				ctx.globalAlpha = k * k * (3 - 2 * k);
				ctx.drawImage(fadeCanvas, 0, 0);
				ctx.globalAlpha = 1;
			} else renderScene(t, isLight);
		};
		const sk = env.scheme.k();
		if (sk > 0 && sk < 1) {
			// a change of colour scheme: the frame in dark, the same frame in light on top of it, crossfaded
			draw(false);
			if (schemeCanvas.width !== canvas.width || schemeCanvas.height !== canvas.height) {
				schemeCanvas.width = canvas.width;
				schemeCanvas.height = canvas.height;
			}
			const sc = schemeCanvas.getContext("2d")!;
			sc.clearRect(0, 0, schemeCanvas.width, schemeCanvas.height);
			sc.drawImage(canvas, 0, 0);
			draw(true);
			ctx.globalAlpha = 1 - sk * sk * (3 - 2 * sk);
			ctx.drawImage(schemeCanvas, 0, 0);
			ctx.globalAlpha = 1;
		} else draw(sk >= 1);
	};
	const renderScene = (t: number, isLight: boolean) => {
		light = isLight;
		view.light = isLight;
		const L = live.current;
		const W = env.width();
		const H = env.height();
		const pond = env.pond();
		// the egg's state is fixed for the whole frame; read it once, not per cell
		const { bird, perch, finT, finVis } = egg;
		const perchers = blades.perchers;
		buildAtlas();
		glyphLayer.setLight(light);
		// --- rasterise vector shapes into the 2×2-per-cell fields
		const fw = cols * SUB;
		const fh = rows * SUB;
		const prep = (c2: CanvasRenderingContext2D) => {
			c2.setTransform(1, 0, 0, 1, 0, 0);
			c2.clearRect(0, 0, fw, fh);
			c2.setTransform(SUB / cellWidth, 0, 0, SUB / cellHeight, 0, 0);
		};
		prep(fctx);
		// deepest first, so nearer fish sit on top
		const order = L.depth ? [...fish].sort((a, b) => b.depth - a.depth) : fish;
		// a fish held by the pointer (or reeled in on the line) is lifted out of the water: drawn last, on top
		const lifted: Array<(typeof fish)[number]> = [];
		for (const s of order) {
			if (s.grabbed) lifted.push(s);
			else drawFish(fctx, s, L.depth);
		}
		let lf: Uint8ClampedArray | null = null;
		if (lifted.length) {
			for (const s of lifted) drawFish(fctx, s, L.depth);
			prep(lctx);
			for (const s of lifted) drawFish(lctx, s, false);
			lf = lctx.getImageData(0, 0, fw, fh).data;
		}
		for (const fr of frogs) drawFrogTongue(fctx, fr);
		const fg = fctx.getImageData(0, 0, fw, fh).data;
		// the pheasant (Enten easter egg) and its shadow, in a field of their own
		let bd: Uint8ClampedArray | null = null;
		if (bird || perch || perchers.length) {
			prep(bctx);
			if (bird) drawBird(bctx, bird);
			if (perch) drawBird(bctx, perch);
			// the blades egg's pheasant and crow
			for (const p of perchers) (p.kind === "crow" ? drawCrow : drawBird)(bctx, p.b);
			bd = bctx.getImageData(0, 0, fw, fh).data;
		}
		// while it carries the koi, the fish hangs out behind the body and shows around the tail and over the wingtips
		const birdCarrying = !!bird?.prey?.carried;
		let gh = fg;
		if (ghosts.length) {
			prep(gctx);
			for (const s of ghosts) drawFish(gctx, s, false);
			gh = gctx.getImageData(0, 0, fw, fh).data;
		}
		// decor moves slowly (reed sway, ripples): re-rasterise it every third frame only
		let un: Uint8ClampedArray | null = null;
		let ov: Uint8ClampedArray | null = null;
		if (hasDecor) {
			if (!decorCache || decorCache.w !== fw || frameNo % 3 === 0) {
				prep(uctx);
				drawUnder(uctx, pond, ripples, t, W, H);
				prep(octx);
				drawOver(octx, pond, t, petals, ...(swayOf() as [number, number]));
				decorCache = { w: fw, un: uctx.getImageData(0, 0, fw, fh).data, ov: octx.getImageData(0, 0, fw, fh).data };
				if (waterLevelN() === 2) {
					// high water: how close each cell is to a pad, flower or rock (for the caustic shimmer around them)
					const n = cols * rows;
					if (nearDecor.length !== n) nearDecor = new Float32Array(n);
					const du = decorCache.un;
					const dov = decorCache.ov;
					for (let r = 0; r < rows; r++)
						for (let c = 0; c < cols; c++) {
							const o = ((r * SUB + 1) * fw + c * SUB + 1) * 4 + 3;
							nearDecor[r * cols + c] = dov[o] > 90 || du[o] > 90 ? 1 : 0;
						}
					for (let it = 0; it < 4; it++)
						for (let r = 0; r < rows; r++)
							for (let c = 0; c < cols; c++) {
								const i = r * cols + c;
								const m =
									Math.max(
										c > 0 ? nearDecor[i - 1] : 0,
										c < cols - 1 ? nearDecor[i + 1] : 0,
										r > 0 ? nearDecor[i - cols] : 0,
										r < rows - 1 ? nearDecor[i + cols] : 0,
									) * 0.7;
								if (m > nearDecor[i]) nearDecor[i] = m;
							}
				}
			}
			un = decorCache.un;
			ov = decorCache.ov;
		}
		frameNo++;

		const { dense, medium, light: sparse, edge } = L.glyphs;
		const tick = Math.floor(t * 7); // glyph shuffle clock
		const slow = Math.floor(t * 1.5); // tile shimmer clock
		const cw = cellWidth;
		const ch = cellHeight;
		const tiles = tileImg.data;
		const bgNow = light ? env.scheme.bgLight() : env.scheme.bgDark();
		if (bgKey !== bgNow) {
			bgKey = bgNow;
			bgPacked = packColor(bgNow);
		}
		if (!light && gridBgKey !== bgNow) buildGrid(bgNow);
		/** the page's colour as channels: what an empty cell is, and what "stepping back" fades to */
		const paper: RGB = [bgPacked & 255, (bgPacked >> 8) & 255, (bgPacked >> 16) & 255];
		new Uint32Array(tiles.buffer).fill(bgPacked);
		occupied.fill(0);
		if (light) fishFlag.fill(0);
		glyphLayer.begin();
		for (const m of marks) m.length = 0;
		let wLight = 1; // water: crests brighten what is underneath, troughs darken it
		/** light mode: a shadow (the bird's, a blade's) darkens what is under it */
		let lDark = 1;
		/** light mode: paint a tile that is already ink on paper. A step-back (wLight < 1: a sprite's halo, the blades' hush) fades it to the paper. */
		const setTileLit = (i: number, r: number, g: number, b: number): void => {
			const o = i * 4;
			let cr = r;
			let cg = g;
			let cb = b;
			if (wLight < 1) {
				const k = 1 - wLight;
				cr += (paper[0] - cr) * k;
				cg += (paper[1] - cg) * k;
				cb += (paper[2] - cb) * k;
			}
			if (lDark !== 1) {
				cr *= lDark;
				cg *= lDark;
				cb *= lDark;
			}
			tiles[o] = clamp(cr, 0, 255) | 0;
			tiles[o + 1] = clamp(cg, 0, 255) | 0;
			tiles[o + 2] = clamp(cb, 0, 255) | 0;
			tiles[o + 3] = 255;
			occupied[i] = 1;
		};
		/** Paint a tile from raw channels (clamped and truncated here, so the cell pass allocates no colour tuples). */
		const setTileRgb = (i: number, r: number, g: number, b: number): void => {
			if (light) {
				// a dark-mode (light on dark) colour as ink on paper
				mapTile(r, g, b, paper);
				setTileLit(i, lt[0], lt[1], lt[2]);
				return;
			}
			const o = i * 4;
			const cr = clamp(r, 0, 255) | 0;
			const cg = clamp(g, 0, 255) | 0;
			const cb = clamp(b, 0, 255) | 0;
			if (wLight !== 1) {
				tiles[o] = Math.min(255, cr * wLight);
				tiles[o + 1] = Math.min(255, cg * wLight);
				tiles[o + 2] = Math.min(255, cb * wLight);
			} else {
				tiles[o] = cr;
				tiles[o + 1] = cg;
				tiles[o + 2] = cb;
			}
			tiles[o + 3] = 255;
			occupied[i] = 1;
		};
		const setTile = (i: number, c: readonly [number, number, number]): void => setTileRgb(i, c[0], c[1], c[2]);
		const mark = (kind: number, alpha: number, x: number, y: number) => {
			const b = Math.min(MARK_BUCKETS - 1, Math.floor(alpha * MARK_BUCKETS));
			if (b > 0) marks[kind * MARK_BUCKETS + b].push(x, y);
		};

		/** A decoration tile (lily, petal, flower center, cattail, rock). */
		const decorTile = (i: number, x: number, y: number, kind: number, shadeIn: number, a: number, flag: number) => {
			const hi = hash(i * 7919 + 3);
			if (light) {
				// solid green pads with a darker rim, petals as flowers (no per-cell shade jitter: that was the checkerboard)
				const tk = themeMix.k;
				let themed: ReadonlyArray<number> | undefined;
				if (tk > 0.003) themed = kind === K_PETAL ? themeMix.petals[(flag > 40 && flag <= 120) || flag > 220 ? 1 : 0] : themeMix.tint[kind];
				decorLight(kind, flag, shadeIn, a < 0.7, themed ?? null, tk, paper);
				setTileLit(i, lt[0], lt[1], lt[2]);
				const dkTile = 0.3 * lt[0] + 0.59 * lt[1] + 0.11 * lt[2] < 105;
				const ink = dkTile ? WHITE : BLACK;
				if (kind === K_LILY || kind === K_ROCK) {
					const lo = kind === K_LILY ? 0.47 : 0.3;
					const md = kind === K_LILY ? 0.62 : 0.42;
					const gl = shadeIn < lo ? (kind === K_LILY ? "%" : "#") : shadeIn < md ? (hi < 0.5 ? ":" : ".") : hi < 0.3 ? "'" : "";
					if (gl) glyph(gl, ink, x, y, (shadeIn < lo ? 0.34 : 0.22) * (dkTile ? 0.8 : 1));
				} else if (kind === K_PETAL) glyph(hi < 0.8 ? "*" : "%", BLACK, x, y, 0.34);
				else if (kind === K_CENTER) glyph("@", BLACK, x, y, 0.5);
				else {
					const set = DECOR_GLYPHS[kind] ?? DECOR_GLYPHS[K_LILY];
					glyph(set[Math.floor(hash(i * 2654435 + Math.floor(tick * 0.3) + Math.floor(hi * 50)) * set.length)], ink, x, y, dkTile ? 0.3 : 0.4);
				}
				return;
			}
			const tint = kind === K_PETAL ? petalTint(flag) : (DECOR_TINT[kind] ?? DECOR_TINT[K_LILY]);
			let tr = tint[0];
			let tg = tint[1];
			let tb = tint[2];
			const tk = themeMix.k;
			if (tk > 0.003) {
				const to = kind === K_PETAL ? themeMix.petals[(flag > 40 && flag <= 120) || flag > 220 ? 1 : 0] : themeMix.tint[kind];
				if (to) {
					tr += (to[0] - tr) * tk;
					tg += (to[1] - tg) * tk;
					tb += (to[2] - tb) * tk;
				}
			}
			desaturate(dsat, tr, tg, tb, DECOR_DESAT);
			let shade = clamp(shadeIn + (hash(i * 31 + Math.floor(slow * 0.5 + hi * 3)) - 0.5) * 0.1, 0.15, 1);
			if (a < 0.7) shade *= 0.75;
			const lum = 255 * shade ** 1.55;
			const tl = lum * DECOR_LUM;
			setTileRgb(i, tl * dsat[0], tl * dsat[1], tl * dsat[2]);
			// pads, flowers and stones read by their shape: a quiet, steady texture that follows the shading (rim, body,
			// highlight) instead of shimmering noise; the rest keep their lively glyphs
			if (kind === K_LILY || kind === K_ROCK) {
				const s0 = shadeIn;
				const lo = kind === K_LILY ? 0.47 : 0.3;
				const md = kind === K_LILY ? 0.62 : 0.42;
				const g = s0 < lo ? (kind === K_LILY ? "%" : "#") : s0 < md ? (hi < 0.5 ? ":" : ".") : hi < 0.3 ? "'" : "";
				if (g) glyph(g, BLACK, x, y, (s0 < lo ? 0.42 : 0.26) * DECOR_GLYPH_K);
			} else if (kind === K_PETAL) glyph(hi < 0.8 ? "*" : "%", BLACK, x, y, 0.38 * DECOR_GLYPH_K);
			else if (kind === K_CENTER) glyph("@", BLACK, x, y, 0.5 * DECOR_GLYPH_K);
			else {
				const set = DECOR_GLYPHS[kind] ?? DECOR_GLYPHS[K_LILY];
				glyph(
					set[Math.floor(hash(i * 2654435 + Math.floor(tick * 0.3) + Math.floor(hi * 50)) * set.length)],
					BLACK,
					x,
					y,
					(lum > 120 ? 0.58 : 0.4) * DECOR_GLYPH_K,
				);
			}
		};

		/** light mode: a fish cell described for the palette (lightPalette.ts), reused */
		const fishIn: FishLightIn = { species: "", koi: false, tint: [1, 1, 1], baseTint: [1, 1, 1], fin: false, shade: 1, a: 1 };
		const fillFishIn = (tint: RGB, fgB: number, shade: number, a: number) => {
			fishIn.species = tSp;
			fishIn.koi = tSp === "koi";
			fishIn.tint = tint;
			fishIn.baseTint = SHAPES[tSp].tint;
			fishIn.fin = fgB > 225;
			fishIn.shade = shade;
			fishIn.a = a;
		};
		/** species / koi variety of the last fishTint() call */
		let tSp: (typeof SPECIES_CODE)[number] = SPECIES_CODE[0];
		let tVariety: (typeof KOI_VARIETIES)[number] | null = null;
		/** A fish cell's colour from its field channels (species + variety in green, fin / pattern flag in blue). */
		const fishTint = (fgG: number, fgB: number): RGB => {
			const spIdx = clamp(Math.floor(fgG / SPECIES_STEP), 0, SPECIES_CODE.length - 1);
			const sp = SPECIES_CODE[spIdx];
			const shp = SHAPES[sp];
			const variety = sp === "koi" ? KOI_VARIETIES[clamp(Math.round((fgG - spIdx * SPECIES_STEP - 8) / 3), 0, KOI_VARIETIES.length - 1)] : null;
			tSp = sp;
			tVariety = variety;
			if (fgB > 225) return variety ? (KOI_FIN_TINT[variety] ?? KOI_FIN) : (shp.finTint ?? shp.tint);
			if (variety) return fgB < 25 ? KOI_BASE[variety] : PATTERN_TINT[clamp(Math.round(fgB / 50) * 50, P_RED, P_GOLD)];
			if (shp.pattern && fgB >= 25) return shp.pattern[clamp(Math.round(fgB / 50) * 50, P_RED, P_GOLD)] ?? shp.tint;
			return shp.tint;
		};

		// the Enten finale: a tame ring of ripples along the koi's path while the kanji show
		const rings: Array<RippleRing> = [];
		/** two small rings round a blade's entry point, slowly spreading */
		const entryRings = (list: Array<RippleRing>, ex: number, ey: number, k: number, tt: number) => {
			for (let j = 0; j < 2; j++) {
				const u = (tt * 0.35 + j * 0.5) % 1;
				const r = 16 + u * 34;
				list.push({ cx: ex, cy: ey, rx: r, ry: r * 0.55, a: 0.5 * k * (1 - u), t: tt + j });
			}
		};
		if (finVis > 0.01 && finT >= 0) {
			const g = orbitGeom();
			const k = finVis * Math.min(1, finT / 1.5);
			const off = population.entenLength() * 0.075 + 16;
			for (const side of [-1, 1]) {
				const d = side * (off + 5 * Math.sin(t * 0.7 + side));
				rings.push({ cx: g.cx, cy: g.cy, rx: g.rx + d, ry: g.ry + d, a: 0.42 * k, t: t * (side > 0 ? 1 : -0.8) });
			}
			// a nailed Enten: small rings round the point where it enters the water
			const es = eggInk.sword;
			if (es?.entryY !== undefined) entryRings(rings, es.entryX!, es.entryY!, finVis, t);
		}
		// the nailed blades (as they were last frame): small rings where each goes in
		for (const e of bladesInk.entries) entryRings(rings, e.x, e.y, e.k, t + e.x * 0.01);
		// the opening animation: the reveal ring (then the water behind it appears) and the decorations' bloom
		const introGate = iv.on && iv.gate;
		const blooming = iv.on && iv.bloom >= 0 && iv.bloom < 1.1;
		const { shimmer, shimmerThr, shimmerA, lvR, hCur, dispK, fH } = waterPaint.paint({ cols, rows, t, W, H, cw, ch, rings });
		const { wA, wB, wC, wD, ringA, ringG, wvX, wvY, caT, feather, moonC } = waterPaint;

		frogSprites.paint({ cols, rows, t, cw, ch });
		const { frogCell, haloK, fcTile, fcGlyph, fcA } = frogSprites;

		const { finOn, swT, swOn, glintPos } = eggInk.paint({ cols, rows, t, cw, ch, finT, finVis });
		const { finMask, finCol, finOrder, sword, swIdx } = eggInk;

		const { bladesOn, glowOn, fxOn } = bladesInk.paint({ cols, rows, t, cw, ch, W, feather });
		const { fx: bfx, efx, glow } = bladesInk;
		const fishOn = fishingInk.paint({ cols, rows, t, cw, ch });
		const ffx = fishingInk.fx;
		fillThemeMix(themeMix, blades.themeW);
		// while the blades show, everything but them, their companions and the rainbow fish steps back
		const dimNow = Math.max(blades.dim, small.dim);
		const hush = dimNow > 0.005 ? 1 - dimNow : 1;
		// every sprite's footprint, and the dark band around it
		spriteHalo.begin(cols, rows);
		spriteHalo.addField(fg, fw);
		if (bd) spriteHalo.addField(bd, fw, birdCarrying ? 1 : EGG); // the koi the pheasant carries must not dim
		{
			const n = cols * rows;
			for (let i = 0; i < n; i++) {
				if (frogCell[i] >= 0) spriteHalo.addCell(i);
				if ((bladesOn && bfx.tile[i] >= 0) || (swOn && swIdx[i] >= 0)) spriteHalo.addCell(i, EGG);
			}
		}
		spriteHalo.finish();
		const halo = spriteHalo.halo;
		const cov = spriteHalo.cov;

		for (let r = 0; r < rows; r++) {
			for (let c = 0; c < cols; c++) {
				const i = r * cols + c;
				const x = c * cw;
				const y = r * ch;
				const hi = hash(i * 9973 + 17);
				let fx = c * SUB;
				let fy = r * SUB;
				let p0 = 0;
				let p1 = 0;
				let p2 = 0;
				let wv = 1; // 0 where the reveal ring has not reached yet
				let dk = 1; // the decorations' bloom here
				if (introGate || blooming) {
					const dEll = iv.dist(x + cw / 2, y + ch / 2);
					if (introGate) wv = clamp((iv.R + 14 - dEll) / 26, 0, 1);
					if (blooming) {
						// clump by clump, from the middle out: the shapes grow from their cores
						const delay = (dEll / iv.Rmax) * 0.5 + hash((c >> 3) * 7919 + (r >> 2) * 104729 + 3) * 0.22;
						dk = clamp((iv.bloom - delay) / 0.3, 0, 1);
					}
					dk *= wv;
				}
				const kf = feather[i] * wv;
				wLight = 1;
				gA = 1;
				if (lvR) {
					const ox = 6 * c;
					const oy = 6 * r;
					p0 = wvX[ox] * wvY[oy + 1] + wvX[ox + 1] * wvY[oy];
					p1 = wvX[ox + 2] * wvY[oy + 3] + wvX[ox + 3] * wvY[oy + 2];
					p2 = wvX[ox + 4] * wvY[oy + 5] + wvX[ox + 5] * wvY[oy + 4];
					const hv = hCur[i];
					const sgx = (hCur[i + (c < cols - 1 ? 1 : 0)] - hCur[i - (c > 0 ? 1 : 0)]) / (2 * cw);
					const sgy = (hCur[i + (r < rows - 1 ? cols : 0)] - hCur[i - (r > 0 ? cols : 0)]) / (2 * ch);
					// gentle refraction: at most one half-cell, and only on the steep face of a fresh ring
					const dx = clamp(Math.round(sgx * dispK * kf), -1, 1);
					const dy = clamp(Math.round(sgy * dispK * kf * 0.8), -1, 1);
					fx = clamp(fx + dx, 0, fw - 2);
					fy = clamp(fy + dy, 0, fH - 2);
					wLight = 1 + clamp((hv * 0.35 + p0 * 0.035 + p1 * 0.025) * kf, -0.12, 0.16);
				}
				// a lightning strike lights up the water around it
				// (and a nailed blade's shadow darkens it)
				if (light) {
					// ink on paper: the water's swell is not painted into tiles, a blade's shadow darkens them
					wLight = 1;
					lDark = 1;
					if (glowOn && glow[i] < 0) lDark = 1 + glow[i];
				} else if (glowOn && glow[i] !== 0) wLight *= 1 + glow[i];
				if (fishOn) {
					// ---- the fishing egg: the line, the bobber, the sakura petals (over the water and the fish)
					const fa = ffx.a[i];
					if (fa > 0) {
						const ft = ffx.tile[i];
						if (ft >= 0) setTileRgb(i, ft & 255, (ft >> 8) & 255, (ft >> 16) & 255);
						const g = ffx.ch[i];
						if (g && g !== " ") glyph(g, glyphLayer.fxInk0 + ffx.ink[i], x, y, (ft >= 0 ? 0.95 : 1) * fa);
						if (ft >= 0 || fa > 0.3) continue;
					}
				}
				if (fxOn) {
					// ---- a blade's click effect: over everything
					const ea = efx.a[i];
					// (ground cells, like the black pool, stay under the blades)
					if (ea > 0 && !(ea <= GROUND && bladesOn && bfx.tile[i] >= 0)) {
						const et = efx.tile[i];
						if (et >= 0) setTileRgb(i, et & 255, (et >> 8) & 255, (et >> 16) & 255);
						const g = efx.ch[i];
						if (g && g !== " ") glyph(g, glyphLayer.fxInk0 + efx.ink[i], x, y, (et >= 0 ? 0.95 : 1) * ea);
						if (et >= 0 || ea > 0.35) continue;
					}
				}
				if (bd) {
					sampleAt(bd, c * SUB, r * SUB, fw);
					if (S.a > 0.08) {
						const part = birdPart(S.b);
						if (part === B_SHADOW) {
							if (S.a > 0.3) {
								if (light) lDark *= 0.7;
								else wLight *= 0.42;
								// over open water a shadow can't be darker than black: a sparse stipple stands in for it
								sampleAt(fg, fx, fy, fw);
								const fa = S.a;
								let da = 0;
								if (ov) da = sampleAt(ov, fx, fy, fw).a;
								if (un) da = Math.max(da, sampleAt(un, fx, fy, fw).a);
								if (fa < 0.1 && da < 0.1) {
									if ((c + r) % 2 === 0) glyph("·", BIRD_EDGE, x, y, 0.3);
									continue;
								}
							}
						} else if (birdCarrying && (part === B_PRIMARY || S.a <= 0.34) && sampleAt(fg, fx, fy, fw).a > 0.3) {
							// falls through to the fish below
						} else if (S.a > 0.34) {
							// ---- the pheasant (or the crow): tiles in its part's colour, iridescent glints on the head and body
							const crow = S.g < 185;
							const tint = (crow ? CROW_TINT[part] : undefined) ?? BIRD_TINT[part];
							const shade = clamp(S.r / 255 + (hash(i * 31 + Math.floor(slow * 2 + hi * 3)) - 0.5) * 0.12, 0.2, 1) * (S.a < 0.7 ? 0.85 : 1);
							const lum = 255 * shade ** 1.2;
							setTileRgb(i, lum * tint[0], lum * tint[1], lum * tint[2]);
							const roll = hash(i * 131 + Math.floor(t * 6 + hi * 9));
							if (crow) {
								// the crow reads by its feathers: steady strokes per part (no shuffling noise), a glint in the eye
								if (part === B_HEAD && roll < 0.12) glyph("*", BIRD_IRIS, x, y, 0.9);
								else {
									const cg =
										part === B_PRIMARY
											? hi < 0.5
												? "/"
												: "\\"
											: part === B_WING || part === B_TAIL
												? "="
												: part === B_BEAK
													? ">"
													: part === B_BACK
														? "~"
														: ":";
									glyph(cg, WHITE, x, y, part === B_BACK ? 0.42 : 0.3);
								}
							} else if ((part === B_HEAD || part === B_BODY) && roll < (part === B_HEAD ? 0.35 : 0.15)) glyph(roll < 0.08 ? "*" : "%", BIRD_IRIS, x, y, 0.9);
							else {
								const set =
									part === B_HEAD
										? "@&"
										: part === B_FACE
											? "oo"
											: part === B_BEAK
												? ">>"
												: part === B_WING
													? "=<>"
													: part === B_WINGBAR
														? "=="
														: part === B_PRIMARY
															? "/\\|"
															: part === B_TAIL
																? "=="
																: part === B_TAILBAR
																	? "##"
																	: "%&8";
								const dark = part === B_PRIMARY || part === B_TAILBAR;
								glyph(set[Math.floor(hash(i * 2654435 + Math.floor(t * 4) + Math.floor(hi * 50)) * set.length)], dark ? WHITE : BLACK, x, y, dark ? 0.32 : 0.5);
							}
							continue;
						} else {
							glyph(SUBCELL_GLYPHS[S.mask] || edge[Math.floor(hi * edge.length)], BIRD_EDGE, x, y, 0.4 + S.a);
							continue;
						}
					}
				}
				if (bladesOn) {
					const bt = bfx.tile[i];
					const ba = bfx.a[i];
					// ---- the blades egg: the blades, their companions, the lightning (glyph-only marks stay under the fish)
					if (bt >= 0 || (ba > 0 && sampleAt(fg, fx, fy, fw).a < 0.3)) {
						if (bt >= 0) setTileRgb(i, bt & 255, (bt >> 8) & 255, (bt >> 16) & 255);
						const g = bfx.ch[i];
						if (g && g !== " ") glyph(g, glyphLayer.fxInk0 + bfx.ink[i], x, y, (bt >= 0 ? 0.9 : 1) * ba);
						continue;
					}
				}
				if (hush < 1) {
					wLight *= hush;
					gA = hush;
				}
				if (swOn) {
					const si = swIdx[i];
					if (si >= 0) {
						// ---- Enten: the hilt inked in, the blade sliding out, a glint running down the blade
						const sc = sword!.cells[si];
						const rt = swT - sc.ord * FIN_SWORD_REVEAL;
						if (rt > 0) {
							// nailed: the point under the water shows dim and blue
							const under = sword!.sub !== undefined && sc.part === 1 && sc.along > sword!.sub;
							const a = finVis * Math.min(1, rt * 4) * (under ? 0.4 : 1);
							const gl = sc.part === 1 && !under ? Math.exp(-(((sc.along - glintPos) / 0.05) ** 2)) : 0;
							const star = gl > 0.5 && sc.part === 1 && sc.tile !== null;
							if (sc.tile) {
								const m = a * (1 + 0.3 * Math.exp(-rt * 3));
								if (under) setTileRgb(i, sc.tile[0] * m * 0.5 + 20, sc.tile[1] * m * 0.65 + 34, sc.tile[2] * m * 0.85 + 52);
								else setTileRgb(i, sc.tile[0] * m + gl * 60, sc.tile[1] * m + gl * 60, sc.tile[2] * m + gl * 60);
							}
							if (star || sc.ch !== " ")
								glyph(star ? "*" : sc.ch, star ? glyphLayer.fxInk0 + 26 : glyphLayer.fxInk0 + sc.ink, x, y, (sc.tile ? 0.9 : 0.85) * a);
							continue;
						}
					}
				}
				if (finOn && finMask[i]) {
					// ---- Enten finale: brushed kanji, revealed down each column, wet (brighter) for a moment
					const rt = finT - finOrder[i];
					if (rt > 0) {
						const m = finMask[i];
						const tint = FIN_TINT[finCol[i]];
						const a = finVis * Math.min(1, rt * 3);
						if (POPCOUNT4[m] >= 3) {
							const lum = 230 * a * (1 + 0.45 * Math.exp(-rt * 2.4));
							setTileRgb(i, lum * tint[0], lum * tint[1], lum * tint[2]);
							glyph("%#8@"[Math.floor(hi * 4)], BLACK, x, y, 0.2 * a);
						} else glyph(SUBCELL_GLYPHS[m] || ".", glyphLayer.finInk0 + finCol[i], x, y, 0.85 * a);
						continue;
					}
				}
				const fci = frogCell[i];
				if (fci >= 0) {
					// ---- 0. idle frog sprite cell
					if (light) {
						// a frog is deep green on the paper (its own tiles stay readable against the pale pads), with gold eyes
						const ft = fcTile[fci];
						mapTile(ft[0], ft[1], ft[2], paper);
						const mxf = Math.max(ft[0], ft[1], ft[2]);
						const green = !(mxf > 0 && (mxf - Math.min(ft[0], ft[1], ft[2])) / mxf > 0.72 && ft[0] >= ft[1]); // (the gold eyes stay bright)
						if (green) {
							lt[0] *= 0.55;
							lt[1] *= 0.6;
							lt[2] *= 0.5;
						}
						setTileLit(i, lt[0], lt[1], lt[2]);
						if (fcGlyph[fci]) glyph(fcGlyph[fci], green ? WHITE : BLACK, x, y, fcA[fci] * (green ? 0.8 : 1));
						continue;
					}
					setTile(i, fcTile[fci]);
					if (fcGlyph[fci]) glyph(fcGlyph[fci], BLACK, x, y, fcA[fci]);
					continue;
				}
				if (haloK[i] !== 1) wLight *= haloK[i];
				sampleAt(fg, fx, fy, fw);
				const a = S.a;
				const fr = S.r;
				const fgG = S.g;
				const fgB = S.b;
				const fMask = S.mask;
				if (fgG >= FROG_G - 3 && a > 0.06) {
					// ---- 0b. a frog's tongue
					if (a > 0.36) {
						setTileRgb(i, 255 * FROG_TONGUE_TINT[0], 255 * FROG_TONGUE_TINT[1], 255 * FROG_TONGUE_TINT[2]);
						glyph("=", BLACK, x, y, 0.5);
					} else glyph("-", TONGUE_INK, x, y, 0.35 + a);
					continue;
				}
				if (a > 0.08) trail[i] = Math.max(trail[i], Math.min(1, a));
				let oa = 0;
				let okind = 0;
				let oshade = 0;
				let oflag = 0;
				if (ov) {
					sampleAt(ov, fx, fy, fw);
					oa = S.a * dk;
					if (oa > 0) {
						okind = Math.round(S.g / KIND_STEP);
						oshade = S.r;
						oflag = S.b;
					}
				}

				// ---- 1. floating decor above the fish (lily pads, flowers, cattails)
				if (oa > 0.42 && okind !== K_REED && !(lf && a > 0.3 && sampleAt(lf, fx, fy, fw).a > 0.3)) {
					if (halo[i] > cov[i]) wLight *= HALO_DECOR;
					decorTile(i, x, y, okind, oshade / 255, oa, oflag);
					continue;
				}
				if (a > 0.42) {
					// ---- 2. solid fish tile
					const tint = fishTint(fgG, fgB);
					const sp = tSp;
					const variety = tVariety;
					if (sp === "rainbow") {
						// ---- rainbow fish: the hue runs head to tail and drifts, scales flash, now and then a sparkle
						const fin = fgB > 225;
						wLight /= hush;
						gA = 1;
						const u = (fin ? 0.5 : rainbowBand(fgB) / RAINBOW_BANDS) * 0.9 + t * 0.12 + (x + y) * 0.0006;
						const rc = rainbowRgb(u);
						const flash = hash(i * 53 + Math.floor(t * 5 + hi * 7));
						const sh2 = clamp(fr / 255 + (flash - 0.5) * 0.22, 0.25, 1) * (a < 0.7 ? 0.75 : 1);
						const l2 = 255 * sh2 ** 1.1;
						if (light) {
							rainbowLight(rc, sh2, fin, paper);
							setTileLit(i, lt[0], lt[1], lt[2]);
							fishFlag[i] = 1;
							const dkT = 0.3 * lt[0] + 0.59 * lt[1] + 0.11 * lt[2] < 110;
							if (flash > 0.93) glyph(flash > 0.975 ? "*" : "+", dkT ? WHITE : BLACK, x, y, 0.95);
							else glyph(fin ? "~" : "%=o<>"[Math.floor(hash(i * 977 + tick) * 5)], dkT ? WHITE : BLACK, x, y, dkT ? 0.35 : 0.42);
							continue;
						}
						const pale = fin ? 0.45 : 0;
						setTileRgb(i, l2 * (rc[0] + (1 - rc[0]) * pale), l2 * (rc[1] + (1 - rc[1]) * pale), l2 * (rc[2] + (1 - rc[2]) * pale));
						if (flash > 0.93) glyph(flash > 0.975 ? "*" : "+", WHITE, x, y, 0.95);
						else glyph(fin ? "~" : "%=o<>"[Math.floor(hash(i * 977 + tick) * 5)], BLACK, x, y, 0.5);
						continue;
					}
					// a fish right next to a blade, the sword or the pheasant steps back
					if (halo[i] === EGG) wLight *= HALO_EGG;
					const shimmer = (hash(i * 31 + Math.floor(slow + hi * 3)) - 0.5) * 0.1;
					let shade = clamp(fr / 255 + shimmer, 0.12, 1);
					const shade0 = shade;
					if (a < 0.7) shade *= 0.72; // soft edge cells are dimmer
					// koi scales are glossy: a flatter curve keeps their whites and reds bright
					const lum = 255 * shade ** (sp === "koi" ? 1.2 : sp === "kodama" ? 0.85 : 1.55);
					let tr = lum * tint[0];
					let tg = lum * tint[1];
					let tb = lum * tint[2];
					const roll = hash(i * 131 + Math.floor(tick * 0.35 + hi * 9));
					const set = shade > 0.8 ? dense : shade > 0.55 ? medium : sparse;
					const g = set[Math.floor(hash(i * 2654435 + tick + Math.floor(hi * 50)) * set.length)];
					if (light) {
						// ---- light: koi orange / red / white (paper) and dark sharks, as ink on the paper
						fillFishIn(tint, fgB, shade0, a);
						fishLight(fishIn, paper);
						let ink = BLACK;
						let ga = 0;
						let lr = lt[0];
						let lg = lt[1];
						let lb = lt[2];
						const lumL = 0.3 * lr + 0.59 * lg + 0.11 * lb;
						const white = wasWhite;
						if (roll < L.accentChance * 0.3) {
							const ac = hexToRgb(L.accentColors[Math.floor(hash(i + tick) * L.accentColors.length)]);
							lr = lr * 0.6 + ac[0] * 0.32;
							lg = lg * 0.6 + ac[1] * 0.32;
							lb = lb * 0.6 + ac[2] * 0.32;
							ga = 0.4 * FISH_GLYPH_K;
						} else if (roll < L.accentChance * 0.6) {
							glyph(g, glyphLayer.accentInk + Math.floor(hash(i * 7 + slow) * L.accentColors.length), x, y, 0.85);
							setTileLit(i, lr, lg, lb);
							fishFlag[i] = 1;
							continue;
						} else if (lumL < 100 || (variety === "karasu" && fgB < 25)) {
							ink = WHITE;
							ga = variety === "karasu" ? 0.34 + 0.3 * shade : 0.3;
						} else ga = white ? 0.13 : (lumL > 170 ? 0.5 : 0.42) * FISH_GLYPH_K;
						if (roll > 0.985) {
							ink = lumL < 150 ? WHITE : BLACK;
							ga = 0.9;
						}
						glyph(g, ink, x, y, ga);
						setTileLit(i, lr, lg, lb);
						fishFlag[i] = 1;
						continue;
					}
					const tileLum = (tr + tg + tb) / 3;
					if (roll < L.accentChance * 0.3) {
						// tinted tile
						const ac = hexToRgb(L.accentColors[Math.floor(hash(i + tick) * L.accentColors.length)]);
						tr = tr * 0.45 + ac[0] * 0.45;
						tg = tg * 0.45 + ac[1] * 0.45;
						tb = tb * 0.45 + ac[2] * 0.45;
						glyph(g, BLACK, x, y, 0.55 * FISH_GLYPH_K);
					} else if (roll < L.accentChance * 0.6) {
						glyph(g, glyphLayer.accentInk + Math.floor(hash(i * 7 + slow) * L.accentColors.length), x, y, 0.85);
					} else if (roll > 0.985) {
						glyph(g, WHITE, x, y, 0.9);
					} else if (tileLum < 55 || (variety === "karasu" && fgB < 25)) {
						// dark (black) tiles get a light glyph, so a black koi still reads on a black page
						glyph(g, WHITE, x, y, variety === "karasu" ? 0.34 + 0.3 * shade : 0.3);
					} else {
						glyph(g, BLACK, x, y, (lum > 120 ? 0.64 : 0.45) * FISH_GLYPH_K);
					}
					setTileRgb(i, tr, tg, tb);
					continue;
				}
				if (okind === K_REED && oa > 0.22 && !(halo[i] > cov[i])) {
					// ---- 3. reed stem: a directional glyph, no tile
					glyph(REED_GLYPHS[clamp(Math.round((oshade - 10) / 50), 0, 4)], REED, x, y, (0.55 + oa * 0.4) * 0.95 * DECOR_GLYPH_K * 0.85);
					continue;
				}
				if (oa > 0.12 && okind !== K_REED && !(halo[i] > cov[i])) {
					// ---- 4. ragged edge of a pad / flower
					glyph(
						edge[Math.floor(hash(i * 977 + Math.floor(tick * 0.2)) * edge.length)],
						glyphLayer.decorInk[okind] ?? glyphLayer.decorInk[K_LILY],
						x,
						y,
						((70 + oa * 120) / 255) * 0.85,
					);
					continue;
				}
				if (a > 0.1) {
					// ---- 5. fish edge: a dim tile of the fish's own colour (fins and tail read as part of the body),
					// with a sub-cell glyph that follows the outline
					const g = SUBCELL_GLYPHS[fMask] || (fgB > 225 ? "~" : "·");
					if (a > 0.2 && hush === 1) {
						if (halo[i] === EGG) wLight *= HALO_EGG;
						let tint = fishTint(fgG, fgB);
						if (light) {
							// the outline: the body colour as dark ink (a white koi patch is edged in ink)
							// (near-black ink, the body colour only a breath of tint)
							fillFishIn(tint, fgB, clamp(fr / 255, 0.12, 1), a);
							if (tSp === "rainbow") {
								lt[0] = 30;
								lt[1] = 26;
								lt[2] = 46;
							} else {
								fishLight(fishIn, paper);
								fishRim(fishIn, paper);
							}
							setTileLit(i, lt[0], lt[1], lt[2]);
							fishFlag[i] = 2;
							glyph(g, WHITE, x, y, 0.28 + a * 0.3);
							continue;
						}
						if (tSp === "rainbow") tint = RAINBOW_RIM;
						const lum = 255 * RIM_LUM * clamp(0.55 + fr / 400, 0.55, 1.05) * (a < 0.3 ? 0.8 : 1);
						setTileRgb(i, lum * tint[0], lum * tint[1], lum * tint[2]);
						glyph(g, WHITE, x, y, 0.28 + a * 0.3);
					} else glyph(g, light ? BLACK : WHITE, x, y, ((90 + a * 120) / 255) * (light ? 0.6 : 0.75));
					continue;
				}
				if (wv < 0.02) continue; // the water is not unveiled here yet
				if (halo[i] > cov[i]) {
					// ---- 5a. the dark band round a sprite: no water marks, the floor dimmed, rings faint
					if (ringA[i] > 0.05) {
						glyph(RING_GLYPHS[ringG[i]], RING_INK, x, y, Math.min(1, ringA[i]) * 0.5 * HALO_RING * kf);
						continue;
					}
					if (un) {
						sampleAt(un, fx, fy, fw);
						const uk = Math.round(S.g / KIND_STEP);
						if ((uk === K_ROCK || uk === K_MOSS) && S.a * dk > 0.42) {
							wLight *= HALO_DECOR;
							decorTile(i, x, y, uk, S.r / 255, S.a * dk, 0);
						}
					}
					continue;
				}
				if (ringA[i] > 0.05) {
					// ---- 5b. water ripple ring: a directional glyph along the ring (soft teal at medium / high)
					if (lvR) glyph(RING_GLYPHS[ringG[i]], RING_INK, x, y, Math.min(1, ringA[i]) * (lvR === 2 ? 0.6 : 0.46) * (0.3 + 0.7 * kf) * RING_K);
					else glyph(RING_GLYPHS[ringG[i]], RING_INK, x, y, Math.min(1, ringA[i]) * 0.5 * (0.2 + 0.8 * kf) * RING_K);
					continue;
				}
				if (un) {
					sampleAt(un, fx, fy, fw);
					const ua = S.a * dk;
					if (ua > 0.1) {
						const uk = Math.round(S.g / KIND_STEP);
						if ((uk === K_ROCK || uk === K_MOSS) && ua > 0.42) {
							// ---- 6. pebbles and moss on the floor
							decorTile(i, x, y, uk, S.r / 255, ua, 0);
							continue;
						}
						if (uk === K_SEAWEED && ua > 0.15) {
							glyph(REED_GLYPHS[clamp(Math.round((S.r - 10) / 50), 0, 4)], SEAWEED, x, y, (0.3 + ua * 0.45) * FLOOR_K);
							continue;
						}
						if (uk === K_CAUSTIC) {
							if (hash(i * 389 + Math.floor(t * 0.7 + hi * 5)) < 0.55)
								glyph(hi < 0.4 ? "~" : hi < 0.75 ? "-" : ".", CAUSTIC, x, y, (0.1 + ua * 0.22) * kf * WATER_K);
							continue;
						}
						if (uk === K_RIPPLE && ua > 0.18) {
							glyph(hi < 0.5 ? "~" : ".", RIPPLE, x, y, ua * 0.55 * kf * FLOOR_K);
							continue;
						}
					}
				}
				if (trail[i] > 0.12 && hi < 0.75) {
					// ---- 7. wake: small fading squares where a fish just passed
					mark(0, trail[i] * 0.4 * WATER_K, x + cw / 2 - 1.5, y + ch / 2 - 1.5);
					continue;
				}
				if (ghosts.length) {
					sampleAt(gh, fx, fy, fw);
					if (S.a > 0.35 && hash(i * 613 + Math.floor(t * 0.8 + hi * 4)) < 0.3) {
						// ---- 8. distant shark: sparse dashes
						mark(1, 0.35 + 0.35 * hi, x + cw / 2 - 3, y + ch / 2);
						continue;
					}
				}
				if (lvR) {
					// ---- 9b. medium / high: moonlit water — thin broken crest lines, specks of light, rare glints
					const hl = lvR === 2;
					const sum = p0 + p1 + p2;
					if (hl) {
						// ---- high: richer moonlit water — longer flowing crests, a soft band of moonlight,
						// glints that fade in and out smoothly, and caustic shimmer around the pads and rocks
						const moon = moonC[c];
						const tw = 0.5 + 0.5 * Math.sin(t * (0.9 + hi * 1.3) + hi * 40); // smooth per-cell twinkle
						const gl = (sum - 2.42) / 0.58 + moon * 0.45;
						if (gl > 0 && tw > 0.6) {
							const k = Math.min(1, gl) * ((tw - 0.6) / 0.4);
							glyph(k > 0.7 && hi < 0.35 ? "*" : k > 0.4 && hi < 0.6 ? "+" : "·", GLINT, x, y, (0.3 + 0.6 * k) * kf * GLINT_K);
							continue;
						}
						let e = -1;
						let other = 0;
						// in the moonlight band the crests run a little wider and brighter
						const mT = 0.05 * moon;
						const e0 = (p0 - 0.962 + mT) / (0.038 + mT);
						const e1 = (p1 - 0.96 + mT) / (0.04 + mT);
						const e2 = (p2 - 0.962 + mT) / (0.038 + mT);
						if (e0 > e) {
							e = e0;
							other = p1 + p2;
						}
						if (e1 > e) {
							e = e1;
							other = p0 + p2;
						}
						if (e2 > e) {
							e = e2;
							other = p0 + p1;
						}
						// a slow, smooth break-up (no per-frame noise), so the lines stay long and flow
						if (e > 0 && other * 0.5 + 0.25 * Math.sin(c * 0.21 + r * 0.13 + t * 0.4) > -0.62) {
							const g2 = hash(i * 29 + 3);
							const lit = e * (0.75 + 0.25 * tw) + moon * 0.6;
							if (moon > 0.25 && e > 0.35 && tw > 0.72) {
								// moonlight catching a crest
								glyph(tw > 0.93 && moon > 0.6 && hi < 0.3 ? "+" : "·", GLINT, x, y, (0.35 + 0.55 * moon * ((tw - 0.72) / 0.28)) * kf * GLINT_K);
								continue;
							}
							const g = e > 0.85 && g2 < 0.1 ? "·" : e > 0.6 && g2 < 0.16 ? "⌒" : e < 0.25 ? "-" : "~";
							glyph(g, lit > 0.7 ? CREST_HI : CREST_INK, x, y, Math.min(0.9, 0.22 + e * 0.32 + moon * 0.38) * kf * WATER_K);
							continue;
						}
						const nd = nearDecor[i];
						if (nd > 0.06) {
							// caustics: light dancing on the floor close to the decor
							// a fine moving web: where the two bands cancel (bent by the long swell)
							const sh = clamp(Math.round(p0 * 2), -2, 2);
							const web = Math.abs(caT[c + 4 + sh] + caT[cols + 8 + r + 4 - sh] + 0.3 * p1);
							if (web < 0.06 + 0.2 * nd)
								glyph(web < 0.08 ? "·" : hi < 0.5 ? "." : ",", web < 0.1 ? CREST_HI : CAUSTIC_LT, x, y, (0.2 + 0.6 * nd) * (0.55 + 0.45 * tw) * kf * WATER_K);
						}
						continue;
					}
					const fl = hash(i * 13 + Math.floor(t * 2.2 + hi * 7)); // slow twinkle
					if (sum > (hl ? 2.5 : 2.62) && fl < (hl ? 0.42 : 0.3)) {
						// where all three trains peak together: a glint
						glyph(hl ? (fl < 0.05 ? "*" : fl < 0.13 ? "+" : "·") : "·", GLINT, x, y, (hl ? 0.55 : 0.42) * kf * GLINT_K);
						continue;
					}
					// the strongest crest here (medium uses the two long trains, high all three)
					let e = -1;
					let other = 0;
					const e0 = (p0 - WAVE_TRAINS[0].thr) / (1 - WAVE_TRAINS[0].thr);
					const e1 = (p1 - WAVE_TRAINS[1].thr) / (1 - WAVE_TRAINS[1].thr);
					const e2 = hl ? (p2 - WAVE_TRAINS[2].thr) / (1 - WAVE_TRAINS[2].thr) : -1;
					if (e0 > e) {
						e = e0;
						other = p1 + p2;
					}
					if (e1 > e) {
						e = e1;
						other = p0 + p2;
					}
					if (e2 > e) {
						e = e2;
						other = p0 + p1;
					}
					if (e > 0 && other * 0.5 + (fl - 0.5) * 0.55 > (hl ? -0.42 : -0.18)) {
						// broken where the other trains are in a trough, so lines come and go as they drift
						const g2 = hash(i * 29 + 3);
						const g = e > 0.8 && g2 < 0.14 ? "·" : e > 0.55 && g2 < 0.22 ? "⌒" : e < 0.3 ? "-" : "~";
						glyph(g, e > 0.65 ? CREST_HI : CREST_INK, x, y, ((hl ? 0.22 : 0.17) + e * (hl ? 0.3 : 0.22)) * kf * WATER_K);
						continue;
					}
					if (hl) {
						// caustics: faint flecks on the floor, bent by the long swell
						const sh = clamp(Math.round(p0 * 2), -2, 2);
						const cv = caT[c + 4 + sh] * caT[cols + 8 + r + 4 - sh] * 1.25 + 0.25 * p1 + 0.25;
						if (cv > 1.25 + (hi - 0.5) * 0.06) glyph(hi < 0.5 ? "." : ",", CAUSTIC_LT, x, y, (0.1 + (cv - 1.25) * 0.3) * kf * WATER_K);
					}
					continue;
				}
				if (shimmer) {
					// ---- 9. open water: the swell's crests as faint drifting ~ - . glyphs
					const hgt = wA[c] + wB[r] + wC[c + 2 * r] + wD[c - r + rows];
					const thr = shimmerThr + (hi - 0.5) * 0.7;
					if (hgt > thr) {
						const k = hgt - thr;
						glyph(k > 0.9 ? "~" : k > 0.45 ? "-" : ".", WATER_INK, x, y, shimmerA * Math.min(1, 0.45 + k * 0.6) * (0.2 + 0.8 * kf) * WATER_K);
					}
				}
			}
		}

		glyphLayer.endCellPass();
		// --- the opening animation's front: a few thin lines of ripple glyphs over the water (not the fish)
		if (introGate && iv.ringA > 0.02 && iv.trace) {
			iv.trace((px, py, tx, ty, al) => {
				const cc = Math.floor(px / cw);
				const rr = Math.floor(py / ch);
				if (cc < 0 || rr < 0 || cc >= cols || rr >= rows || occupied[rr * cols + cc]) return;
				const deg = ((Math.atan2(ty, tx) * 180) / Math.PI + 360) % 180;
				const g = deg < 25 || deg >= 155 ? 3 : deg < 70 ? 2 : deg < 110 ? 0 : 1;
				glyph(RING_GLYPHS[g], RING_INK, cc * cw, rr * ch, clamp(al, 0, 1));
			}, cw);
		}
		// --- bubbles on top, except where a tile already sits
		for (const b of iv.critters ? bubbles : []) {
			const c = Math.floor(b.x / cw);
			const r = Math.floor(b.y / ch);
			if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
			if (occupied[r * cols + c]) continue;
			const k = b.age / b.life;
			const alpha = Math.min(1, b.age * 3) * (1 - k * k);
			glyph(k < 0.3 ? "." : k < 0.75 ? "o" : "O", BUBBLE, c * cw, r * ch, alpha * 0.85);
		}

		// --- splash droplets (high): flying specks, drawn above their landing point
		for (const d of iv.critters ? drops : []) {
			const c = Math.floor(d.x / cw);
			const r = Math.floor((d.y - d.z * 0.7) / ch);
			if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
			glyph(d.z > 12 ? "·" : ".", DROP_INK, c * cw, r * ch, 0.55);
		}

		// --- dragonflies: a bright body and tail, flickering wings
		for (const d of iv.critters ? dragonflies : []) {
			const c = Math.floor(d.x / cw);
			const r = Math.floor(d.y / ch);
			const hx = Math.cos(d.heading);
			const hy = Math.sin(d.heading);
			const dirGlyph = ["|", "/", "\\", "-"][strandCode(0, 0, hx, hy)];
			const put = (cc: number, rr: number, g: string, ink: number, al: number) => {
				if (cc >= 0 && rr >= 0 && cc < cols && rr < rows) glyph(g, ink, cc * cw, rr * ch, al);
			};
			put(c, r, "o", DRAGON, 1);
			for (let k = 1; k <= 2; k++) put(Math.round(c - (hx * k * ch) / cw), Math.round(r - hy * k), k === 1 ? "=" : dirGlyph, DRAGON, 0.9 - k * 0.15);
			const flap = Math.sin(d.phase * 20) > 0;
			const wx = Math.round((-hy * ch) / cw);
			const wy = Math.round(hx);
			put(c + wx, r + wy, flap ? "x" : "+", WING, 0.75);
			put(c - wx, r - wy, flap ? "x" : "+", WING, 0.75);
		}

		// --- flies: a buzzing speck
		for (const fl of iv.critters ? flies : []) {
			const c = Math.floor(fl.x / cw);
			const r = Math.floor(fl.y / ch);
			if (c < 0 || r < 0 || c >= cols || r >= rows || occupied[r * cols + c]) continue;
			glyph(Math.sin(fl.phase * 40) > 0 ? "*" : "+", FLY_INK, c * cw, r * ch, 0.85);
		}

		// --- the small variant's rain egg: streaks, rings, the bolt and the tornado over everything
		if (rainInk.active()) {
			gA = 1;
			rainInk.paint({
				cols,
				rows,
				cw,
				ch,
				t,
				light,
				fxInk0: glyphLayer.fxInk0,
				occupied,
				glyph,
				tile: (i, r, g, b) => {
					const o = i * 4;
					tiles[o] = r;
					tiles[o + 1] = g;
					tiles[o + 2] = b;
					tiles[o + 3] = 255;
					occupied[i] = 1;
				},
			});
		}
		if (light) {
			// --- light mode: a one-cell near-black outline round every fish (the empty cells next to a body cell)
			for (let r = 0; r < rows; r++) {
				for (let c = 0; c < cols; c++) {
					const i = r * cols + c;
					if (fishFlag[i] !== 1) continue;
					for (let n = 0; n < 4; n++) {
						const j = n === 0 ? (c > 0 ? i - 1 : -1) : n === 1 ? (c < cols - 1 ? i + 1 : -1) : n === 2 ? (r > 0 ? i - cols : -1) : r < rows - 1 ? i + cols : -1;
						if (j < 0 || fishFlag[j] || occupied[j]) continue;
						const o = j * 4;
						tiles[o] = OUTLINE[0];
						tiles[o + 1] = OUTLINE[1];
						tiles[o + 2] = OUTLINE[2];
						tiles[o + 3] = 255;
						fishFlag[j] = 3;
					}
				}
			}
		}
		// --- composite: background → tiles (one scaled blit) → gaps + grid → marks → glyphs
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalAlpha = 1;
		tctx.putImageData(tileImg, 0, 0);
		ctx.imageSmoothingEnabled = false;
		ctx.drawImage(tileCanvas, 0, 0, cols, rows, 0, 0, cols * cw * dpr, rows * ch * dpr);
		if (!light) {
			// (light mode has no grid: tiles run together, and empty cells are exactly the page colour)
			if (iv.on && iv.grid < 1) ctx.globalAlpha = iv.grid;
			ctx.drawImage(gridLayer, 0, 0);
			ctx.globalAlpha = 1;
		}
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		for (let k = 0; k < 2; k++) {
			for (let b = 1; b < MARK_BUCKETS; b++) {
				const list = marks[k * MARK_BUCKETS + b];
				if (!list.length) continue;
				const al = (b + 0.5) / MARK_BUCKETS;
				ctx.fillStyle = light
					? k === 0
						? `rgba(26,28,34,${al * 0.7})`
						: `rgba(17,18,22,${al * 0.85})`
					: k === 0
						? `rgba(150,158,165,${al})`
						: `rgba(210,210,215,${al})`;
				ctx.beginPath();
				for (let j = 0; j < list.length; j += 2) {
					if (k === 0) ctx.rect(list[j], list[j + 1], 3, 3);
					else ctx.rect(list[j], list[j + 1], 6, 1.2);
				}
				ctx.fill();
			}
		}
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		glyphLayer.flush(dpr);
		ctx.drawImage(glyphLayer.canvas, 0, 0);
		// a lightning strike lights the water around it (and, faintly, everything)
		const fl = bladesInk.flash;
		if (fl) {
			ctx.save();
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			// (on paper a strike is a cool shadow-flash instead of added light)
			ctx.globalCompositeOperation = light ? "multiply" : "lighter";
			const R = 280;
			const gr = ctx.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, R);
			gr.addColorStop(0, light ? `rgba(120,140,235,${0.5 * fl.k})` : `rgba(150,170,255,${0.3 * fl.k})`);
			gr.addColorStop(1, light ? "rgba(120,140,235,0)" : "rgba(150,170,255,0)");
			ctx.fillStyle = gr;
			ctx.fillRect(fl.x - R, fl.y - R, R * 2, R * 2);
			ctx.fillStyle = light ? `rgba(160,175,225,${0.12 * fl.k})` : `rgba(110,130,210,${0.05 * fl.k})`;
			ctx.fillRect(0, 0, W, H);
			ctx.restore();
		}
		// the rain egg's lightning flash
		if (small.flash > 0.01) {
			ctx.save();
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			rainInk.flashOverlay(ctx, W, H, light);
			ctx.restore();
		}
		// the blades egg's theme and click effects wash the whole frame a little
		if (blades.vis > 0 || themeMix.k > 0 || blades.effects.length) {
			ctx.save();
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			bladesInk.post(ctx, W, H, t);
			ctx.restore();
		}
		// the opening animation's own painting: the lantern's dark, the vagabond's paper and ink
		if (iv.on && iv.overlay) {
			ctx.save();
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			iv.overlay(ctx, W, H, [bgPacked & 255, (bgPacked >> 8) & 255, (bgPacked >> 16) & 255]);
			ctx.restore();
		}
		// the opening animation's fade: the pond comes up out of the background
		if (iv.on && iv.fade < 1) {
			ctx.save();
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.globalAlpha = 1 - iv.fade;
			ctx.fillStyle = bgNow;
			ctx.fillRect(0, 0, W, H);
			ctx.restore();
		}
	};
	/** the faint cell grid: a 1px gap in the background colour between tiles, then the grid line on top */
	const buildGrid = (bg: string): void => {
		gridBgKey = bg;
		const W = viewW;
		const H = viewH;
		gridLayer.width = canvas.width;
		gridLayer.height = canvas.height;
		const g = gridLayer.getContext("2d")!;
		g.setTransform(dpr, 0, 0, dpr, 0, 0);
		g.clearRect(0, 0, W, H);
		g.fillStyle = bg;
		for (let c = 0; c <= cols; c++) g.fillRect(c * cellWidth, 0, 1, H);
		for (let rr = 0; rr <= rows; rr++) g.fillRect(0, rr * cellHeight, W, 1);
		g.fillStyle = live.current.gridColor;
		const lw = 1 / dpr;
		for (let c = 0; c <= cols; c++) g.fillRect(c * cellWidth, 0, lw, H);
		for (let rr = 0; rr <= rows; rr++) g.fillRect(0, rr * cellHeight, W, lw);
	};
	const resize = (W: number, H: number): void => {
		dpr = Math.min(window.devicePixelRatio || 1, 2);
		canvas.width = Math.round(W * dpr);
		canvas.height = Math.round(H * dpr);
		cols = Math.ceil(W / cellWidth);
		rows = Math.ceil(H / cellHeight);
		for (const f of [field, ghostField, underField, overField, birdField, liftField]) {
			f.width = cols * SUB;
			f.height = rows * SUB;
		}
		tileCanvas.width = cols;
		tileCanvas.height = rows;
		tileImg = new ImageData(cols, rows);
		occupied = new Uint8Array(cols * rows);
		fishFlag = new Uint8Array(cols * rows);
		trail = new Float32Array(cols * rows);
		glyphLayer.resize(canvas.width, canvas.height, cols * rows);
		viewW = W;
		viewH = H;
		gridBgKey = "";
		buildGrid(env.scheme.bgDark());
		decorCache = null;
		buildAtlas();
	};

	return {
		render,
		resize,
		buildAtlas,
		decayTrail: (dt) => {
			const decay = Math.exp(-dt / 0.3);
			for (let i = 0; i < trail.length; i++) trail[i] *= decay;
		},
		clearTrail: () => trail.fill(0),
		get cols() {
			return cols;
		},
		get rows() {
			return rows;
		},
		get sword() {
			return eggInk.sword;
		},
		get nearDecor() {
			return nearDecor;
		},
	};
}
