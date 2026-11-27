import { FROG_G, FROG_TONGUE_TINT, drawFrogTongue } from "./frogs.ts";
import { FIN_TINT, POPCOUNT4, FIN_SWORD_REVEAL } from "./finale.ts";
import { SUB, clamp, hash, hexToRgb } from "./math.ts";
import { createEggInk } from "./eggInk.ts";
import { createFrogSprites } from "./frogSprites.ts";
import { createWaterPaint } from "./waterPaint.ts";
import { drawOver, drawUnder, strandCode } from "./pond.ts";
import { TURTLE_G, TURTLE_SHAPE, drawTurtle } from "./turtle.ts";
import { drawFish } from "./fishDraw.ts";
import { packColor } from "./packColor.ts";
import { BLACK, BUBBLE, CAUSTIC, CAUSTIC_LT, CREST_HI, CREST_INK, DRAGON, DROP_INK, FLY_INK, GLINT, REED, RING_INK, RIPPLE, SEAWEED, TONGUE_INK, WATER_INK, WHITE, WING, createGlyphLayer, BIRD_EDGE, BIRD_IRIS } from "./glyphLayer.ts";
import { drawBird, B_SHADOW, birdPart, B_PRIMARY, B_WINGBAR, B_TAILBAR, BIRD_TINT, B_BEAK, B_BODY, B_FACE, B_HEAD, B_TAIL, B_WING } from "./bird.ts";
import { SUBCELL_GLYPHS, DECOR_GLYPHS, REED_GLYPHS, RING_GLYPHS, WAVE_TRAINS, DECOR_TINT, K_SEAWEED, petalTint, KIND_STEP, K_CAUSTIC, K_RIPPLE, K_PETAL, K_LILY, K_MOSS, K_REED, K_ROCK } from "./decorConsts.ts";
import { P_RED, SHAPES, P_GOLD, KOI_FIN, P_WHITE, P_BLACK, KOI_BASE, SPECIES_CODE, KOI_FIN_TINT, PATTERN_TINT, SPECIES_STEP, KOI_VARIETIES } from "./species.ts";
import type { Dragonfly } from "./simTypes.ts";
import type { Bubble, Petal, Pond, Ripple } from "./pondTypes.ts";
import type { SwordLayout } from "./eggs.ts";
import type { RGB, SafeArea, WaterSnapshot } from "./types.ts";
import type { FishPopulation } from "./fishPopulation.ts";
import type { FrogSystem } from "./frogSystem.ts";
import type { WaterSurface } from "./waterSurface.ts";
import type { EntenEgg } from "./entenEgg.ts";
import type { KanjiEgg } from "./kanjiEgg.ts";
import type { LiveValues } from "./startAsciiSharks.ts";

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
	kanjiEgg: KanjiEgg;
	petals: Array<Petal>;
	dragonflies: Array<Dragonfly>;
	bubbles: Array<Bubble>;
	ripples: Array<Ripple>;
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
	const { canvas, ctx, live, cellWidth, cellHeight, safe, hasDecor, reduceMotion, population, frogSystem, water, egg, kanjiEgg } = env;
	const { petals, dragonflies, bubbles, ripples } = env;
	const { fish, ghosts, orbitGeom } = population;
	const { frogs, flies } = frogSystem;
	const { drops, waterLevelN, swayOf } = water;
	const { kegg, turtles } = kanjiEgg;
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
	const gridLayer = document.createElement("canvas");
	let dpr = 1;
	let cols = 0;
	let rows = 0;
	let trail = new Float32Array(0);
	let tileImg = new ImageData(1, 1);
	let occupied = new Uint8Array(0);
	let bgKey = "";
	let bgPacked = 0;
	// ------------------------------------------------ glyphs: queued per frame, stamped from a pre-rendered atlas (glyphLayer.ts)
	const glyphLayer = createGlyphLayer(cellWidth, cellHeight);
	const glyph = glyphLayer.put;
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
		if (a1 > ba) ((best = o1), (ba = a1));
		if (a2 > ba) ((best = o2), (ba = a2));
		if (a3 > ba) best = o3;
		S.g = d[best + 1];
		S.b = d[best + 2];
		S.mask = (a0 > 90 ? 1 : 0) | (a1 > 90 ? 2 : 0) | (a2 > 90 ? 4 : 0) | (a3 > 90 ? 8 : 0);
		return S;
	};

	let frameNo = 0;
	let nearDecor = new Float32Array(0);
	// kanji egg: the faint ink under the fish (2×2 masks per cell) and the border effect buffer
	// Enten finale: ink masks, column (colour) and brush order per cell
	// Enten itself, standing point-down in the 剣 column: its cells, and a per-cell index into them
	// the little red goldfish (Aka) circling the blade and ink dripping from the tip: rebuilt every frame
	let decorCache: { w: number; un: Uint8ClampedArray; ov: Uint8ClampedArray } | null = null;
	// a water / intensity change crossfades: for 1.5 s each frame is drawn twice, with the old and the new water,
	// and the old one fades out on top (same fish, so nothing ghosts)
	let waterKey = "";
	let waterNow: WaterSnapshot | null = null;
	let waterPrev: WaterSnapshot | null = null;
	const fadeCanvas = document.createElement("canvas");
	let fadeLeft = 0;
	let fadeAt = 0;
	const WATER_FADE = 1.5;
	const frogSprites = createFrogSprites({ frogs });
	const eggInk = createEggInk({ kegg, orbitGeom });
	const waterPaint = createWaterPaint({ safe, reduceMotion, water });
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
		if (fadeLeft > 0 && waterPrev) {
			water.waterOld = waterPrev;
			renderScene(t, false);
			water.waterOld = null;
			if (fadeCanvas.width !== canvas.width || fadeCanvas.height !== canvas.height) {
				fadeCanvas.width = canvas.width;
				fadeCanvas.height = canvas.height;
			}
			const fc = fadeCanvas.getContext("2d")!;
			fc.clearRect(0, 0, fadeCanvas.width, fadeCanvas.height);
			fc.drawImage(canvas, 0, 0);
			renderScene(t, true);
			const k = fadeLeft / WATER_FADE;
			ctx.globalAlpha = k * k * (3 - 2 * k);
			ctx.drawImage(fadeCanvas, 0, 0);
			ctx.globalAlpha = 1;
		} else {
			fadeLeft = 0;
			waterPrev = null;
			renderScene(t, true);
		}
	};
	const renderScene = (t: number, captions: boolean) => {
		const L = live.current;
		const W = env.width();
		const H = env.height();
		const pond = env.pond();
		// the egg's state is fixed for the whole frame; read it once, not per cell
		const { bird, perch, finT, finVis } = egg;
		buildAtlas();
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
		for (const s of order) drawFish(fctx, s, L.depth);
		for (const tu of turtles) drawTurtle(fctx, tu);
		for (const fr of frogs) drawFrogTongue(fctx, fr);
		const fg = fctx.getImageData(0, 0, fw, fh).data;
		// the pheasant (Enten easter egg) and its shadow, in a field of their own
		let bd: Uint8ClampedArray | null = null;
		if (bird || perch) {
			prep(bctx);
			if (bird) drawBird(bctx, bird);
			if (perch) drawBird(bctx, perch);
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

		const { dense, medium, light, edge } = L.glyphs;
		const tick = Math.floor(t * 7); // glyph shuffle clock
		const slow = Math.floor(t * 1.5); // tile shimmer clock
		const cw = cellWidth;
		const ch = cellHeight;
		const tiles = tileImg.data;
		if (bgKey !== L.background) {
			bgKey = L.background;
			bgPacked = packColor(L.background);
		}
		new Uint32Array(tiles.buffer).fill(bgPacked);
		occupied.fill(0);
		glyphLayer.begin();
		for (const m of marks) m.length = 0;
		let wLight = 1; // water: crests brighten what is underneath, troughs darken it
		/** Paint a tile from raw channels (clamped and truncated here, so the cell pass allocates no colour tuples). */
		const setTileRgb = (i: number, r: number, g: number, b: number): void => {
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
			const tint = kind === K_PETAL ? petalTint(flag) : (DECOR_TINT[kind] ?? DECOR_TINT[K_LILY]);
			let shade = clamp(shadeIn + (hash(i * 31 + Math.floor(slow * 0.5 + hi * 3)) - 0.5) * 0.1, 0.15, 1);
			if (a < 0.7) shade *= 0.75;
			const lum = 255 * Math.pow(shade, 1.55);
			setTileRgb(i, lum * tint[0], lum * tint[1], lum * tint[2]);
			const set = DECOR_GLYPHS[kind] ?? DECOR_GLYPHS[K_LILY];
			glyph(set[Math.floor(hash(i * 2654435 + Math.floor(tick * 0.3) + Math.floor(hi * 50)) * set.length)], BLACK, x, y, lum > 120 ? 0.58 : 0.4);
		};

		const { shimmer, shimmerThr, shimmerA, lvR, hCur, dispK, fH } = waterPaint.paint({ cols, rows, t, W, H, cw, ch });
		const { wA, wB, wC, wD, ringA, ringG, wvX, wvY, caT, feather, moonC } = waterPaint;

		frogSprites.paint({ cols, rows, t, cw, ch });
		const { frogCell, haloK, fcTile, fcGlyph, fcA } = frogSprites;

		const { kjOn, kjInk, kjK, kjDim, kjFish, finOn, swT, swOn, swK, glintPos } = eggInk.paint({ cols, rows, t, cw, ch, finT, finVis });
		const { kjMask, fxBuf, finMask, finCol, finOrder, sword, swIdx } = eggInk;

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
				const kf = feather[i];
				wLight = 1;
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
				// kanji egg: the rest of the pond dims a little, so the kanji and its border effect stand out
				if (kjOn && !kjMask[i] && fxBuf.a[i] === 0) wLight *= kjDim;
				if (bd) {
					sampleAt(bd, c * SUB, r * SUB, fw);
					if (S.a > 0.08) {
						const part = birdPart(S.b);
						if (part === B_SHADOW) {
							if (S.a > 0.3) {
								wLight *= 0.42;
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
							// ---- the pheasant: tiles in its part's colour, iridescent glints on the head and body
							const tint = BIRD_TINT[part];
							const shade = clamp(S.r / 255 + (hash(i * 31 + Math.floor(slow * 2 + hi * 3)) - 0.5) * 0.12, 0.2, 1) * (S.a < 0.7 ? 0.85 : 1);
							const lum = 255 * Math.pow(shade, 1.2);
							setTileRgb(i, lum * tint[0], lum * tint[1], lum * tint[2]);
							const roll = hash(i * 131 + Math.floor(t * 6 + hi * 9));
							if ((part === B_HEAD || part === B_BODY) && roll < (part === B_HEAD ? 0.35 : 0.15))
								glyph(roll < 0.08 ? "*" : "%", BIRD_IRIS, x, y, 0.9);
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
								glyph(
									set[Math.floor(hash(i * 2654435 + Math.floor(t * 4) + Math.floor(hi * 50)) * set.length)],
									dark ? WHITE : BLACK,
									x,
									y,
									dark ? 0.32 : 0.5,
								);
							}
							continue;
						} else {
							glyph(SUBCELL_GLYPHS[S.mask] || edge[Math.floor(hi * edge.length)], BIRD_EDGE, x, y, 0.4 + S.a);
							continue;
						}
					}
				}
				if (swOn) {
					const si = swIdx[i];
					// the pair lies behind 復讐's and 平和's strokes (they stay legible where it crosses their corners) and over 剣, which steps back
					if (si >= 0 && !(finMask[i] && finCol[i] !== 1 && finT > finOrder[i] && POPCOUNT4[finMask[i]] >= 3)) {
						// ---- Enten: the hilt inked in, the blade sliding out, a glint running down the blade
						const sc = sword!.cells[si];
						const rt = swT - sc.ord * FIN_SWORD_REVEAL;
						if (rt > 0) {
							const a = finVis * Math.min(1, rt * 4);
							const gl = sc.part === 1 ? Math.exp(-(((sc.along - glintPos) / 0.05) ** 2)) : 0;
							const star = gl > 0.5 && sc.part === 1 && sc.tile !== null;
							if (sc.tile) {
								const m = a * (1 + 0.3 * Math.exp(-rt * 3));
								setTileRgb(i, sc.tile[0] * m + gl * 60, sc.tile[1] * m + gl * 60, sc.tile[2] * m + gl * 60);
							}
							if (star || sc.ch !== " ") glyph(star ? "*" : sc.ch, star ? glyphLayer.fxInk0 + 26 : glyphLayer.fxInk0 + sc.ink, x, y, (sc.tile ? 0.9 : 0.85) * a);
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
						// 剣 steps back a little behind the sword
						const a = finVis * Math.min(1, rt * 3) * (finCol[i] === 1 ? 1 - 0.15 * swK : 1);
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
				if (kjOn && fxBuf.a[i] > 0 && a < 0.42) {
					// ---- kanji egg: the blade's border effect (only in the border band)
					const tl = fxBuf.tile[i];
					if (tl >= 0) setTileRgb(i, tl & 255, (tl >> 8) & 255, (tl >> 16) & 255);
					if (fxBuf.ch[i]) glyph(fxBuf.ch[i], glyphLayer.fxInk0 + fxBuf.ink[i], x, y, fxBuf.a[i]);
					continue;
				}
				if (a > 0.08) trail[i] = Math.max(trail[i], Math.min(1, a));
				let oa = 0;
				let okind = 0;
				let oshade = 0;
				let oflag = 0;
				if (ov && !(kjOn && kjMask[i])) {
					// (pads and flowers give way to the kanji's strokes)
					sampleAt(ov, fx, fy, fw);
					oa = S.a;
					if (oa > 0) {
						okind = Math.round(S.g / KIND_STEP);
						oshade = S.r;
						oflag = S.b;
					}
				}

				// ---- 1. floating decor above the fish (lily pads, flowers, cattails)
				// (a turtle swims at the surface, over the pads)
				if (oa > 0.42 && okind !== K_REED && !(a > 0.42 && turtles.length && fgG >= TURTLE_G - 8 && fgG < FROG_G - 3)) {
					decorTile(i, x, y, okind, oshade / 255, oa, oflag);
					continue;
				}
				if (a > 0.42) {
					// ---- 2. solid fish tile
					const rawIdx = Math.floor(fgG / SPECIES_STEP);
					const spIdx = clamp(rawIdx, 0, SPECIES_CODE.length - 1);
					const sp = SPECIES_CODE[spIdx];
					const shp = rawIdx === SPECIES_CODE.length ? TURTLE_SHAPE : SHAPES[sp];
					let tint: RGB;
					const variety =
						sp === "koi" ? KOI_VARIETIES[clamp(Math.round((fgG - spIdx * SPECIES_STEP - 8) / 3), 0, KOI_VARIETIES.length - 1)] : null;
					if (fgB > 225) tint = variety ? (KOI_FIN_TINT[variety] ?? KOI_FIN) : (shp.finTint ?? shp.tint);
					else if (variety) tint = fgB < 25 ? KOI_BASE[variety] : PATTERN_TINT[clamp(Math.round(fgB / 50) * 50, P_RED, P_GOLD)];
					else if (sp === "minnow" && fgB >= 175 && fgB <= 225)
						tint = kjFish; // a minnow holding a kanji stroke
					else if (shp.pattern && fgB >= 25) tint = shp.pattern[clamp(Math.round(fgB / 50) * 50, P_RED, P_GOLD)] ?? shp.tint;
					else tint = shp.tint;
					if (rawIdx === SPECIES_CODE.length) {
						// ---- a sea turtle: glyphs by part (amber scutes, dark seams, pale rim, spotted grey-green skin)
						const fin = fgB > 225;
						const flag = fin ? 255 : clamp(Math.round(fgB / 50) * 50, 0, P_GOLD);
						const sh2 = clamp(fr / 255, 0.15, 1) * (a < 0.7 ? 0.75 : 1);
						const l2 = 255 * Math.pow(sh2, 1.25);
						setTileRgb(i, l2 * tint[0], l2 * tint[1], l2 * tint[2]);
						const tg = fin
							? hash(i * 7 + Math.floor(slow)) < 0.3
								? "o"
								: "="
							: flag === P_GOLD
								? "@"
								: flag === P_BLACK
									? "#"
									: flag === P_RED
										? "="
										: flag === P_WHITE
											? "o"
											: "%";
						glyph(tg, flag === P_BLACK ? WHITE : BLACK, x, y, flag === P_BLACK ? 0.28 : 0.55);
						continue;
					}
					const shimmer = (hash(i * 31 + Math.floor(slow + hi * 3)) - 0.5) * 0.16;
					let shade = clamp(fr / 255 + shimmer, 0.12, 1);
					if (a < 0.7) shade *= 0.72; // soft edge cells are dimmer
					// koi scales are glossy: a flatter curve keeps their whites and reds bright
					const lum = 255 * Math.pow(shade, sp === "koi" ? 1.2 : sp === "kodama" ? 0.85 : 1.55);
					let tr = lum * tint[0];
					let tg = lum * tint[1];
					let tb = lum * tint[2];
					const roll = hash(i * 131 + Math.floor(tick * 0.35 + hi * 9));
					const set = shade > 0.8 ? dense : shade > 0.55 ? medium : light;
					const g = set[Math.floor(hash(i * 2654435 + tick + Math.floor(hi * 50)) * set.length)];
					const tileLum = (tr + tg + tb) / 3;
					if (roll < L.accentChance * 0.3) {
						// tinted tile
						const ac = hexToRgb(L.accentColors[Math.floor(hash(i + tick) * L.accentColors.length)]);
						tr = tr * 0.45 + ac[0] * 0.45;
						tg = tg * 0.45 + ac[1] * 0.45;
						tb = tb * 0.45 + ac[2] * 0.45;
						glyph(g, BLACK, x, y, 0.55);
					} else if (roll < L.accentChance) {
						glyph(g, glyphLayer.accentInk + Math.floor(hash(i * 7 + slow) * L.accentColors.length), x, y, 1);
					} else if (roll > 0.965) {
						glyph(g, WHITE, x, y, 0.96);
					} else if (tileLum < 55 || (variety === "karasu" && fgB < 25)) {
						// dark (black) tiles get a light glyph, so a black koi still reads on a black page
						glyph(g, WHITE, x, y, variety === "karasu" ? 0.34 + 0.3 * shade : 0.3);
					} else {
						glyph(g, BLACK, x, y, lum > 120 ? 0.64 : 0.45);
					}
					setTileRgb(i, tr, tg, tb);
					continue;
				}
				if (okind === K_REED && oa > 0.22) {
					// ---- 3. reed stem: a directional glyph, no tile
					glyph(REED_GLYPHS[clamp(Math.round((oshade - 10) / 50), 0, 4)], REED, x, y, (0.55 + oa * 0.4) * 0.95);
					continue;
				}
				if (oa > 0.12 && okind !== K_REED) {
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
					// ---- 5. fish edge: pick the glyph by which part of the cell is covered
					const pick = hash(i * 977 + Math.floor(tick * 0.5));
					let g = SUBCELL_GLYPHS[fMask];
					if (fgB > 225 && a < 0.3)
						g = pick < 0.3 ? "~" : g && fMask !== 15 ? g : edge[Math.floor(pick * edge.length)]; // wispy fin tips
					else if (fgB > 225 && pick < 0.45) g = "o";
					else if (!g || fMask === 15 || pick > 0.8) g = edge[Math.floor(pick * edge.length)];
					glyph(g, WHITE, x, y, ((110 + a * 120) / 255) * 0.85);
					continue;
				}
				if (kjOn && kjMask[i]) {
					// ---- kanji egg: faint ink of the kanji under the fish, so the character reads at a glance
					const cov = POPCOUNT4[kjMask[i]] / 4;
					const k2 = kjK * cov;
					setTileRgb(i, kjInk[0] * k2, kjInk[1] * k2, kjInk[2] * k2);
					continue;
				}
				if (ringA[i] > 0.05) {
					// ---- 5b. water ripple ring: a directional glyph along the ring (soft teal at medium / high)
					if (lvR) glyph(RING_GLYPHS[ringG[i]], RING_INK, x, y, Math.min(1, ringA[i]) * (lvR === 2 ? 0.6 : 0.46) * (0.3 + 0.7 * kf));
					else glyph(RING_GLYPHS[ringG[i]], RING_INK, x, y, Math.min(1, ringA[i]) * 0.5 * (0.2 + 0.8 * kf));
					continue;
				}
				if (un) {
					sampleAt(un, fx, fy, fw);
					const ua = S.a;
					if (ua > 0.1) {
						const uk = Math.round(S.g / KIND_STEP);
						if ((uk === K_ROCK || uk === K_MOSS) && ua > 0.42) {
							// ---- 6. pebbles and moss on the floor
							decorTile(i, x, y, uk, S.r / 255, ua, 0);
							continue;
						}
						if (uk === K_SEAWEED && ua > 0.15) {
							glyph(REED_GLYPHS[clamp(Math.round((S.r - 10) / 50), 0, 4)], SEAWEED, x, y, 0.3 + ua * 0.45);
							continue;
						}
						if (uk === K_CAUSTIC) {
							if (hash(i * 389 + Math.floor(t * 0.7 + hi * 5)) < 0.55)
								glyph(hi < 0.4 ? "~" : hi < 0.75 ? "-" : ".", CAUSTIC, x, y, (0.1 + ua * 0.22) * kf);
							continue;
						}
						if (uk === K_RIPPLE && ua > 0.18) {
							glyph(hi < 0.5 ? "~" : ".", RIPPLE, x, y, ua * 0.55 * kf);
							continue;
						}
					}
				}
				if (trail[i] > 0.12 && hi < 0.75) {
					// ---- 7. wake: small fading squares where a fish just passed
					mark(0, trail[i] * 0.4, x + cw / 2 - 1.5, y + ch / 2 - 1.5);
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
							glyph(k > 0.7 && hi < 0.35 ? "*" : k > 0.4 && hi < 0.6 ? "+" : "·", GLINT, x, y, (0.3 + 0.6 * k) * kf);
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
								glyph(tw > 0.93 && moon > 0.6 && hi < 0.3 ? "+" : "·", GLINT, x, y, (0.35 + 0.55 * moon * ((tw - 0.72) / 0.28)) * kf);
								continue;
							}
							const g = e > 0.85 && g2 < 0.1 ? "·" : e > 0.6 && g2 < 0.16 ? "⌒" : e < 0.25 ? "-" : "~";
							glyph(g, lit > 0.7 ? CREST_HI : CREST_INK, x, y, Math.min(0.9, 0.22 + e * 0.32 + moon * 0.38) * kf);
							continue;
						}
						const nd = nearDecor[i];
						if (nd > 0.06) {
							// caustics: light dancing on the floor close to the decor
							// a fine moving web: where the two bands cancel (bent by the long swell)
							const sh = clamp(Math.round(p0 * 2), -2, 2);
							const web = Math.abs(caT[c + 4 + sh] + caT[cols + 8 + r + 4 - sh] + 0.3 * p1);
							if (web < 0.06 + 0.2 * nd)
								glyph(
									web < 0.08 ? "·" : hi < 0.5 ? "." : ",",
									web < 0.1 ? CREST_HI : CAUSTIC_LT,
									x,
									y,
									(0.2 + 0.6 * nd) * (0.55 + 0.45 * tw) * kf,
								);
						}
						continue;
					}
					const fl = hash(i * 13 + Math.floor(t * 2.2 + hi * 7)); // slow twinkle
					if (sum > (hl ? 2.5 : 2.62) && fl < (hl ? 0.42 : 0.3)) {
						// where all three trains peak together: a glint
						glyph(hl ? (fl < 0.05 ? "*" : fl < 0.13 ? "+" : "·") : "·", GLINT, x, y, (hl ? 0.55 : 0.42) * kf);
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
						glyph(g, e > 0.65 ? CREST_HI : CREST_INK, x, y, ((hl ? 0.22 : 0.17) + e * (hl ? 0.3 : 0.22)) * kf);
						continue;
					}
					if (hl) {
						// caustics: faint flecks on the floor, bent by the long swell
						const sh = clamp(Math.round(p0 * 2), -2, 2);
						const cv = caT[c + 4 + sh] * caT[cols + 8 + r + 4 - sh] * 1.25 + 0.25 * p1 + 0.25;
						if (cv > 1.25 + (hi - 0.5) * 0.06) glyph(hi < 0.5 ? "." : ",", CAUSTIC_LT, x, y, (0.1 + (cv - 1.25) * 0.3) * kf);
					}
					continue;
				}
				if (shimmer) {
					// ---- 9. open water: the swell's crests as faint drifting ~ - . glyphs
					const hgt = wA[c] + wB[r] + wC[c + 2 * r] + wD[c - r + rows];
					const thr = shimmerThr + (hi - 0.5) * 0.7;
					if (hgt > thr) {
						const k = hgt - thr;
						glyph(k > 0.9 ? "~" : k > 0.45 ? "-" : ".", WATER_INK, x, y, shimmerA * Math.min(1, 0.45 + k * 0.6) * (0.2 + 0.8 * kf));
					}
				}
			}
		}

		glyphLayer.endCellPass();
		// --- bubbles on top, except where a tile already sits
		for (const b of bubbles) {
			const c = Math.floor(b.x / cw);
			const r = Math.floor(b.y / ch);
			if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
			if (occupied[r * cols + c]) continue;
			const k = b.age / b.life;
			const alpha = Math.min(1, b.age * 3) * (1 - k * k);
			glyph(k < 0.3 ? "." : k < 0.75 ? "o" : "O", BUBBLE, c * cw, r * ch, alpha * 0.85);
		}

		// --- splash droplets (high): flying specks, drawn above their landing point
		for (const d of drops) {
			const c = Math.floor(d.x / cw);
			const r = Math.floor((d.y - d.z * 0.7) / ch);
			if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
			glyph(d.z > 12 ? "·" : ".", DROP_INK, c * cw, r * ch, 0.55);
		}

		// --- dragonflies: a bright body and tail, flickering wings
		for (const d of dragonflies) {
			const c = Math.floor(d.x / cw);
			const r = Math.floor(d.y / ch);
			const hx = Math.cos(d.heading);
			const hy = Math.sin(d.heading);
			const dirGlyph = ["|", "/", "\\", "-"][strandCode(0, 0, hx, hy)];
			const put = (cc: number, rr: number, g: string, ink: number, al: number) => {
				if (cc >= 0 && rr >= 0 && cc < cols && rr < rows) glyph(g, ink, cc * cw, rr * ch, al);
			};
			put(c, r, "o", DRAGON, 1);
			for (let k = 1; k <= 2; k++)
				put(Math.round(c - (hx * k * ch) / cw), Math.round(r - hy * k), k === 1 ? "=" : dirGlyph, DRAGON, 0.9 - k * 0.15);
			const flap = Math.sin(d.phase * 20) > 0;
			const wx = Math.round((-hy * ch) / cw);
			const wy = Math.round(hx);
			put(c + wx, r + wy, flap ? "x" : "+", WING, 0.75);
			put(c - wx, r - wy, flap ? "x" : "+", WING, 0.75);
		}

		// --- flies: a buzzing speck
		for (const fl of flies) {
			const c = Math.floor(fl.x / cw);
			const r = Math.floor(fl.y / ch);
			if (c < 0 || r < 0 || c >= cols || r >= rows || occupied[r * cols + c]) continue;
			glyph(Math.sin(fl.phase * 40) > 0 ? "*" : "+", FLY_INK, c * cw, r * ch, 0.85);
		}

		// --- composite: background → tiles (one scaled blit) → gaps + grid → marks → glyphs
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalAlpha = 1;
		tctx.putImageData(tileImg, 0, 0);
		ctx.imageSmoothingEnabled = false;
		ctx.drawImage(tileCanvas, 0, 0, cols, rows, 0, 0, cols * cw * dpr, rows * ch * dpr);
		ctx.drawImage(gridLayer, 0, 0);
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		for (let k = 0; k < 2; k++) {
			for (let b = 1; b < MARK_BUCKETS; b++) {
				const list = marks[k * MARK_BUCKETS + b];
				if (!list.length) continue;
				const al = (b + 0.5) / MARK_BUCKETS;
				ctx.fillStyle = k === 0 ? `rgba(150,158,165,${al})` : `rgba(210,210,215,${al})`;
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
		if (captions) drawCaptions();
	};
	/** small captions for the easter eggs (canvas text, so the kanji use whatever CJK font the system has) */
	const drawCaptions = () => {
		const W = env.width();
		const kv = kegg.vis;
		const fv = egg.finVis > 0.01 && egg.finT >= 0;
		if (kv < 0.02 && !fv) return;
		ctx.save();
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.shadowColor = "rgba(0,0,0,0.95)";
		ctx.shadowBlur = 10;
		ctx.textBaseline = "alphabetic";
		const serif = `'Noto Serif JP', 'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif CJK JP', serif`;
		const mono = `'Geist Mono Variable', 'Geist Mono', ui-monospace, monospace`;
		const capMode = kanjiEgg.config()?.captions ?? "kanji";
		if (kv >= 0.02 && capMode) {
			const bl = kegg.blade;
			let x = kegg.x0 + kegg.size + 28;
			let align: CanvasTextAlign = "left";
			if (x > W - 300) {
				x = kegg.x0 - 28;
				align = "right";
			}
			const y = kegg.y0 + kegg.size * 2 - 40;
			const c = bl.ink;
			ctx.textAlign = align;
			ctx.globalAlpha = kv;
			ctx.fillStyle = `rgb(${Math.min(255, c[0] * 0.6 + 110)},${Math.min(255, c[1] * 0.6 + 110)},${Math.min(255, c[2] * 0.6 + 110)})`;
			ctx.font = `600 22px ${serif}`;
			if (capMode === "full") {
				ctx.fillText(`${bl.kanji} · ${bl.name}`, x, y);
				ctx.globalAlpha = kv * 0.62;
				ctx.fillStyle = "rgb(220,224,230)";
				ctx.font = `400 11.5px ${mono}`;
				ctx.fillText(bl.note, x, y + 20);
			} else ctx.fillText(bl.kanji, x, y);
		}
		ctx.restore();
	};

	const resize = (W: number, H: number): void => {
		dpr = Math.min(window.devicePixelRatio || 1, 2);
		canvas.width = Math.round(W * dpr);
		canvas.height = Math.round(H * dpr);
		cols = Math.ceil(W / cellWidth);
		rows = Math.ceil(H / cellHeight);
		for (const f of [field, ghostField, underField, overField, birdField]) {
			f.width = cols * SUB;
			f.height = rows * SUB;
		}
		tileCanvas.width = cols;
		tileCanvas.height = rows;
		tileImg = new ImageData(cols, rows);
		occupied = new Uint8Array(cols * rows);
		trail = new Float32Array(cols * rows);
		glyphLayer.resize(canvas.width, canvas.height, cols * rows);
		// grid: a 1px gap in the background colour between tiles, then the faint grid line on top
		gridLayer.width = canvas.width;
		gridLayer.height = canvas.height;
		const g = gridLayer.getContext("2d")!;
		g.setTransform(dpr, 0, 0, dpr, 0, 0);
		g.clearRect(0, 0, W, H);
		g.fillStyle = live.current.background;
		for (let c = 0; c <= cols; c++) g.fillRect(c * cellWidth, 0, 1, H);
		for (let rr = 0; rr <= rows; rr++) g.fillRect(0, rr * cellHeight, W, 1);
		g.fillStyle = live.current.gridColor;
		const lw = 1 / dpr;
		for (let c = 0; c <= cols; c++) g.fillRect(c * cellWidth, 0, lw, H);
		for (let rr = 0; rr <= rows; rr++) g.fillRect(0, rr * cellHeight, W, lw);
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
