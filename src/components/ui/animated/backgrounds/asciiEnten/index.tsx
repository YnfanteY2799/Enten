import { useEffect, useRef } from "react";
import {
	BIRD_TINT,
	B_BEAK,
	B_BODY,
	B_FACE,
	B_HEAD,
	B_PRIMARY,
	B_SHADOW,
	B_TAIL,
	B_TAILBAR,
	B_WING,
	B_WINGBAR,
	birdPart,
	drawBird,
} from "@/components/ui/animated/backgrounds/asciiEnten/utils/bird.ts";
import type { Bird } from "@/components/ui/animated/backgrounds/asciiEnten/utils/bird.ts";
import {
	DECOR_GLYPHS,
	DECOR_TINT,
	KIND_STEP,
	K_CATTAIL,
	K_CAUSTIC,
	K_CENTER,
	K_LILY,
	K_MOSS,
	K_PETAL,
	K_REED,
	K_RIPPLE,
	K_ROCK,
	K_SEAWEED,
	REED_GLYPHS,
	RING_GLYPHS,
	SUBCELL_GLYPHS,
	WAVE_TRAINS,
	petalTint,
} from "@/components/ui/animated/backgrounds/asciiEnten/utils/decorConsts.ts";
import { FIN_SWORD_AT, FIN_SWORD_REVEAL, FIN_TINT, FIN_WORDS, POPCOUNT4 } from "@/components/ui/animated/backgrounds/asciiEnten/utils/finale.ts";
import { BF_BODY, BF_MAX, drawFish } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fishDraw.ts";
import {
	bodyUpdate,
	makeFish,
	pickWaypoint,
	placement,
	startle,
	stepFish,
} from "@/components/ui/animated/backgrounds/asciiEnten/utils/fishSim.ts";
import type { Fish, Obstacle, School, World } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fishTypes.ts";
import {
	FROG_G,
	FROG_GLYPHS,
	FROG_LOOK,
	FROG_PAINT,
	FROG_SPRITES,
	FROG_TONGUE_TINT,
	drawFrogTongue,
	frogMouth,
} from "@/components/ui/animated/backgrounds/asciiEnten/utils/frogs.ts";
import type { Frog, FrogKind } from "@/components/ui/animated/backgrounds/asciiEnten/utils/frogs.ts";
import { clamp, hash, hexToRgb, lerp, mulberry32, smoothstep, wrapAngle } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import { drawOver, drawUnder, layoutPond, resolveDecor, strandCode, swell } from "@/components/ui/animated/backgrounds/asciiEnten/utils/pond.ts";
import { EMPTY_POND } from "@/components/ui/animated/backgrounds/asciiEnten/utils/pondTypes.ts";
import type { Bubble, DecorConfig, Lily, Petal, Pond, Ring, Ripple } from "@/components/ui/animated/backgrounds/asciiEnten/utils/pondTypes.ts";
import {
	DEFAULT_ACCENTS,
	DEFAULT_ENTEN_KOI,
	DEFAULT_GLYPHS,
	DEFAULT_SAFE,
	SPECIES_PRESETS,
	VARIANT_PRESETS,
} from "@/components/ui/animated/backgrounds/asciiEnten/utils/presets.ts";
import {
	KOI_BASE,
	KOI_FIN,
	KOI_FIN_TINT,
	KOI_VARIETIES,
	NEW_SPECIES,
	PATTERN_TINT,
	P_BLACK,
	P_GOLD,
	P_RED,
	P_WHITE,
	SHAPES,
	SPECIES_CODE,
	SPECIES_STEP,
	isShark,
} from "@/components/ui/animated/backgrounds/asciiEnten/utils/species.ts";
import { TURTLE_G, TURTLE_SHAPE, drawTurtle } from "@/components/ui/animated/backgrounds/asciiEnten/utils/turtle.ts";
import type { Turtle } from "@/components/ui/animated/backgrounds/asciiEnten/utils/turtle.ts";
import type {
	AsciiSharksProps,
	EasterEggEvent,
	FishSpecies,
	KanjiEggOptions,
	KoiVariety,
	RGB,
	SafeArea,
	WaterConfig,
	WaterSnapshot,
} from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";
import {
	BLADES,
	FX_CHARS,
	FX_INKS,
	ROKUHIRA,
	clearFx,
	entenSword,
	inkCells,
	kanjiTargets,
	makeFxBuf,
	paintBorder,
	resolveBlades,
} from "@/components/ui/animated/backgrounds/eggs.ts";
import type { Blade, SwordLayout } from "@/components/ui/animated/backgrounds/eggs.ts";

/** Samples per cell along each axis in the offscreen fields. */
const SUB = 2;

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
export function AsciiSharks({
	variant = "small",
	sharkCount,
	koiCount,
	schoolCount,
	schoolSize,
	speciesCounts,
	ghostCount,
	entenRadius,
	entenSpeed = 62,
	entenDirection = "cw",
	entenKoi = DEFAULT_ENTEN_KOI,
	appearOnIdle = false,
	easterEgg = true,
	kanjiEgg,
	onEasterEgg,
	water = "calm",
	decorations = false,
	safeArea = DEFAULT_SAFE,
	cellWidth = 9,
	cellHeight = 14,
	speed = 1,
	minLength = 320,
	maxLength = 520,
	species = ["hammerhead", "hammerhead", "reef", "leopard", "reef"],
	glyphs = DEFAULT_GLYPHS,
	accentColors = DEFAULT_ACCENTS,
	accentChance = 0.06,
	depth = true,
	gridColor = "rgba(255,255,255,0.055)",
	background = "#000",
	interactive = false,
	paused = false,
	waterIntensity = "low",
	transitions = true,
	seed = 7,
	className,
	style,
}: AsciiSharksProps) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const preset = VARIANT_PRESETS[variant] ?? VARIANT_PRESETS.small;
	const enten = variant === "enten";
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
	};
	const countsKey = JSON.stringify(counts);
	const decor = resolveDecor(decorations);
	const decorKey = JSON.stringify({ decor, safe: safeArea, ring: enten ? (entenRadius ?? null) : false });
	// live-tunable values are read through a ref so prop changes don't restart the sim
	const liveValues = {
		speed,
		paused,
		interactive,
		glyphs,
		accentColors,
		accentChance,
		gridColor,
		background,
		depth,
		entenSpeed,
		entenDirection,
		entenRadius,
		appearOnIdle,
		easterEgg,
		kanjiEgg,
		onEasterEgg,
		variant,
		water,
		waterIntensity,
		transitions,
	};
	const live = useRef(liveValues);
	live.current = liveValues;
	const speciesKey = species.join(",");
	// the fish survive decoration toggles; only counts / sizes / seed rebuild them
	const simRef = useRef<{ key: string; fish: Fish[]; ghosts: Fish[]; schools: Map<number, School>; t: number; ring: number } | null>(null);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		// opaque canvas: the tile blit paints every pixel, so no separate background clear is needed
		const ctx = canvas.getContext("2d", { alpha: false });
		if (!ctx) return;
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
		const atlas = document.createElement("canvas");
		const glyphLayer = document.createElement("canvas");
		const lctx = glyphLayer.getContext("2d")!;

		const rand = mulberry32(seed);
		const C = JSON.parse(countsKey) as typeof counts;
		const { decor: D, safe } = JSON.parse(decorKey) as { decor: DecorConfig; safe: SafeArea };
		const hasDecor = D.level > 0;
		const sharkSpecies = speciesKey.split(",") as FishSpecies[];
		const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
		const simKey = `${countsKey}|${speciesKey}|${minLength}|${maxLength}|${seed}`;

		let W = 0;
		let H = 0;
		let dpr = 1;
		let cols = 0;
		let rows = 0;
		let trail = new Float32Array(0);
		let tileImg = new ImageData(1, 1);
		let occupied = new Uint8Array(0);
		let bgKey = "";
		let bgPacked = 0;
		/** Any CSS colour → an opaque RGBA pixel packed for a Uint32Array view of ImageData. */
		const packColor = (css: string) => {
			const c = document.createElement("canvas");
			c.width = c.height = 1;
			const x = c.getContext("2d", { willReadFrequently: true })!;
			x.fillStyle = "#000";
			x.fillRect(0, 0, 1, 1);
			x.fillStyle = css;
			x.fillRect(0, 0, 1, 1);
			const d = new Uint8ClampedArray(4);
			d.set(x.getImageData(0, 0, 1, 1).data);
			d[3] = 255;
			return new Uint32Array(d.buffer)[0];
		};
		let fish: Fish[] = [];
		let ghosts: Fish[] = [];
		let pond: Pond = EMPTY_POND;
		const petals: Petal[] = [];
		let petalClock = 2;
		interface Dragonfly {
			x: number;
			y: number;
			tx: number;
			ty: number;
			heading: number;
			rest: number;
			phase: number;
		}
		const dragonflies: Dragonfly[] = [];
		const current = { x: 0, y: 0 };
		const events: { x: number; y: number }[] = [];
		const bubbles: Bubble[] = [];
		const ripples: Ripple[] = [];
		let groupSeq = 0;
		// ------------------------------------------------ water surface
		interface Wave {
			x: number;
			y: number;
			age: number;
			life: number;
			speed: number;
			amp: number;
		}
		const waves: Wave[] = [];
		/** water intensity as a number: 0 low, 1 medium, 2 high */
		/** during a water crossfade the outgoing look is rendered once more per frame with these settings */
		let waterOld: WaterSnapshot | null = null;
		const waterLevelN = () => {
			const v = (waterOld ?? live.current).waterIntensity;
			return v === "high" ? 2 : v === "medium" ? 1 : 0;
		};
		const waterConfig = () => {
			const v = (waterOld ?? live.current).water;
			if (!v || v === "none") return null;
			const o: WaterConfig = typeof v === "object" ? v : { level: v === "lively" ? "lively" : "calm" };
			const lively = o.level === "lively";
			return { lively, shimmer: o.shimmer ?? true, ripples: o.ripples ?? true, pointer: o.pointer ?? (lively || waterLevelN() > 0) };
		};
		/** a ripple ring on the surface (amp ~0.3 faint .. 1 strong) */
		const addWave = (x: number, y: number, amp: number, speed = 36, life = 2.2) => {
			const wc = waterConfig();
			if (!wc || !wc.ripples || reduceMotion.matches) return;
			if (x < -40 || y < -40 || x > W + 40 || y > H + 40) return;
			const lv = waterLevelN();
			if (waves.length >= (lv ? 20 : 48)) waves.shift();
			// medium / high: soft rings that fade sooner; the simulated surface only gets a small dip (gentle refraction)
			waves.push({
				x,
				y,
				age: 0,
				life: life * (wc.lively ? 1.15 : 1),
				speed: speed * (lv ? 1.1 : 1),
				amp: Math.min(1, amp * (wc.lively ? 1.15 : 0.85)),
			});
			if (lv) splash(x, y, amp * (lv === 2 ? 1.1 : 0.8) * (wc.lively ? 1.1 : 1), 10 + amp * 6);
		};
		// ---- wave simulation (waterIntensity medium / high): a small damped 2-D wave equation, used only for gentle refraction
		let simCols = 0;
		let simRows = 0;
		let hCur = new Float32Array(0);
		let hPrev = new Float32Array(0);
		let simAcc = 0;
		const simEnsure = () => {
			if (simCols === cols && simRows === rows) return;
			simCols = cols;
			simRows = rows;
			hCur = new Float32Array(cols * rows);
			hPrev = new Float32Array(cols * rows);
		};
		/** push the surface down in a soft disc (a drop, a fin stroke); the ring grows from it */
		const splash = (x: number, y: number, amp: number, radius: number) => {
			if (!simCols) return;
			const c0 = x / cellWidth;
			const r0 = y / cellHeight;
			const rc = radius / cellWidth;
			const rr = radius / cellHeight;
			const ca = Math.max(1, Math.floor(c0 - rc));
			const cb = Math.min(simCols - 2, Math.ceil(c0 + rc));
			const ra = Math.max(1, Math.floor(r0 - rr));
			const rb = Math.min(simRows - 2, Math.ceil(r0 + rr));
			for (let r = ra; r <= rb; r++)
				for (let c = ca; c <= cb; c++) {
					const dx = (c + 0.5 - c0) / rc;
					const dy = (r + 0.5 - r0) / rr;
					const d2 = dx * dx + dy * dy;
					if (d2 < 1) {
						// displace both buffers: a dip at rest, which then rings outward (no huge initial velocity)
						const v = amp * (1 - d2) * (1 - d2);
						hCur[r * simCols + c] -= v;
						hPrev[r * simCols + c] -= v;
					}
				}
		};
		/** advance the surface at a fixed 60 Hz (at most 3 steps a frame) */
		const simStep = (dt: number, lv: number, lively: boolean) => {
			simEnsure();
			simAcc = Math.min(simAcc + dt, 3 / 60);
			const speed = (lv === 2 ? 150 : 120) * (lively ? 1.1 : 1);
			const kx = (speed / 60 / cellWidth) ** 2;
			const ky = (speed / 60 / cellHeight) ** 2;
			const damp = lv === 2 ? 0.986 : 0.983;
			const C = simCols;
			while (simAcc >= 1 / 60) {
				simAcc -= 1 / 60;
				for (let r = 1; r < simRows - 1; r++) {
					let i = r * C + 1;
					for (let c = 1; c < C - 1; c++, i++) {
						const h = hCur[i];
						hPrev[i] = (2 * h - hPrev[i] + kx * (hCur[i - 1] + hCur[i + 1] - 2 * h) + ky * (hCur[i - C] + hCur[i + C] - 2 * h)) * damp;
					}
				}
				// soft reflection at the edges: the border follows its neighbour, a little weaker
				for (let c = 0; c < C; c++) {
					hPrev[c] = hPrev[C + c] * 0.55;
					hPrev[(simRows - 1) * C + c] = hPrev[(simRows - 2) * C + c] * 0.55;
				}
				for (let r = 0; r < simRows; r++) {
					hPrev[r * C] = hPrev[r * C + 1] * 0.55;
					hPrev[r * C + C - 1] = hPrev[r * C + C - 2] * 0.55;
				}
				const tmp = hPrev;
				hPrev = hCur;
				hCur = tmp;
			}
		};
		/** high: splash droplets thrown from a click */
		interface Drop {
			x: number;
			y: number;
			vx: number;
			vy: number;
			z: number;
			vz: number;
		}
		const drops: Drop[] = [];
		/** pad sway (px) and swell speed for the current water level */
		const swayOf = () => {
			const wc = waterConfig();
			const k = 1 + waterLevelN() * 0.5;
			return wc ? (wc.lively ? [3 * k, 1.6] : [1.4 * k, 1]) : [0, 1];
		};
		/** a point `dist` px back along a fish's path (its tail, for ripples) */
		const pathPoint = (f: Fish, dist: number) => {
			const p = f.path;
			let acc = 0;
			for (let k = p.length - 2; k >= 2; k -= 2) {
				acc += Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]);
				if (acc >= dist) return [p[k - 2], p[k - 1]] as const;
			}
			return [p[0], p[1]] as const;
		};

		// ------------------------------------------------ idle frogs
		const frogs: Frog[] = [];
		let frogSeq = 1;
		let frogSites: { x: number; y: number; lily: Lily | null }[] = [];
		let frogClock = 0;
		let lastActive = performance.now();
		interface Fly {
			x: number;
			y: number;
			frog: Frog | null;
			age: number;
			life: number;
			theta: number;
			phase: number;
		}
		const flies: Fly[] = [];
		let flyClock = 3;
		const idleConfig = () => {
			const v = live.current.appearOnIdle;
			if (!v) return null;
			const o = typeof v === "object" ? v : {};
			// richer ponds get more frogs, unless maxFrogs says otherwise
			const byLevel = [0, 2, 4, 6][pond.level] ?? 6;
			return { delayMs: Math.max(0, o.delayMs ?? 8000), maxFrogs: clamp(Math.round(o.maxFrogs ?? byLevel), 0, 12) };
		};
		/** where a frog sits on its site right now (lily pads bob and sway with the swell) */
		const sitePos = (k: number) => {
			const st = frogSites[k];
			const l = st.lily;
			if (!l) return [st.x, st.y] as const;
			const [sway, mul] = swayOf();
			const sw = sway ? swell(l.x, l.y, t, mul) * 0.5 * sway : 0;
			return [st.x + Math.sin(t * 0.35 + l.phase) * 2.5 + sw, st.y + Math.cos(t * 0.27 + l.phase) * 2 + sw * 0.6] as const;
		};
		const freeSites = (exclude?: Frog) => {
			// a spot is free when no other frog sits on it or close enough to touch (bullfrogs need more room)
			const others = frogs.filter((f) => f !== exclude && f.state !== "out");
			const out: number[] = [];
			for (let k = 0; k < frogSites.length; k++) {
				const p = frogSites[k];
				if (others.every((f) => f.site !== k && Math.hypot(frogSites[f.site].x - p.x, frogSites[f.site].y - p.y) > 40 * (f.size + 1.25)))
					out.push(k);
			}
			return out;
		};
		const startHop = (f: Frog, toX: number, toY: number, dur: number) => {
			f.fromX = f.x;
			f.fromY = f.y;
			f.toX = toX;
			f.toY = toY;
			f.u = 0;
			f.dur = dur;
			f.heading = f.face = Math.atan2(toY - f.y, toX - f.x);
			f.tongue = null;
		};
		const span = (r: [number, number]) => lerp(r[0], r[1], rand());
		/** which kind of frog suits a spot on this pond */
		const frogKindFor = (site: number): FrogKind => {
			const st = frogSites[site];
			const lvl = pond.level;
			if (!st.lily) return lvl >= 2 && rand() < 0.75 ? "toad" : "green";
			if (lvl >= 3 && st.lily.r >= 24 && frogs.filter((f) => f.kind === "bull" && f.state !== "out").length < 2 && rand() < 0.45) return "bull";
			if (lvl >= 2 && rand() < (lvl >= 3 ? 0.35 : 0.4)) return "tree";
			return "green";
		};
		const spawnFrog = () => {
			const free = freeSites();
			if (!free.length) return;
			// bare pads and rocks first: a frog sitting in a flower is hard to see
			const bare = free.filter((k) => !frogSites[k].lily?.flower);
			const pool = bare.length && rand() < 0.8 ? bare : free;
			const site = pool[Math.floor(rand() * pool.length)];
			const [sx, sy] = sitePos(site);
			const kind = frogKindFor(site);
			const look = FROG_LOOK[kind];
			// hop in out of the water, from the side facing away from the middle of the page
			const a = Math.atan2(sy - H * 0.46, sx - W / 2) + (rand() - 0.5) * 1.4;
			const d = (kind === "toad" ? 45 : 60) + rand() * 30;
			const f: Frog = {
				kind,
				site,
				x: sx + Math.cos(a) * d,
				y: sy + Math.sin(a) * d,
				heading: 0,
				face: 0,
				state: "in",
				fromX: 0,
				fromY: 0,
				toX: sx,
				toY: sy,
				u: 0,
				dur: kind === "toad" ? 1 : 0.8,
				wait: 0,
				alpha: 0,
				blink: 1 + rand() * 3,
				blinkLeft: 0,
				croak: 1.5 + rand() * 4,
				croakT: -1,
				hopIn: look.hop[0] * 0.3 + rand() * 4,
				size: span(look.size),
				tongue: null,
				tongueCd: 0,
				id: frogSeq++,
				glow: 1,
			};
			startHop(f, sx, sy, f.dur);
			addWave(f.x, f.y, 0.55, 30, 1.8); // it leaves the water
			frogs.push(f);
		};
		const leaveFrog = (f: Frog, delay: number) => {
			f.state = "out";
			f.wait = delay;
			f.tongue = null;
			// hop away from the cursor if there is one, else back into the water away from the middle
			const ax = pointer.active ? f.x - pointer.x : f.x - W / 2;
			const ay = pointer.active ? f.y - pointer.y : f.y - H * 0.46;
			const a = Math.atan2(ay, ax) + (rand() - 0.5) * 0.8;
			f.toX = f.x + Math.cos(a) * 85;
			f.toY = f.y + Math.sin(a) * 85;
		};
		const mouth = frogMouth;
		const stepFrogs = (dt: number) => {
			const cfg = idleConfig();
			const can = !!cfg && cfg.maxFrogs > 0 && pond.level > 0 && frogSites.length > 0;
			const idle = can && performance.now() - lastActive >= cfg!.delayMs;
			if (idle) {
				frogClock -= dt;
				const present = frogs.filter((f) => f.state !== "out").length;
				if (frogClock <= 0 && present < Math.min(cfg!.maxFrogs, frogSites.length)) {
					spawnFrog();
					frogClock = (1.5 + rand() * 2.5) / (pond.level >= 3 ? 1.4 : 1);
				}
			} else {
				frogClock = 0.4;
				for (const f of frogs) if (f.state !== "out") leaveFrog(f, rand() * 0.45);
			}

			// full pond: now and then a fly buzzes over to a sitting frog
			const sitting = frogs.filter((f) => f.state === "sit");
			if (idle && pond.level >= 3) {
				flyClock -= dt;
				if (flyClock <= 0 && sitting.length && flies.length < 2) {
					flyClock = 3 + rand() * 4;
					const fr = sitting[Math.floor(rand() * sitting.length)];
					const a = rand() * Math.PI * 2;
					flies.push({
						x: fr.x + Math.cos(a) * 170,
						y: fr.y + Math.sin(a) * 170,
						frog: fr,
						age: 0,
						life: 7 + rand() * 3,
						theta: a,
						phase: rand() * 10,
					});
				}
			}
			for (let k = flies.length - 1; k >= 0; k--) {
				const fl = flies[k];
				fl.age += dt;
				fl.phase += dt;
				const fr = fl.frog && frogs.includes(fl.frog) && fl.frog.state === "sit" ? fl.frog : null;
				if (!fr || fl.age > fl.life || !idle) {
					// nobody to buzz around: fly off
					fl.frog = null;
					fl.x += Math.cos(fl.theta) * 160 * dt;
					fl.y += Math.sin(fl.theta) * 160 * dt - 30 * dt;
					if (fl.age > fl.life + 3 || fl.x < -20 || fl.y < -20 || fl.x > W + 20 || fl.y > H + 20) flies.splice(k, 1);
					continue;
				}
				// erratic loops around the frog's head, closing in
				fl.theta += dt * (1.8 + Math.sin(fl.phase * 3.1));
				const rr = Math.max(42, 120 - fl.age * 35) * fr.size + Math.sin(fl.phase * 7) * 10;
				const tx = fr.x + Math.cos(fl.theta) * rr;
				const ty = fr.y + Math.sin(fl.theta) * rr * 0.8;
				fl.x += (tx - fl.x) * Math.min(1, dt * 4) + Math.sin(fl.phase * 23) * 30 * dt;
				fl.y += (ty - fl.y) * Math.min(1, dt * 4) + Math.cos(fl.phase * 19) * 30 * dt;
			}

			for (let k = frogs.length - 1; k >= 0; k--) {
				const f = frogs[k];
				const look = FROG_LOOK[f.kind];
				if (f.state === "out") {
					if (f.wait > 0) {
						f.wait -= dt;
						if (f.wait <= 0) startHop(f, f.toX, f.toY, 0.55);
						continue;
					}
				}
				if (f.state === "in" || f.state === "hop" || (f.state === "out" && f.wait <= 0)) {
					f.u = Math.min(1, f.u + dt / f.dur);
					const e = f.u < 0.5 ? 2 * f.u * f.u : 1 - Math.pow(-2 * f.u + 2, 2) / 2;
					// a moving pad drags its landing spot along
					const [tx, ty] = f.state === "out" ? [f.toX, f.toY] : sitePos(f.site);
					f.x = lerp(f.fromX, tx, e);
					f.y = lerp(f.fromY, ty, e);
					if (f.state === "in") f.alpha = Math.min(1, f.u * 1.8);
					if (f.state === "out") f.alpha = 1 - smoothstep(0.25, 1, f.u);
					if (f.u >= 1) {
						if (f.state === "out") {
							addWave(f.x, f.y, 0.7, 34, 2); // plop
							frogs.splice(k, 1);
							continue;
						}
						if (f.state === "hop") addWave(f.x, f.y + 10, 0.32, 26, 1.4); // a soft landing ring
						f.state = "sit";
						f.alpha = 1;
					}
					continue;
				}
				// sitting: follow the pad, blink, croak, now and then hop to another pad
				[f.x, f.y] = sitePos(f.site);
				f.glow = Math.max(0, f.glow - dt / 2.6);
				f.heading += wrapAngle(f.face - f.heading) * Math.min(1, dt * 7);
				f.blink -= dt;
				if (f.blinkLeft > 0) f.blinkLeft -= dt;
				if (f.blink <= 0) {
					f.blinkLeft = 0.14;
					f.blink = rand() < 0.2 ? 0.3 : (f.kind === "tree" ? 1.5 : 2) + rand() * 4.5; // sometimes a double blink
				}
				// the tongue: out to where the fly was, back in; a fly still near the tip is caught
				if (f.tongue) {
					f.tongue.u += dt / 0.34;
					if (!f.tongue.done && f.tongue.u >= 0.5) {
						f.tongue.done = true;
						const tg = f.tongue;
						const fi = flies.findIndex((q) => Math.hypot(q.x - tg.tx, q.y - tg.ty) < 26);
						if (fi >= 0) {
							flies.splice(fi, 1);
							f.blinkLeft = 0.3; // a satisfied gulp
						}
						// a dragonfly is too quick: it darts away
						for (const d of dragonflies) {
							if (Math.hypot(d.x - tg.tx, d.y - tg.ty) < 40) {
								d.rest = 0;
								d.tx = clamp(d.x + (d.x - f.x) * 4, 30, W - 30);
								d.ty = clamp(d.y + (d.y - f.y) * 4, 30, H - 30);
							}
						}
					}
					if (f.tongue.u >= 1) {
						f.tongue = null;
						f.tongueCd = 1.1 + rand() * 1.4;
					}
					continue;
				}
				const [mx, my] = mouth(f);
				f.tongueCd -= dt;
				const fly = flies.find((q) => q.frog === f && q.age > 1.4 && Math.hypot(q.x - mx, q.y - my) < 85 * f.size);
				if (fly) {
					// turn to the fly, then flick
					f.face = Math.atan2(fly.y - f.y, fly.x - f.x);
					if (f.tongueCd <= 0 && Math.abs(wrapAngle(f.face - f.heading)) < 0.25 && rand() < dt * 4)
						f.tongue = { tx: fly.x, ty: fly.y, u: 0, done: false };
					continue;
				}
				if (pond.level >= 2 && f.kind !== "tree") {
					// a resting dragonfly close by is tempting (it always gets away)
					const d = dragonflies.find((q) => q.rest > 0 && Math.hypot(q.x - mx, q.y - my) < 95 * f.size);
					if (d && f.tongueCd <= 0 && rand() < dt * 0.5) {
						f.face = Math.atan2(d.y - f.y, d.x - f.x);
						f.heading = f.face;
						f.tongue = { tx: d.x, ty: d.y, u: 0, done: false };
						continue;
					}
				}
				if (f.croakT >= 0) {
					f.croakT += dt;
					if (f.croakT > 1.3) f.croakT = -1;
				} else {
					f.croak -= dt;
					if (f.croak <= 0) {
						f.croakT = 0;
						f.croak = span(look.croak);
						if (D.ripples && ripples.length < 24) ripples.push({ x: mx, y: my, r0: 4, age: 1.2 });
						if (f.kind === "bull") addWave(mx, my, 0.5, 28, 1.8); // a deep croak shakes the water
					}
				}
				f.hopIn -= dt;
				if (f.hopIn <= 0 && f.croakT < 0) {
					f.hopIn = span(look.hop);
					const reach = f.kind === "toad" ? 260 : f.kind === "tree" ? 560 : 520;
					const near = freeSites(f).filter((q) => {
						if (f.kind === "bull" && !frogSites[q].lily) return false;
						const [qx, qy] = sitePos(q);
						const d = Math.hypot(qx - f.x, qy - f.y);
						return d > 30 && d < reach;
					});
					if (near.length && rand() < (f.kind === "tree" ? 0.9 : 0.75)) {
						const q = near[Math.floor(rand() * near.length)];
						const [qx, qy] = sitePos(q);
						f.site = q;
						f.state = "hop";
						const dist = Math.hypot(qx - f.x, qy - f.y);
						startHop(f, qx, qy, (f.kind === "toad" ? 0.7 : 0.45) + dist / (f.kind === "tree" ? 800 : 650));
						// a long hop over open water lands with a splash on the way
						if (dist > 160) addWave((f.x + qx) / 2, (f.y + qy) / 2, 0.4, 30, 1.6);
					} else f.face += (rand() - 0.5) * 1.6; // shuffle round on the spot
				}
			}
		};
		const pointer = { x: 0, y: 0, vx: 0, vy: 0, t: 0, active: false };
		const schools = new Map<number, School>();
		let obstacles: Obstacle[] = [];

		// ------------------------------------------------ Enten orbit
		const orbitGeom = () => {
			const r = live.current.entenRadius;
			const cx = W / 2;
			const cy = H * 0.46;
			if (typeof r === "number") return { cx, cy, rx: r, ry: r };
			if (r && typeof r === "object") return { cx, cy, rx: r.x, ry: r.y };
			// default: one circle around the centred heading + composer, like a koi ring
			const rr = Math.max(130, Math.min(W * 0.4, H * 0.36));
			return { cx, cy, rx: rr, ry: rr };
		};
		const entenCount = () => clamp(C.entenKoi?.length ?? 3, 1, 6);
		/** whole fish (body + streamers): the tail nearly reaches the next koi's head */
		const entenLength = () => {
			const g = orbitGeom();
			return clamp((((Math.PI * 2 * (g.rx + g.ry)) / 2 / entenCount()) * 0.8) / BF_MAX, 160, 760);
		};

		// ------------------------------------------------ spawning
		const randomLength = (sp: FishSpecies, ghost: boolean) =>
			sp === "koi"
				? 150 + rand() * 70
				: sp === "minnow"
					? 80 + rand() * 35
					: sp === "kodama"
						? 72 + rand() * 26
						: sp === "saury"
							? 120 + rand() * 30
							: sp === "tuna"
								? 270 + rand() * 80
								: sp === "mackerel"
									? 115 + rand() * 30
									: sp === "cod"
										? 175 + rand() * 50
										: (ghost ? 0.85 : 1) * C.sharkScale * lerp(minLength, maxLength, rand());

		/** Spawn a solo fish or a whole school; returns every new fish. */
		const spawn = (sp: FishSpecies, ghost: boolean, inside: boolean, size = 1): Fish[] => {
			const len = randomLength(sp, ghost);
			let pl = placement(rand, W, H, len * 0.6, inside);
			if (inside && !ghost) {
				// spread initial positions out so the first frame isn't a pile-up
				let bestD = -1;
				for (let k = 0; k < 10; k++) {
					const c = placement(rand, W, H, 0, true);
					const d = Math.min(1e9, ...fish.map((o) => Math.hypot(o.x - c.x, o.y - c.y)));
					if (d > bestD) {
						bestD = d;
						pl = c;
					}
				}
			}
			const first = makeFish(rand, sp, len, pl.x, pl.y, pl.heading, ghost);
			if (size <= 1) return [first];
			// a school: a loose cluster sharing a goal, steered by boids rules
			const id = groupSeq++;
			const wp = pickWaypoint(pl, rand, W, H, fish);
			schools.set(id, {
				id,
				tx: wp.x,
				ty: wp.y,
				retargetIn: 5 + rand() * 4,
				exiting: false,
				calm: 4 + rand() * 6,
				cx: pl.x,
				cy: pl.y,
				hx: 0,
				hy: 0,
				n: size,
			});
			const out = [first];
			first.group = id;
			for (let k = 1; k < size; k++) {
				const fl = len * (0.85 + rand() * 0.3);
				const back = len * (0.5 + rand() * 1.6);
				const side = (rand() - 0.5) * len * 2.2;
				const cx = Math.cos(pl.heading);
				const cy = Math.sin(pl.heading);
				const f = makeFish(rand, sp, fl, pl.x - cx * back - cy * side, pl.y - cy * back + cx * side, pl.heading + (rand() - 0.5) * 0.3, ghost);
				f.group = id;
				f.depthBase = first.depthBase + (rand() - 0.5) * 0.1;
				out.push(f);
			}
			return out;
		};

		/** Point on the orbit for koi i at angle a: the ring breathes very slightly, each koi drifts a hair in and out. */
		const orbitPoint = (g: ReturnType<typeof orbitGeom>, a: number, i: number, tt: number) => {
			const k = (1 + 0.012 * Math.sin(tt * 0.19)) * (1 + 0.018 * Math.sin(tt * 0.31 + i * 2.1 + a * 0.5));
			return [g.cx + Math.cos(a) * g.rx * k, g.cy + Math.sin(a) * g.ry * k] as const;
		};
		/** formation angle of the ring (all koi share it, so the spacing stays even) */
		let ringAngle = 0;
		const entenSlot = (o: NonNullable<Fish["orbit"]>, tt: number) => {
			const dir = live.current.entenDirection === "ccw" ? -1 : 1;
			// each koi surges and eases a little around its slot (±2°), never leaving it
			return ringAngle + dir * o.frac * Math.PI * 2 + 0.035 * Math.sin(tt * 0.43 + o.i * 2.4) + 0.015 * Math.sin(tt * 0.9 + o.i);
		};
		/** even out the ring: every koi gets an evenly spaced target slot, keeping their order and moving each as little as possible */
		const respace = () => {
			const os = fish.filter((f) => f.orbit).sort((a, b) => (((a.orbit!.target % 1) + 1) % 1) - (((b.orbit!.target % 1) + 1) % 1));
			const n = os.length;
			if (!n) return;
			let sx = 0;
			let sy = 0;
			os.forEach((f, k) => {
				const a = (f.orbit!.target - k / n) * Math.PI * 2;
				sx += Math.cos(a);
				sy += Math.sin(a);
			});
			const base = Math.atan2(sy, sx) / (Math.PI * 2);
			os.forEach((f, k) => {
				const tg = base + k / n;
				f.orbit!.target = tg + Math.round(f.orbit!.frac - tg);
			});
		};

		/** the koi the ring started with (the pheasant takes these first, in order) */
		let originals: Fish[] = [];
		const makeEnten = () => {
			const g = orbitGeom();
			const dir = live.current.entenDirection === "ccw" ? -1 : 1;
			const len = entenLength();
			const kinds = (C.entenKoi ?? DEFAULT_ENTEN_KOI).slice(0, entenCount());
			// the first koi's body is centred at the top of the ring (head a little ahead, in the swim direction)
			const R0 = (g.rx + g.ry) / 2;
			ringAngle = -Math.PI / 2 + (dir * len * BF_BODY * 0.55) / R0;
			for (let i = 0; i < kinds.length; i++) {
				const orbit = { i, angle: 0, frac: i / kinds.length, target: i / kinds.length, joining: false, off: null };
				const a = entenSlot(orbit, 0);
				orbit.angle = a;
				const [x, y] = orbitPoint(g, a, i, 0);
				const f = makeFish(rand, "koi", len * (1 - 0.03 * i), x, y, 0, false, kinds[i]);
				f.butterfly = true;
				f.orbit = orbit;
				f.depthBase = f.depth = 0;
				f.speed = f.v = f.prevV = live.current.entenSpeed;
				// body history along the arc behind the head
				const path: number[] = [];
				const R = (g.rx + g.ry) / 2;
				for (let d = Math.ceil(len * 1.3); d >= 0; d -= 3) path.push(...orbitPoint(g, a - (dir * d) / R, i, -d / live.current.entenSpeed));
				f.path = path;
				const [px, py] = orbitPoint(g, a - (dir * 3) / R, i, 0);
				f.heading = Math.atan2(y - py, x - px);
				fish.push(f);
			}
			originals = fish.filter((f) => f.orbit);
		};

		const makeFishes = () => {
			fish = [];
			for (let i = 0; i < C.sharks; i++) fish.push(...spawn(sharkSpecies[Math.floor(rand() * sharkSpecies.length)], false, true));
			// koi come singly or in loose pairs and trios
			for (let i = 0; i < C.koi; ) {
				const size = Math.min(C.koi - i, rand() < 0.35 ? 1 : rand() < 0.6 ? 2 : 3);
				const lead = spawn("koi", false, true)[0];
				fish.push(lead);
				for (let k = 1; k < size; k++) {
					const len = randomLength("koi", false);
					const side = k % 2 ? 1 : -1;
					const b = lead.length * (0.9 + k * 0.4);
					const fo = makeFish(
						rand,
						"koi",
						len,
						lead.x - Math.cos(lead.heading) * b - Math.sin(lead.heading) * side * len * 0.45,
						lead.y - Math.sin(lead.heading) * b + Math.cos(lead.heading) * side * len * 0.45,
						lead.heading,
						false,
					);
					fo.leader = lead;
					fo.followSide = side;
					fish.push(fo);
				}
				i += size;
			}
			for (let i = 0; i < C.schools; i++) fish.push(...spawn("minnow", false, true, Math.max(1, C.schoolSize)));
			// extra species: saury and mackerel in schools (up to 6 / 5), the rest alone
			NEW_SPECIES.forEach((sp, k) => {
				const n = C.extra?.[k] ?? 0;
				const group = sp === "saury" ? 6 : sp === "mackerel" ? 5 : 1;
				for (let i = 0; i < n; i += group) fish.push(...spawn(sp, false, true, Math.min(group, n - i)));
			});
			if (C.enten) makeEnten();
			ghosts = [];
			for (let i = 0; i < C.ghosts; i++) ghosts.push(...spawn(sharkSpecies[Math.floor(rand() * sharkSpecies.length)], true, true));
		};

		// ------------------------------------------------ smooth config changes: fish swim in from / out to the edges
		/** send a fish off-screen to (tx, ty); it is removed once it is out (never respawned) */
		const sendAway = (f: Fish, list: Fish[], tx: number, ty: number) => {
			f.orbit = null;
			f.kj = undefined;
			f.leap = undefined;
			f.nibble = null;
			f.group = -1;
			f.leader = null;
			for (const o of list) if (o.leader === f) o.leader = null;
			f.kjExit = true;
			f.exiting = true;
			f.tx = tx;
			f.ty = ty;
			f.retargetIn = 1e9;
			// a little brisker on the way out, so leaving doesn't drag on
			if (f.mode === "hover") f.mode = "cruise";
			f.speed *= 1.4;
			f.vTarget = Math.max(f.vTarget, f.speed);
		};
		/** the nearest edge from (x, y), as a point well beyond it */
		const nearestExit = (x: number, y: number) => {
			const far = W + H;
			const m = Math.min(x, W - x, y, H - y);
			return m === x ? ([-far, y] as const) : m === W - x ? ([W + far, y] as const) : m === y ? ([x, -far] as const) : ([x, H + far] as const);
		};
		const leave = (f: Fish, list: Fish[]) => {
			const [tx, ty] = nearestExit(f.x, f.y);
			sendAway(f, list, tx, ty);
		};
		/** pick n of the list at random */
		const pickN = <T,>(arr: T[], n: number) => {
			const a = arr.slice();
			for (let i = a.length - 1; i > 0; i--) {
				const j = Math.floor(rand() * (i + 1));
				[a[i], a[j]] = [a[j], a[i]];
			}
			return a.slice(0, Math.max(0, n));
		};
		/** a kanji formation or a leap the previous run left half-done: let those fish go back to normal */
		const settleLeftovers = () => {
			for (const list of [fish, ghosts])
				for (const f of list.slice()) {
					if (f.kj) {
						const k = f.kj;
						f.kj = undefined;
						f.lenTo = k.len0;
						if (k.extra) leave(f, list);
					}
					if (f.leap) {
						f.length = f.leap.len0;
						f.leap = undefined;
						f.surface = 0;
					}
				}
		};
		/** one Enten koi swimming in from a random edge to its slot on the ring */
		const ringJoiner = (variety: KoiVariety, frac: number, i: number) => {
			const side = Math.floor(rand() * 4);
			const x = side === 1 ? W + 90 : side === 3 ? -90 : 60 + rand() * (W - 120);
			const y = side === 0 ? -90 : side === 2 ? H + 90 : 60 + rand() * (H - 120);
			const g = orbitGeom();
			const len = entenLength() * (1 - 0.03 * i);
			const h = Math.atan2(g.cy - y, g.cx - x);
			const f = makeFish(rand, "koi", len, x, y, h, false, variety);
			f.butterfly = true;
			f.depthBase = f.depth = 0;
			f.speed = f.v = f.prevV = live.current.entenSpeed;
			const path: number[] = [];
			for (let d = Math.ceil(len * 1.3); d >= 0; d -= 3) path.push(x - Math.cos(h) * d, y - Math.sin(h) * d);
			f.path = path;
			f.heading = h;
			f.orbit = { i, angle: 0, frac, target: frac, joining: true, off: null };
			return f;
		};
		/** from the previous counts to the new ones: add fish at the edges, send the extra ones off */
		const reconcile = () => {
			const alive = (f: Fish) => !f.kjExit && !f.carried && !f.leap && !f.leapKoi;
			// sharks and ghosts
			for (const [list, ghost, want] of [
				[fish, false, C.sharks],
				[ghosts, true, C.ghosts],
			] as const) {
				const have = list.filter((f) => alive(f) && f.ghost === ghost && isShark(f.species));
				if (have.length > want) for (const f of pickN(have, have.length - want)) leave(f, list);
				for (let k = have.length; k < want; k++) list.push(...spawn(sharkSpecies[Math.floor(rand() * sharkSpecies.length)], ghost, false));
			}
			// koi (not the Enten ring)
			const koi = fish.filter((f) => alive(f) && f.species === "koi" && !f.orbit);
			if (koi.length > C.koi) for (const f of pickN(koi, koi.length - C.koi)) leave(f, fish);
			for (let k = koi.length; k < C.koi; k++) fish.push(spawn("koi", false, false)[0]);
			// minnow schools: whole schools come and go, and each school grows or shrinks to the new size
			const byGroup = new Map<number, Fish[]>();
			for (const f of fish) if (alive(f) && f.species === "minnow" && f.group >= 0) byGroup.set(f.group, [...(byGroup.get(f.group) ?? []), f]);
			const ids = [...byGroup.keys()];
			if (ids.length > C.schools)
				for (const id of pickN(ids, ids.length - C.schools)) {
					const members = byGroup.get(id)!;
					const cx = members.reduce((a, f) => a + f.x, 0) / members.length;
					const cy = members.reduce((a, f) => a + f.y, 0) / members.length;
					const [tx, ty] = nearestExit(cx, cy);
					for (const f of members) sendAway(f, fish, tx + (rand() - 0.5) * 120, ty + (rand() - 0.5) * 120);
					schools.delete(id);
					byGroup.delete(id);
				}
			const size = Math.max(1, C.schoolSize);
			for (const [id, members] of byGroup) {
				if (members.length > size) for (const f of pickN(members, members.length - size)) leave(f, fish);
				for (let k = members.length; k < size; k++) {
					const f = spawn("minnow", false, false)[0];
					f.group = id;
					fish.push(f);
				}
			}
			for (let k = byGroup.size; k < C.schools; k++) fish.push(...spawn("minnow", false, false, size));
			// the extra species
			NEW_SPECIES.forEach((sp, k) => {
				const want = C.extra?.[k] ?? 0;
				const have = fish.filter((f) => alive(f) && f.species === sp && !f.kj);
				if (have.length > want) for (const f of pickN(have, have.length - want)) leave(f, fish);
				const group = sp === "saury" ? 6 : sp === "mackerel" ? 5 : 1;
				for (let i = have.length; i < want; i += group) fish.push(...spawn(sp, false, false, Math.min(group, want - i)));
			});
			// the Enten ring
			const ring = fish.filter((f) => f.orbit);
			if (!C.enten) {
				for (const f of ring) leave(f, fish);
				return;
			}
			const kinds = (C.entenKoi ?? DEFAULT_ENTEN_KOI).slice(0, entenCount());
			const keep: Fish[] = [];
			const rest = ring.slice();
			const missing: KoiVariety[] = [];
			for (const v of kinds) {
				const j = rest.findIndex((f) => f.variety === v);
				if (j >= 0) keep.push(rest.splice(j, 1)[0]);
				else missing.push(v);
			}
			for (const f of rest) leave(f, fish);
			if (!keep.length) {
				// a new ring: every koi swims in from an edge to its slot
				const g = orbitGeom();
				const dir = live.current.entenDirection === "ccw" ? -1 : 1;
				ringAngle = -Math.PI / 2 + (dir * entenLength() * BF_BODY * 0.55) / ((g.rx + g.ry) / 2);
				const made = missing.map((v, i) => ringJoiner(v, i / missing.length, i));
				fish.push(...made);
				originals = made;
				return;
			}
			let i = Math.max(0, ...keep.map((f) => f.orbit!.i)) + 1;
			for (const v of missing) {
				const f = ringJoiner(v, rand(), i++);
				fish.push(f);
			}
			respace();
		};

		// ------------------------------------------------ glyph atlas: every glyph pre-rendered once per ink colour
		const BLACK = 0;
		const WHITE = 1;
		const REED = 2;
		const RIPPLE = 3;
		const BUBBLE = 4;
		const SEAWEED = 5;
		const CAUSTIC = 6;
		const DRAGON = 7;
		const WING = 8;
		// 9: frog ink (unused since frogs became sprites)
		const WATER_INK = 10;
		const RING_INK = 11;
		const TONGUE_INK = 12;
		const FLY_INK = 13;
		const CREST_INK = 14;
		const CREST_HI = 15;
		const GLINT = 16;
		const CAUSTIC_LT = 17;
		const DROP_INK = 18;
		const BIRD_EDGE = 19;
		const BIRD_IRIS = 20;
		const DECOR_INK: Record<number, number> = {};
		let ACCENT_INK = 0;
		/** first atlas ink of the kanji border effects (eggs.ts FX_INKS), and of the finale's three ink colours */
		let FX_INK0 = 0;
		let FIN_INK0 = 0;
		/** ink colours as little-endian RGB words, ready to OR with an alpha byte */
		let inkRGB = new Uint32Array(0);
		let aw = 1;
		let ah = 1;
		/** one coverage mask (aw×ah bytes) per character, rasterised once with the real font */
		let masks = new Uint8Array(0);
		// sparse copy of the masks: only covered pixels, so stamping skips the empty ~75% of each cell
		let maskStart = new Int32Array(0);
		let maskY = new Uint8Array(0);
		let maskX = new Uint8Array(0);
		let maskV = new Uint8Array(0);
		const charIndex = new Map<string, number>();
		let atlasKey = "";
		const buildAtlas = () => {
			const L = live.current;
			const key = `${dpr}|${cellWidth}|${cellHeight}|${L.accentColors.join()}|${Object.values(L.glyphs).join()}`;
			if (key === atlasKey) return;
			atlasKey = key;
			const inks = [
				"#000",
				"#fff",
				"rgb(105,175,125)",
				"rgb(150,185,200)",
				"rgb(180,214,228)",
				"rgb(70,165,140)",
				"rgb(165,212,232)",
				"rgb(80,215,205)",
				"rgb(205,228,240)",
				"rgb(128,210,108)",
				"rgb(92,150,165)",
				"rgb(150,196,212)",
				"rgb(255,120,140)",
				"rgb(196,196,178)",
				"rgb(64,168,184)",
				"rgb(140,226,240)",
				"rgb(236,252,255)",
				"rgb(80,156,176)",
				"rgb(186,234,246)",
				"rgb(196,168,120)",
				"rgb(150,124,255)",
			];
			for (const k of [K_ROCK, K_CATTAIL, K_LILY, K_PETAL, K_CENTER, K_MOSS]) {
				DECOR_INK[k] = inks.length;
				const t = DECOR_TINT[k];
				inks.push(`rgb(${(t[0] * 255) | 0},${(t[1] * 255) | 0},${(t[2] * 255) | 0})`);
			}
			FX_INK0 = inks.length;
			inks.push(...FX_INKS);
			FIN_INK0 = inks.length;
			for (const c of FIN_TINT) inks.push(`rgb(${(c[0] * 255) | 0},${(c[1] * 255) | 0},${(c[2] * 255) | 0})`);
			ACCENT_INK = inks.length;
			inks.push(...L.accentColors);
			inkRGB = new Uint32Array(inks.map((c) => packColor(c) & 0xffffff));
			const chars = new Set<string>(
				[
					...Object.values(L.glyphs),
					...Object.values(DECOR_GLYPHS),
					...REED_GLYPHS,
					...SUBCELL_GLYPHS,
					"o.O~-=+x|/\\*,^'≈·‿⌒<>v#()w_@&%8",
					FROG_GLYPHS,
					FX_CHARS,
				]
					.join("")
					.split(""),
			);
			charIndex.clear();
			for (const ch of chars) charIndex.set(ch, charIndex.size);
			aw = Math.ceil(cellWidth * dpr);
			ah = Math.ceil(cellHeight * dpr);
			atlas.width = aw * charIndex.size;
			atlas.height = ah;
			const a = atlas.getContext("2d", { willReadFrequently: true })!;
			a.clearRect(0, 0, atlas.width, atlas.height);
			a.font = `600 ${Math.round(cellHeight * 0.84 * dpr)}px 'Geist Mono Variable', 'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace`;
			a.textAlign = "center";
			a.textBaseline = "middle";
			a.fillStyle = "#fff";
			for (const [ch, k] of charIndex) a.fillText(ch, (k + 0.5) * aw, (cellHeight / 2 + 0.5) * dpr);
			const d = a.getImageData(0, 0, atlas.width, ah).data;
			masks = new Uint8Array(charIndex.size * aw * ah);
			for (let k = 0; k < charIndex.size; k++)
				for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) masks[(k * ah + y) * aw + x] = d[(y * atlas.width + k * aw + x) * 4 + 3];
			let nz = 0;
			for (let q = 0; q < masks.length; q++) if (masks[q]) nz++;
			maskStart = new Int32Array(charIndex.size + 1);
			maskY = new Uint8Array(nz);
			maskX = new Uint8Array(nz);
			maskV = new Uint8Array(nz);
			let w = 0;
			for (let k = 0; k < charIndex.size; k++) {
				maskStart[k] = w;
				for (let y = 0; y < ah; y++)
					for (let x = 0; x < aw; x++) {
						const m = masks[(k * ah + y) * aw + x];
						if (m) {
							maskY[w] = y;
							maskX[w] = x;
							maskV[w++] = m;
						}
					}
			}
			maskStart[charIndex.size] = w;
		};

		// per-frame draw lists (filled during the cell pass, flushed afterwards)
		let gX = new Float32Array(0);
		let gY = new Float32Array(0);
		let gC = new Uint16Array(0);
		let gI = new Uint8Array(0);
		let gA = new Uint8Array(0);
		// glyph layer: a CPU pixel buffer the glyphs are stamped into, uploaded once per frame
		let glyphImg = new ImageData(1, 1);
		let glyph32 = new Uint32Array(0);
		let stamped = new Int32Array(0); // top-left pixel offset of last frame's stamps, to clear just those
		let stampedN = 0;
		let gN = 0;
		const glyph = (ch: string, ink: number, x: number, y: number, alpha: number) => {
			const k = charIndex.get(ch);
			const lv = Math.round(clamp(alpha, 0, 1) * 255);
			if (k === undefined || lv < 3 || gN >= gX.length) return;
			gX[gN] = x;
			gY[gN] = y;
			gC[gN] = k;
			gI[gN] = ink;
			gA[gN] = lv;
			gN++;
		};
		// small marks (wake dots, far-shark dashes), bucketed by alpha so each bucket is one fill
		const MARK_BUCKETS = 16;
		const marks: number[][] = Array.from({ length: MARK_BUCKETS * 2 }, () => []);

		const resize = () => {
			const r = canvas.getBoundingClientRect();
			W = Math.max(1, r.width);
			H = Math.max(1, r.height);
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
			const n = cols * rows + 1024;
			gX = new Float32Array(n);
			gY = new Float32Array(n);
			gC = new Uint16Array(n);
			gI = new Uint8Array(n);
			gA = new Uint8Array(n);
			glyphLayer.width = canvas.width;
			glyphLayer.height = canvas.height;
			glyphImg = new ImageData(canvas.width, canvas.height);
			glyph32 = new Uint32Array(glyphImg.data.buffer);
			stamped = new Int32Array(n);
			stampedN = 0;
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
			atlasKey = "";
			decorCache = null;
			buildAtlas();
			if (!fish.length && !ghosts.length) {
				const prev = simRef.current;
				if (prev && (prev.key === simKey || live.current.transitions !== false)) {
					// keep the fish that are already swimming (decoration changes, or a smooth config change)
					fish = prev.fish.filter((f) => !f.carried);
					ghosts = prev.ghosts;
					for (const [id, sc] of prev.schools) schools.set(id, sc);
					groupSeq = Math.max(0, ...schools.keys()) + 1;
					// carry on the clock and the ring's angle, so nothing jumps
					t = prev.t;
					ringAngle = prev.ring;
					settleLeftovers();
					if (prev.key !== simKey) reconcile();
					simRef.current = { key: simKey, fish, ghosts, schools, t, ring: ringAngle };
				} else {
					makeFishes();
					simRef.current = { key: simKey, fish, ghosts, schools, t, ring: ringAngle };
				}
			}
			const ring: Ring | null = C.enten ? { ...orbitGeom(), pad: entenLength() * 0.16 + 24 } : null;
			pond = hasDecor ? layoutPond(seed, W, H, safe, D, ring) : EMPTY_POND;
			petals.length = 0;
			dragonflies.length = 0;
			if (hasDecor && D.dragonflies && pond.level >= 2)
				for (let k = 0; k < pond.level - 1; k++)
					dragonflies.push({ x: rand() * W, y: rand() * H * 0.3, tx: rand() * W, ty: rand() * H, heading: 0, rest: 0, phase: rand() * 10 });
			// fish slide around rocks and (loosely) lily pads
			obstacles = [
				...pond.rocks.map((r) => ({ x: r.x, y: r.y, r: Math.max(r.rx, r.ry), firm: 0.8 })),
				...pond.lilies.map((l) => ({ x: l.x, y: l.y, r: l.r, firm: 0.45, pad: true })),
			];
			bubbles.length = 0;
			ripples.length = 0;
			// frogs sit on bigger lily pads (beside the flower) and on the larger rocks
			frogSites = [];
			for (const l of pond.lilies) {
				if (l.r < 15) continue;
				const a = l.flower ? Math.atan2(-l.flower.dy, -l.flower.dx) : l.rot + Math.PI;
				const o = l.flower ? l.r * 0.42 : l.r * 0.12;
				frogSites.push({ x: l.x + Math.cos(a) * o, y: l.y + Math.sin(a) * o, lily: l });
			}
			for (const r of pond.rocks) if (Math.max(r.rx, r.ry) >= 13) frogSites.push({ x: r.x, y: r.y - r.ry * 0.15, lily: null });
			// on screen, and never two spots so close that two frogs would overlap
			frogSites = frogSites.filter(
				(p, k) =>
					p.x > 20 && p.y > 20 && p.x < W - 20 && p.y < H - 20 && frogSites.slice(0, k).every((q) => Math.hypot(q.x - p.x, q.y - p.y) > 60),
			);
			frogs.length = 0;
		};

		const rgb = (r: number, g: number, b: number) => [clamp(r, 0, 255) | 0, clamp(g, 0, 255) | 0, clamp(b, 0, 255) | 0] as const;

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
		let wA = new Float32Array(0);
		let wB = new Float32Array(0);
		let wC = new Float32Array(0);
		let wD = new Float32Array(0);
		let ringA = new Float32Array(0);
		let ringG = new Uint8Array(0);
		let ringTouched: number[] = [];
		let wvX = new Float32Array(0);
		let wvY = new Float32Array(0);
		let caT = new Float32Array(0);
		let feather = new Float32Array(0);
		let moonC = new Float32Array(0);
		let nearDecor = new Float32Array(0);
		// kanji egg: the faint ink under the fish (2×2 masks per cell) and the border effect buffer
		let kjMask = new Uint8Array(0);
		let kjVer = -1;
		let fxBuf = makeFxBuf(0, 0);
		// Enten finale: ink masks, column (colour) and brush order per cell
		let finMask = new Uint8Array(0);
		let finCol = new Uint8Array(0);
		let finOrder = new Float32Array(0);
		let finKey = "";
		// Enten itself, standing point-down in the 剣 column: its cells, and a per-cell index into them
		let sword: SwordLayout | null = null;
		let swGeom: [number, number, number] | null = null;
		let swDraw = 1;
		let swIdx = new Int32Array(0);
		// the little red goldfish (Aka) circling the blade and ink dripping from the tip: rebuilt every frame
		let frogCell = new Int32Array(0);
		let haloK = new Float32Array(0);
		let frogTouched: number[] = [];
		const fcTile: (readonly [number, number, number])[] = [];
		const fcGlyph: string[] = [];
		const fcA: number[] = [];
		let featherKey = "";
		let decorCache: { w: number; un: Uint8ClampedArray; ov: Uint8ClampedArray } | null = null;
		// a water / intensity change crossfades: for 1.5 s each frame is drawn twice, with the old and the new water,
		// and the old one fades out on top (same fish, so nothing ghosts)
		let waterKey = "";
		let waterPrev: WaterSnapshot | null = null;
		const fadeCanvas = document.createElement("canvas");
		let fadeLeft = 0;
		let fadeAt = 0;
		const WATER_FADE = 1.5;
		const render = (t: number) => {
			const L = live.current;
			const wk = JSON.stringify([L.water, L.waterIntensity]);
			if (waterKey && wk !== waterKey && L.transitions !== false && !reduceMotion.matches && canvas.width > 0) {
				// (a change mid-fade restarts from the look that was showing most)
				if (!(fadeLeft > WATER_FADE / 2 && waterPrev)) {
					const [water, waterIntensity] = JSON.parse(waterKey);
					waterPrev = { water, waterIntensity };
				}
				fadeLeft = WATER_FADE;
				fadeAt = performance.now();
			}
			waterKey = wk;
			if (fadeLeft > 0) {
				const now = performance.now();
				fadeLeft -= (now - fadeAt) / 1000;
				fadeAt = now;
			}
			if (fadeLeft > 0 && waterPrev) {
				waterOld = waterPrev;
				renderScene(t, false);
				waterOld = null;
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
			gN = 0;
			for (const m of marks) m.length = 0;
			let wLight = 1; // water: crests brighten what is underneath, troughs darken it
			const setTile = (i: number, c: readonly [number, number, number]) => {
				const o = i * 4;
				if (wLight !== 1) {
					tiles[o] = Math.min(255, c[0] * wLight);
					tiles[o + 1] = Math.min(255, c[1] * wLight);
					tiles[o + 2] = Math.min(255, c[2] * wLight);
				} else {
					tiles[o] = c[0];
					tiles[o + 1] = c[1];
					tiles[o + 2] = c[2];
				}
				tiles[o + 3] = 255;
				occupied[i] = 1;
			};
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
				setTile(i, rgb(lum * tint[0], lum * tint[1], lum * tint[2]));
				const set = DECOR_GLYPHS[kind] ?? DECOR_GLYPHS[K_LILY];
				glyph(
					set[Math.floor(hash(i * 2654435 + Math.floor(tick * 0.3) + Math.floor(hi * 50)) * set.length)],
					BLACK,
					x,
					y,
					lum > 120 ? 0.58 : 0.4,
				);
			};

			// --- water: swell tables for the shimmer, and ripple rings rasterised along their circumference
			const wc = reduceMotion.matches ? null : waterConfig();
			const shimmer = !!wc && wc.shimmer;
			const shimmerThr = wc?.lively ? 1.75 : 2.15;
			const shimmerA = wc?.lively ? 0.34 : 0.24;
			if (shimmer) {
				const m = wc!.lively ? 1.6 : 1;
				if (wA.length !== cols) {
					wA = new Float32Array(cols);
					wB = new Float32Array(rows);
					wC = new Float32Array(cols + 2 * rows);
					wD = new Float32Array(cols + rows + 1);
				}
				for (let k = 0; k < cols; k++) wA[k] = Math.sin(k * 0.23 + t * 0.55 * m);
				for (let k = 0; k < rows; k++) wB[k] = Math.sin(k * 0.37 - t * 0.42 * m);
				for (let k = 0; k < wC.length; k++) wC[k] = Math.sin(k * 0.11 + t * 0.7 * m);
				for (let k = 0; k < wD.length; k++) wD[k] = Math.sin(k * 0.16 - t * 0.35 * m + 1.3);
			}
			if (ringA.length !== cols * rows) {
				ringA = new Float32Array(cols * rows);
				ringG = new Uint8Array(cols * rows);
				ringTouched = [];
			}
			for (const k of ringTouched) ringA[k] = 0;
			ringTouched = [];
			// medium / high: moonlit water — thin crest lines from three warped wave trains, plus the (gentle) simulated ripples
			const lvR = wc ? waterLevelN() : 0;
			if (lvR) simEnsure();
			const dispK = lvR === 2 ? 55 : 40; // half-cells of shift per unit of ripple slope: only fresh rings shift things, by one
			const fH = rows * SUB;
			if (lvR) {
				// per-frame 1-D tables: phase_j(c, r) = X_j(c) + Y_j(r), so sin = sX·cY + cX·sY (a few multiplies per cell)
				if (wvX.length !== 6 * cols || wvY.length !== 6 * rows) {
					wvX = new Float32Array(6 * cols);
					wvY = new Float32Array(6 * rows);
				}
				const sp = wc?.lively ? 1.45 : 1;
				for (let j = 0; j < 3; j++) {
					const T = WAVE_TRAINS[j];
					const k = (Math.PI * 2) / T.lam;
					const kx = Math.cos(T.dir) * k;
					const ky = Math.sin(T.dir) * k;
					const om = k * T.v * sp;
					for (let q = 0; q < cols; q++) {
						const px = q * cw + cw / 2;
						const ph = px * kx + T.wa * Math.sin(px * T.wkx + t * 0.19 * (j + 1) * sp) - om * t;
						wvX[6 * q + 2 * j] = Math.sin(ph);
						wvX[6 * q + 2 * j + 1] = Math.cos(ph);
					}
					for (let q = 0; q < rows; q++) {
						const py = q * ch + ch / 2;
						const ph = py * ky + T.wa * 0.8 * Math.sin(py * T.wky - t * 0.15 * (j + 1) * sp + j * 1.7);
						wvY[6 * q + 2 * j] = Math.sin(ph);
						wvY[6 * q + 2 * j + 1] = Math.cos(ph);
					}
				}
				if (lvR === 2) {
					if (caT.length !== cols + rows + 16) caT = new Float32Array(cols + rows + 16);
					for (let k = 0; k < cols + 8; k++) caT[k] = Math.sin((k - 4) * cw * 0.043 + t * 0.9);
					for (let k = 0; k < rows + 8; k++) caT[cols + 8 + k] = Math.sin((k - 4) * ch * 0.061 - t * 0.7);
				}
			}
			if (lvR === 2) {
				if (moonC.length !== cols) moonC = new Float32Array(cols);
				const mx = W * (0.7 + 0.03 * Math.sin(t * 0.05));
				const mw = W * 0.1;
				for (let q = 0; q < cols; q++) moonC[q] = Math.exp(-(((q * cw + cw / 2 - mx) / mw) ** 2));
			}
			// a wide, soft elliptical feather under the overlay (no edges): water continues under the heading, a little dimmer
			const fKey = `${cols}|${rows}|${W}|${H}|${safe.x}|${safe.y}|${safe.w}|${safe.h}`;
			if (featherKey !== fKey) {
				featherKey = fKey;
				feather = new Float32Array(cols * rows);
				const fcx = (safe.x + safe.w / 2) * W;
				const fcy = (safe.y + safe.h / 2) * H;
				const frx = Math.max(1, (safe.w * W) / 2);
				const fry = Math.max(1, (safe.h * H) / 2);
				for (let r = 0; r < rows; r++)
					for (let c = 0; c < cols; c++) {
						const d = Math.hypot((c * cw + cw / 2 - fcx) / frx, (r * ch + ch / 2 - fcy) / fry);
						feather[r * cols + c] = 0.5 + 0.5 * smoothstep(0.35, 1.45, d);
					}
			}
			for (const wv of waves) {
				const k = wv.age / wv.life;
				const al = wv.amp * Math.pow(1 - k, 1.4) * Math.min(1, wv.age * 6);
				if (al < 0.05) continue;
				// low: one ring (two when lively); medium / high: three thin rings spaced apart, inner ones fainter
				const rings = lvR ? 3 : wc?.lively ? 2 : 1;
				for (let q = 0; q < rings; q++) {
					const R = lvR ? 4 + wv.speed * wv.age - q * 22 : (4 + wv.speed * wv.age) * (q ? 0.62 : 1);
					if (R < 3) break;
					const aq = lvR ? al * (1 - q * 0.3) : q ? al * 0.55 : al;
					const n = Math.max(8, Math.ceil((Math.PI * 2 * R) / (cw * 0.75)));
					for (let s2 = 0; s2 < n; s2++) {
						const ang = (s2 / n) * Math.PI * 2;
						const px = wv.x + Math.cos(ang) * R;
						const py = wv.y + Math.sin(ang) * R * 0.82;
						const cc = Math.floor(px / cw);
						const rr = Math.floor(py / ch);
						if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
						const id = rr * cols + cc;
						if (aq <= ringA[id]) continue;
						if (!ringA[id]) ringTouched.push(id);
						ringA[id] = aq;
						// tangent direction → | / \ -
						const deg = ((Math.atan2(Math.cos(ang) * 0.82, -Math.sin(ang)) * 180) / Math.PI + 360) % 180;
						ringG[id] = deg < 25 || deg >= 155 ? 3 : deg < 70 ? 2 : deg < 110 ? 0 : 1;
					}
				}
			}

			// --- frog sprites, cell by cell; a soft dark halo around each (a glow while it has just arrived) and a shadow under a hop
			if (frogCell.length !== cols * rows) {
				frogCell = new Int32Array(cols * rows).fill(-1);
				haloK = new Float32Array(cols * rows).fill(1);
				frogTouched = [];
			}
			for (const k of frogTouched) {
				frogCell[k] = -1;
				haloK[k] = 1;
			}
			frogTouched = [];
			fcTile.length = 0;
			fcGlyph.length = 0;
			fcA.length = 0;
			for (const fr of frogs) {
				const spr = FROG_SPRITES[fr.kind];
				const pt = FROG_PAINT[fr.kind];
				const moving = fr.state !== "sit" && !(fr.state === "out" && fr.wait > 0);
				const hopU = moving ? Math.sin(Math.PI * fr.u) : 0;
				const rs = hopU > 0.2 ? spr.hop : spr.sit;
				const sw = rs[0].length;
				const sh = spr.sit.length;
				const lift = hopU * (fr.state === "hop" ? 24 + Math.hypot(fr.toX - fr.fromX, fr.toY - fr.fromY) * 0.12 : 30);
				const c0 = Math.round(fr.x / cw - sw / 2);
				const r0 = Math.round((fr.y - lift) / ch - sh / 2);
				const puff = fr.croakT >= 0 ? Math.max(0, Math.sin((fr.croakT / 1.3) * Math.PI * 2)) * smoothstep(0, 0.1, fr.croakT) : 0;
				const breathe = 0.92 + 0.08 * Math.sin(t * 2.6 + fr.id * 1.7);
				const eyesOpen = fr.blinkLeft <= 0 && !(fr.state === "out" && fr.wait <= 0 && fr.u > 0.6);
				const bright = 1 + 0.3 * fr.glow;
				const mid = (sw - 1) / 2;
				const mine: number[] = [];
				for (let rr = 0; rr < rs.length; rr++)
					for (let cc = 0; cc < sw; cc++) {
						const ch0 = rs[rr][cc];
						if (ch0 === ".") continue;
						const c = c0 + cc;
						const r = r0 + rr;
						if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
						if (hash(fr.id * 977 + rr * 31 + cc) > fr.alpha * 1.02) continue; // dissolves in and out
						const id = r * cols + c;
						let tl: RGB = pt.body;
						let g = "";
						let ga = 0;
						const left = cc < mid;
						if (ch0 === "E") {
							if (eyesOpen) {
								tl = pt.eye;
								g = pt.pupil;
								ga = 0.95;
							} else {
								tl = pt.head;
								g = "-";
								ga = 0.75;
							}
						} else if (ch0 === "H") tl = pt.head;
						else if (ch0 === "M") {
							tl = pt.head;
							g = "_";
							ga = 0.7;
						} else if (ch0 === "L") {
							const throat = Math.abs(cc - mid) <= (fr.kind === "bull" ? 1 : 0.5);
							if (puff > 0.25 && throat) {
								tl = [250, 246, 206];
								g = "O";
								ga = 0.4;
							} else tl = [pt.belly[0] * breathe, pt.belly[1] * breathe, pt.belly[2] * breathe];
						} else if (ch0 === "K") {
							tl = pt.leg;
							g = left ? "(" : ")";
							ga = 0.4;
						} else if (ch0 === "F") {
							tl = pt.foot;
							g = moving ? (left ? "\\" : "/") : "w";
							ga = 0.45;
						} else if (ch0 === "f") {
							tl = pt.foot;
							g = "v";
							ga = 0.45;
						} else if (ch0 === "T") {
							tl = pt.toe;
							g = "o";
							ga = 0.45;
						} else if (ch0 === "W") {
							tl = pt.wart;
							g = "o";
							ga = 0.35;
						} else if (ch0 === "B" && fr.kind === "toad" && hash(id * 7 + 1) < 0.5) {
							g = ".";
							ga = 0.35;
						}
						// light from above: the top rows a touch brighter
						const lk = bright * (1.05 - (0.1 * rr) / rs.length);
						frogCell[id] = fcTile.length;
						fcTile.push(rgb(tl[0] * lk, tl[1] * lk, tl[2] * lk));
						fcGlyph.push(g);
						fcA.push(ga);
						frogTouched.push(id);
						mine.push(id);
					}
				// halo: the cells around the silhouette, darker (or lit while the glow lasts) so it stands off the pad
				const hk = fr.glow > 0.02 ? 1 + 1.1 * fr.glow : 0.42;
				for (const id of mine) {
					const c = id % cols;
					const r = (id - c) / cols;
					for (let dr = -1; dr <= 1; dr++)
						for (let dc = -1; dc <= 1; dc++) {
							const cc = c + dc;
							const r2 = r + dr;
							if (cc < 0 || r2 < 0 || cc >= cols || r2 >= rows) continue;
							const n2 = r2 * cols + cc;
							if (frogCell[n2] >= 0) continue;
							haloK[n2] = hk;
							frogTouched.push(n2);
						}
				}
				if (hopU > 0.05) {
					// a small shadow on the ground under a hop
					const gr = Math.round(fr.y / ch + sh / 2 - 0.5);
					const gw = Math.max(2, sw - 2);
					const gc = Math.round(fr.x / cw - gw / 2);
					for (let q = 0; q < gw; q++) {
						const cc = gc + q;
						if (cc < 0 || gr < 0 || cc >= cols || gr >= rows) continue;
						const n2 = gr * cols + cc;
						if (frogCell[n2] >= 0) continue;
						haloK[n2] = 0.3 + 0.5 * (1 - hopU);
						frogTouched.push(n2);
					}
				}
			}

			// ---- easter eggs: the kanji's faint ink + its border effect, and the Enten finale's brushed kanji
			const nCells = cols * rows;
			const kjOn = kegg.vis > 0.01;
			if (kjOn && (kjVer !== kegg.ver || kjMask.length !== nCells)) {
				if (kjMask.length !== nCells) kjMask = new Uint8Array(nCells);
				else kjMask.fill(0);
				inkCells(kegg.blade.kanji, false, kegg.x0, kegg.y0, kegg.size, 0, cols, rows, cw, ch, kjMask, null, 0, null, 0, 0);
				kjVer = kegg.ver;
			}
			if (fxBuf.cols !== cols || fxBuf.rows !== rows) fxBuf = makeFxBuf(cols, rows);
			else clearFx(fxBuf);
			if (kjOn) paintBorder(kegg.blade.id, fxBuf, cw, ch, t, kegg.vis);
			const kjInk = kegg.blade.ink;
			const kjK = kegg.vis * 0.34;
			const kjDim = 1 - 0.42 * kegg.vis;
			const kjFish: RGB = [(kjInk[0] / 255) * 0.6 + 0.42, (kjInk[1] / 255) * 0.6 + 0.42, (kjInk[2] / 255) * 0.6 + 0.42];
			const finOn = finVis > 0.01 && finT >= 0;
			if (finOn) {
				const g = orbitGeom();
				const key = `${cols}|${rows}|${Math.round(g.cx)}|${Math.round(g.cy)}|${Math.round(g.rx)}|${Math.round(g.ry)}`;
				if (key !== finKey) {
					finKey = key;
					if (finMask.length !== nCells) {
						finMask = new Uint8Array(nCells);
						finCol = new Uint8Array(nCells);
						finOrder = new Float32Array(nCells);
					} else finMask.fill(0);
					// three vertical words inside the ring, around the heading: 復讐 (right) · 剣 · 平和 (left)
					const R = Math.min(g.rx, g.ry);
					const cs = clamp(R * 0.46, 60, 230);
					const gap = cs * 0.06;
					const spans = [
						[0, 2.0],
						[2.2, 1.2],
						[3.6, 2.0],
					];
					FIN_WORDS.forEach((w, k) => {
						const n = [...w.chars].length;
						const hgt = n * cs + (n - 1) * gap;
						const x = g.cx + (1 - k) * cs * 1.3;
						const y0 = g.cy - hgt / 2;
						inkCells(w.chars, true, x - cs / 2, y0, cs, gap, cols, rows, cw, ch, finMask, finCol, k, finOrder, spans[k][0], spans[k][1]);
					});
					// Enten and its saya lie on a diagonal across the ring (hilts top right, tips bottom left), as in the reference photo;
					// R = the free radius inside the koi
					swGeom = [g.cx, g.cy, Math.min(g.rx, g.ry) * 0.86];
					sword = entenSword(swGeom[0], swGeom[1], swGeom[2], 1, cw, ch, cols, rows);
					swDraw = 1;
					if (swIdx.length !== nCells) swIdx = new Int32Array(nCells);
					swIdx.fill(-1);
					sword.cells.forEach((sc, k) => (swIdx[sc.i] = k));
				}
			}
			// the sword: inked in from the pommel to the tip once the three kanji are drawn, then a glint runs down the blade now and then
			const swT = finT - FIN_SWORD_AT;
			const swOn = finOn && !!sword && swT > 0;
			const swK = swOn ? clamp(swT / FIN_SWORD_REVEAL, 0, 1) : 0;
			const glintPos = swT > FIN_SWORD_REVEAL ? ((swT - FIN_SWORD_REVEAL) % 4.2) / 1.1 - 0.15 : -9;
			// the blade slides out of the habaki, point first, once the hilt is inked
			if (finOn && sword && swGeom) {
				const u = clamp((swT / FIN_SWORD_REVEAL - 0.3) / 0.55, 0, 1);
				const e = swT <= 0 ? 1 : 1 - (1 - u) ** 2;
				if (e !== swDraw) {
					swDraw = e;
					for (const sc of sword.cells) swIdx[sc.i] = -1;
					sword = entenSword(swGeom[0], swGeom[1], swGeom[2], e, cw, ch, cols, rows);
					sword.cells.forEach((sc, k) => (swIdx[sc.i] = k));
				}
			}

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
								setTile(i, rgb(lum * tint[0], lum * tint[1], lum * tint[2]));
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
									setTile(
										i,
										rgb(
											Math.min(255, sc.tile[0] * m + gl * 60),
											Math.min(255, sc.tile[1] * m + gl * 60),
											Math.min(255, sc.tile[2] * m + gl * 60),
										),
									);
								}
								if (star || sc.ch !== " ") glyph(star ? "*" : sc.ch, star ? FX_INK0 + 26 : FX_INK0 + sc.ink, x, y, (sc.tile ? 0.9 : 0.85) * a);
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
								setTile(i, rgb(lum * tint[0], lum * tint[1], lum * tint[2]));
								glyph("%#8@"[Math.floor(hi * 4)], BLACK, x, y, 0.2 * a);
							} else glyph(SUBCELL_GLYPHS[m] || ".", FIN_INK0 + finCol[i], x, y, 0.85 * a);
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
							setTile(i, rgb(255 * FROG_TONGUE_TINT[0], 255 * FROG_TONGUE_TINT[1], 255 * FROG_TONGUE_TINT[2]));
							glyph("=", BLACK, x, y, 0.5);
						} else glyph("-", TONGUE_INK, x, y, 0.35 + a);
						continue;
					}
					if (kjOn && fxBuf.a[i] > 0 && a < 0.42) {
						// ---- kanji egg: the blade's border effect (only in the border band)
						const tl = fxBuf.tile[i];
						if (tl >= 0) setTile(i, rgb(tl & 255, (tl >> 8) & 255, (tl >> 16) & 255));
						if (fxBuf.ch[i]) glyph(fxBuf.ch[i], FX_INK0 + fxBuf.ink[i], x, y, fxBuf.a[i]);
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
							setTile(i, rgb(l2 * tint[0], l2 * tint[1], l2 * tint[2]));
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
							glyph(g, ACCENT_INK + Math.floor(hash(i * 7 + slow) * L.accentColors.length), x, y, 1);
						} else if (roll > 0.965) {
							glyph(g, WHITE, x, y, 0.96);
						} else if (tileLum < 55 || (variety === "karasu" && fgB < 25)) {
							// dark (black) tiles get a light glyph, so a black koi still reads on a black page
							glyph(g, WHITE, x, y, variety === "karasu" ? 0.34 + 0.3 * shade : 0.3);
						} else {
							glyph(g, BLACK, x, y, lum > 120 ? 0.64 : 0.45);
						}
						setTile(i, rgb(tr, tg, tb));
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
							DECOR_INK[okind] ?? DECOR_INK[K_LILY],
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
						setTile(i, rgb(kjInk[0] * k2, kjInk[1] * k2, kjInk[2] * k2));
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

			const gCellN = gN;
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
			// stamp glyphs into the pixel buffer (cells never overlap, so plain writes, no blending)
			const CW = canvas.width;
			const CH = canvas.height;
			for (let k = 0; k < stampedN; k++) {
				const o = stamped[k];
				for (let yy = 0; yy < ah; yy++) glyph32.fill(0, o + yy * CW, o + yy * CW + aw);
			}
			stampedN = 0;
			for (let k = 0; k < gN; k++) {
				const ox = Math.round(gX[k] * dpr);
				const oy = Math.round(gY[k] * dpr);
				if (ox < 0 || oy < 0 || ox + aw > CW || oy + ah > CH) continue;
				const o = oy * CW + ox;
				stamped[stampedN++] = o;
				// glyphs added after the cell pass (bubbles, dragonflies) may share a cell: clear it first
				if (k >= gCellN) for (let yy = 0; yy < ah; yy++) glyph32.fill(0, o + yy * CW, o + yy * CW + aw);
				const rgbw = inkRGB[gI[k]];
				const al = gA[k] + 1;
				const ch0 = gC[k];
				for (let q = maskStart[ch0], qe = maskStart[ch0 + 1]; q < qe; q++)
					glyph32[o + maskY[q] * CW + maskX[q]] = (rgbw | (((maskV[q] * al) >> 8) << 24)) >>> 0;
			}
			lctx.putImageData(glyphImg, 0, 0);
			ctx.drawImage(glyphLayer, 0, 0);
			if (captions) drawCaptions();
		};
		/** small captions for the easter eggs (canvas text, so the kanji use whatever CJK font the system has) */
		const drawCaptions = () => {
			const kv = kegg.vis;
			const fv = finVis > 0.01 && finT >= 0;
			if (kv < 0.02 && !fv) return;
			ctx.save();
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.shadowColor = "rgba(0,0,0,0.95)";
			ctx.shadowBlur = 10;
			ctx.textBaseline = "alphabetic";
			const serif = `'Noto Serif JP', 'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif CJK JP', serif`;
			const mono = `'Geist Mono Variable', 'Geist Mono', ui-monospace, monospace`;
			const capMode = kanjiConfig()?.captions ?? "kanji";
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

		// ------------------------------------------------ simulation step
		let raf = 0;
		let last = performance.now();
		let t = 0;
		let bubbleClock = 0;
		let rippleClock = 1;

		/** a newcomer swims in from the edge, curves onto the ring behind its slot, then settles into it */
		const stepJoin = (f: Fish, tx: number, ty: number, dt: number, speedMul: number) => {
			const o = f.orbit!;
			const px = f.x;
			const py = f.y;
			const dist = Math.hypot(tx - f.x, ty - f.y);
			if (!o.off && dist < 30) o.off = [f.x - tx, f.y - ty];
			if (o.off) {
				const k = Math.exp(-dt * speedMul * 1.6);
				o.off[0] *= k;
				o.off[1] *= k;
				f.x = tx + o.off[0];
				f.y = ty + o.off[1];
				if (Math.hypot(o.off[0], o.off[1]) < 0.8) {
					o.joining = false;
					o.off = null;
				}
			} else {
				// aim a little ahead of the slot while far off, straight at it when close
				const g = orbitGeom();
				const dir = live.current.entenDirection === "ccw" ? -1 : 1;
				const [ax, ay] = dist > 170 ? orbitPoint(g, o.angle + dir * 0.22, o.i, t) : [tx, ty];
				const dh = wrapAngle(Math.atan2(ay - f.y, ax - f.x) - f.heading);
				f.heading += clamp(dh, -2.2 * dt * speedMul, 2.2 * dt * speedMul);
				const v = clamp(dist * 0.9, live.current.entenSpeed * 1.2, live.current.entenSpeed * 2.4);
				f.x += Math.cos(f.heading) * v * dt * speedMul;
				f.y += Math.sin(f.heading) * v * dt * speedMul;
			}
			const mv = Math.hypot(f.x - px, f.y - py);
			if (mv > 1e-3) {
				const h = Math.atan2(f.y - py, f.x - px);
				f.angVel += (wrapAngle(h - f.heading) / Math.max(dt, 1e-3) / Math.max(speedMul, 0.05) - f.angVel) * Math.min(1, dt * 6);
				f.heading = h;
			}
			f.v = mv / Math.max(dt * speedMul, 1e-4);
			bodyUpdate(f, dt, speedMul, 0.5, false, false);
		};

		// ------------------------------------------------ Enten easter egg: a green pheasant takes a koi
		const eggConfig = () => {
			const v = live.current.easterEgg;
			if (!C.enten || v === false) return null;
			const o = typeof v === "object" ? v : {};
			return {
				idleMs: Math.max(0, o.idleMs ?? 45000),
				respawnMs: Math.max(0, o.respawnMs ?? 5000),
				persist: o.persist === undefined ? ("session" as const) : o.persist,
			};
		};
		let bird: Bird | null = null;
		let takenCount = 0;
		let lastTakenVariety: KoiVariety | null = null;
		// ---- the finale: once the original koi have all been taken, the next idle brings the kanji 復讐 · 剣 · 平和
		// into the middle of the ring instead of another pheasant, and the pheasant never comes again
		const FINALE_KEY = "ascii-sharks:enten-finale";
		const store = (kind: "session" | "local" | false) => {
			try {
				return kind === "local" ? window.localStorage : kind === "session" ? window.sessionStorage : null;
			} catch {
				return null;
			}
		};
		const initCfg = eggConfig();
		let finaleDone = !!initCfg && store(initCfg.persist)?.getItem(FINALE_KEY) === "1";
		/** seconds since the finale's first reveal in this page load (−1 = not shown yet) */
		let finT = -1;
		let finVis = 0;
		let finShown = false;
		const FIN_REVEAL = 5.6;
		const notify = (e: EasterEggEvent) => {
			try {
				live.current.onEasterEgg?.(e);
			} catch {
				/* a throwing callback must not stop the animation */
			}
		};
		const startFinale = () => {
			finaleDone = true;
			finT = 0;
			const cfg = eggConfig();
			try {
				if (cfg) store(cfg.persist)?.setItem(FINALE_KEY, "1");
			} catch {
				/* storage may be unavailable */
			}
		};
		const finaleDue = () => originals.length > 0 && takenCount >= originals.length && !originals.some((f) => fish.includes(f));
		const stepFinale = (dt: number, speedMul: number, cfg: ReturnType<typeof eggConfig>) => {
			if (!finaleDone) return;
			const idle = performance.now() - lastActive >= (cfg?.idleMs ?? 45000);
			// after a reload (persisted), the first idle brings the kanji back with the brush reveal
			if (finT < 0 && idle && cfg && !reduceMotion.matches) finT = 0;
			if (finT >= 0) finT += dt * speedMul;
			const want = finT >= 0 && (finT < FIN_REVEAL + 2 || idle);
			finVis += ((want ? 1 : 0) - finVis) * Math.min(1, dt * (want ? 3 : 0.9));
			if (want !== finShown) {
				finShown = want;
				notify({ egg: "enten-finale", active: want });
			}
		};
		// ---- the finale's pheasant: once Enten appears it flies in and sits on the handle until the user moves
		let perch: Bird | null = null;
		/** it has perched (and left) during this showing of the finale; it comes back the next time the finale shows */
		let perchDone = false;
		let perchStart = 0;
		const PERCH_HEADING = Math.PI;
		const spawnPerch = () => {
			if (!sword) return;
			const ex = sword.perchX;
			const ey = sword.perchY;
			const cx = ex - Math.cos(PERCH_HEADING) * 340;
			const cy = ey - Math.sin(PERCH_HEADING) * 340 - 60;
			const sx = W + 320;
			const sy = Math.min(-200, ey - H * 0.7);
			perch = {
				x: sx,
				y: sy,
				heading: Math.atan2(cy - sy, cx - sx),
				phase: 0,
				flap: 1,
				alt: 1,
				state: "land",
				t: 0,
				fold: 0,
				bob: 0,
				look: 0,
				shadow: 1,
				sx,
				sy,
				cx,
				cy,
				ex,
				ey,
				vx: 0,
				vy: 0,
				prey: null,
			};
		};
		const stepPerch = (dt: number, speedMul: number) => {
			const now = performance.now();
			if (!perch) {
				if (!finShown) perchDone = false;
				else if (!perchDone && sword && finT > FIN_SWORD_AT + FIN_SWORD_REVEAL * 0.8 && !reduceMotion.matches && now - lastActive > 600)
					spawnPerch();
				return;
			}
			const b = perch;
			const sd = dt * speedMul;
			b.t += sd;
			const px = b.x;
			const py = b.y;
			if (b.state === "land") {
				// a long glide in from the top right, then a flare and down onto the tsuka
				const T = 3.4;
				const u = Math.min(1, b.t / T);
				const e = smoothstep(0, 1, u);
				const q = 1 - e;
				b.x = q * q * b.sx + 2 * q * e * b.cx + e * e * b.ex;
				b.y = q * q * b.sy + 2 * q * e * b.cy + e * e * b.ey;
				b.alt = 1 - 0.88 * smoothstep(0.3, 1, u);
				b.flap = u < 0.3 ? 1 : u < 0.78 ? 0.3 : 1;
				b.phase += sd * (u < 0.3 ? 9 : u < 0.78 ? 3 : 14);
				if (u >= 1) {
					b.state = "perch";
					b.t = 0;
					perchStart = now;
				}
			} else if (b.state === "perch") {
				// wings fold, then it idles: head bobs, the tail sways, now and then a wing ruffle or a preen
				b.x = b.ex;
				b.y = b.ey;
				b.alt = 0.12;
				b.shadow = (b.shadow ?? 1) + (0.35 - (b.shadow ?? 1)) * Math.min(1, sd * 3);
				b.heading += wrapAngle(PERCH_HEADING - b.heading) * Math.min(1, sd * 3);
				const cyc = b.t % 6.5;
				const ruffle = b.t > 3 && cyc > 5.6 ? Math.sin(((cyc - 5.6) / 0.9) * Math.PI) : 0;
				b.fold = (b.fold ?? 0) + (1 - 0.5 * ruffle - (b.fold ?? 0)) * Math.min(1, sd * (ruffle ? 10 : 3));
				b.flap = Math.max(0.18 * ruffle, (b.flap ?? 0) * Math.exp(-sd * 6));
				b.phase += sd * (ruffle ? 16 : 2);
				const pc = b.t % 9.5;
				b.look = pc > 6 && pc < 8 ? Math.sin(((pc - 6) / 2) * Math.PI * 2) * 0.9 : Math.sin(b.t * 0.37) * 0.2;
				const bc = b.t % 1.7;
				b.bob = bc < 0.35 ? Math.sin((bc / 0.35) * Math.PI) : 0;
				if (lastActive > perchStart) {
					b.state = "leave";
					b.t = 0;
					const a = -Math.PI / 2 - 0.7 + rand() * 0.3;
					b.ex = b.x + Math.cos(a) * (W + H);
					b.ey = b.y + Math.sin(a) * (W + H);
				}
				return;
			} else {
				// off it goes: a burst of flapping, wings out, climbing away off-screen
				b.fold = (b.fold ?? 0) * Math.exp(-sd * 9);
				b.shadow = Math.min(1, (b.shadow ?? 1) + sd);
				b.bob = 0;
				b.look = 0;
				const want = Math.atan2(b.ey - b.y, b.ex - b.x);
				const turn = clamp(wrapAngle(want - b.heading), -2.2 * sd, 2.2 * sd);
				const v = 40 + 420 * smoothstep(0, 1.6, b.t);
				const hd = b.heading + turn;
				b.x += Math.cos(hd) * v * sd;
				b.y += Math.sin(hd) * v * sd;
				b.alt = Math.min(1, 0.12 + b.t * 0.6);
				b.flap = 1;
				b.phase += sd * 14;
				const m = 420;
				if (b.x < -m || b.y < -m || b.x > W + m || b.y > H + m) {
					perch = null;
					perchDone = true;
					return;
				}
			}
			const mv = Math.hypot(b.x - px, b.y - py);
			if (mv > 0.05) b.heading += wrapAngle(Math.atan2(b.y - py, b.x - px) - b.heading) * Math.min(1, sd * 8);
		};
		let eggRest = performance.now();
		let eggRunning = false;
		let eggForce = false;
		let respawnIn = -1;
		const startBird = () => {
			const pool = fish.filter((f) => f.orbit && !f.orbit.joining);
			if (!pool.length) return false;
			// the original koi first, in order; after that never the same variety as last time
			const orig = originals.filter((f) => pool.includes(f)).sort((a, b) => a.orbit!.i - b.orbit!.i);
			const other = pool.filter((f) => f.variety !== lastTakenVariety);
			const prey = orig.length ? orig[0] : other.length ? other[Math.floor(rand() * other.length)] : pool[Math.floor(rand() * pool.length)];
			const fromLeft = rand() < 0.5;
			const sx = fromLeft ? -280 : W + 280;
			const sy = H * (0.05 + rand() * 0.3) - 140;
			bird = {
				x: sx,
				y: sy,
				heading: Math.atan2(prey.y - sy, prey.x - sx),
				phase: 0,
				flap: 1,
				alt: 1,
				state: "in",
				t: 0,
				sx,
				sy,
				cx: (sx + prey.x) / 2,
				cy: Math.min(sy, prey.y) - H * 0.12,
				ex: 0,
				ey: 0,
				vx: 0,
				vy: 0,
				prey,
			};
			return true;
		};
		// ---- while Enten is out, small koi leap off its edge into the pond and swim away to a random border
		let leapIn = 0.6;
		const LEAP_MAX = 6;
		const stepLeaps = (dt: number, speedMul: number) => {
			const out = !!sword && finShown && finVis > 0.6 && finT > FIN_SWORD_AT + FIN_SWORD_REVEAL * 0.9 && !reduceMotion.matches;
			if (!out) {
				leapIn = 0.6;
				return;
			}
			leapIn -= dt * speedMul;
			if (leapIn > 0) return;
			leapIn = 1 + rand();
			if (fish.filter((f) => f.leapKoi).length >= LEAP_MAX) return;
			const sw = sword!;
			// a point along the edge, clear of the habaki and the point
			const u = 0.08 + rand() * 0.8;
			const [x0, y0] = sw.edgeAt(u);
			const dist = 70 + rand() * 60;
			const side = (rand() - 0.5) * 0.7; // a little forwards or back along the blade
			const x1 = x0 + (sw.outX + sw.alongX * side) * dist;
			const y1 = y0 + (sw.outY + sw.alongY * side) * dist;
			const ring = fish.filter((f) => f.orbit).map((f) => f.variety);
			const kinds = ring.length ? ring : (C.entenKoi ?? DEFAULT_ENTEN_KOI);
			const len = 96 + rand() * 24;
			const h = Math.atan2(y1 - y0, x1 - x0);
			const f = makeFish(rand, "koi", len, x0, y0, h, false, kinds[Math.floor(rand() * kinds.length)]);
			f.leapKoi = true;
			f.speed = 42 + rand() * 12; // brisk for a koi (×1.4 once it heads off)
			f.depthBase = f.depth = 0;
			const path: number[] = [];
			for (let d = Math.ceil(len * 1.3); d >= 0; d -= 3) path.push(x0 - Math.cos(h) * d, y0 - Math.sin(h) * d);
			f.path = path;
			f.leap = { t: 0, T: 0.55 + rand() * 0.2, x0, y0, x1, y1, len0: len };
			fish.push(f);
			addWave(x0, y0, 0.35, 30, 1.2);
		};
		const stepLeap = (f: Fish, dt: number, speedMul: number) => {
			const l = f.leap!;
			l.t += dt * speedMul;
			const u = Math.min(1, l.t / l.T);
			const e = 1 - (1 - u) * (1 - u) * 0.6 - 0.4 * (1 - u); // quick out, easing at the end
			const lift = Math.sin(Math.PI * u); // height of the jump: it looks bigger and brighter in the air
			const px = f.x;
			const py = f.y;
			f.x = l.x0 + (l.x1 - l.x0) * e;
			f.y = l.y0 + (l.y1 - l.y0) * e - lift * 14;
			f.length = l.len0 * (1 + 0.3 * lift);
			f.surface = lift;
			const mv = Math.hypot(f.x - px, f.y - py);
			if (mv > 1e-3) f.heading = Math.atan2(f.y - py, f.x - px) * 0.3 + Math.atan2(l.y1 - l.y0, l.x1 - l.x0) * 0.7;
			f.v = mv / Math.max(dt * speedMul, 1e-4);
			bodyUpdate(f, dt, speedMul, 0.9, false, false);
			if (u < 1) return;
			// the splash where it lands, then it swims off to a random border
			f.leap = undefined;
			f.length = l.len0;
			f.surface = 0;
			f.heading = Math.atan2(l.y1 - l.y0, l.x1 - l.x0);
			addWave(f.x, f.y, 0.75, 40, 1.8);
			if (hasDecor && D.ripples && ripples.length < 24) ripples.push({ x: f.x, y: f.y, r0: 4, age: 0 });
			for (let k = 0; k < 3; k++)
				bubbles.push({
					x: f.x + (rand() - 0.5) * 24,
					y: f.y + (rand() - 0.5) * 16,
					vy: 14 + rand() * 12,
					phase: rand() * 10,
					age: 0,
					life: 0.8 + rand() * 0.6,
				});
			const edge = Math.floor(rand() * 4);
			const far = 240;
			const tx = edge === 0 ? -far : edge === 1 ? W + far : rand() * W;
			const ty = edge === 2 ? -far : edge === 3 ? H + far : rand() * H;
			sendAway(f, fish, tx, ty);
			f.mode = "burst";
			f.vTarget = f.speed * 1.5;
			f.modeLeft = 0.6;
		};
		const spawnJoiner = () => {
			const g = orbitGeom();
			const dir = live.current.entenDirection === "ccw" ? -1 : 1;
			const side = Math.floor(rand() * 4);
			const x = side === 1 ? W + 90 : side === 3 ? -90 : 60 + rand() * (W - 120);
			const y = side === 0 ? -90 : side === 2 ? H + 90 : 60 + rand() * (H - 120);
			// the slot: the biggest gap on the ring, preferring one near where it comes in
			const fr = fish
				.filter((f) => f.orbit)
				.map((f) => ((f.orbit!.target % 1) + 1) % 1)
				.sort((a, b) => a - b);
			let mid = rand();
			let best = -1e9;
			for (let k = 0; k < fr.length; k++) {
				const next = k + 1 < fr.length ? fr[k + 1] : fr[0] + 1;
				const m = fr[k] + (next - fr[k]) / 2;
				const [qx, qy] = orbitPoint(g, ringAngle + dir * m * Math.PI * 2, 0, t);
				const sc = (next - fr[k]) * 2 - Math.hypot(qx - x, qy - y) / Math.max(W, H);
				if (sc > best) {
					best = sc;
					mid = m;
				}
			}
			const len = entenLength() * 0.97;
			const h = Math.atan2(g.cy - y, g.cx - x);
			// a variety that isn't already on the ring and isn't the one just taken
			const present = new Set(fish.filter((q) => q.orbit).map((q) => q.variety));
			const choices = KOI_VARIETIES.filter((v) => !present.has(v) && v !== lastTakenVariety);
			const pickFrom = choices.length ? choices : KOI_VARIETIES;
			const f = makeFish(rand, "koi", len, x, y, h, false, pickFrom[Math.floor(rand() * pickFrom.length)]);
			f.butterfly = true;
			f.depthBase = f.depth = 0;
			f.speed = f.v = f.prevV = live.current.entenSpeed;
			const path: number[] = [];
			for (let d = Math.ceil(len * 1.3); d >= 0; d -= 3) path.push(x - Math.cos(h) * d, y - Math.sin(h) * d);
			f.path = path;
			f.heading = h;
			f.orbit = { i: Math.max(0, ...fish.map((q) => q.orbit?.i ?? 0)) + 1, angle: 0, frac: mid, target: mid, joining: true, off: null };
			fish.push(f);
			respace();
		};
		const stepEgg = (dt: number, speedMul: number) => {
			const cfg = eggConfig();
			const now = performance.now();
			stepFinale(dt, speedMul, cfg);
			stepPerch(dt, speedMul);
			stepLeaps(dt, speedMul);
			if (!bird && respawnIn < 0 && !fish.some((f) => f.orbit?.joining)) {
				if (eggRunning) {
					// the new koi has joined: the idle clock starts over
					eggRunning = false;
					eggRest = now;
				}
				if (cfg && !reduceMotion.matches && !finaleDone && (eggForce || now - Math.max(lastActive, eggRest) >= cfg.idleMs)) {
					eggForce = false;
					if (finaleDue()) startFinale();
					else if (startBird()) eggRunning = true;
				}
			}
			if (respawnIn >= 0) {
				respawnIn -= dt * speedMul;
				if (respawnIn < 0) spawnJoiner();
			}
			const b = bird;
			if (!b) return;
			const sd = dt * speedMul;
			b.t += sd;
			const px = b.x;
			const py = b.y;
			const prey = b.prey!;
			if (b.state === "in") {
				// a swoop: a curve from off-screen down onto the koi (which keeps moving), gliding in the middle, flaring at the end
				const T = 2.6;
				const u = Math.min(1, b.t / T);
				const e = smoothstep(0, 1, u);
				const q = 1 - e;
				b.x = q * q * b.sx + 2 * q * e * b.cx + e * e * prey.x;
				b.y = q * q * b.sy + 2 * q * e * b.cy + e * e * prey.y;
				b.alt = 1 - 0.95 * smoothstep(0.35, 1, u);
				b.flap = u < 0.3 ? 1 : u < 0.75 ? 0.3 : 1;
				b.phase += sd * (u < 0.3 ? 9 : u < 0.75 ? 3 : 13);
				if (u >= 1) {
					b.state = "grab";
					b.t = 0;
					// the strike: a splash and the koi is lifted out of the ring
					addWave(prey.x, prey.y, 1, 50, 2.8);
					addWave(prey.x + 14, prey.y - 8, 0.7, 34, 2.2);
					if (hasDecor && D.ripples && ripples.length < 24) ripples.push({ x: prey.x, y: prey.y, r0: 6, age: 0 });
					for (let k = 0; k < 6; k++)
						bubbles.push({
							x: prey.x + (rand() - 0.5) * 50,
							y: prey.y + (rand() - 0.5) * 30,
							vy: 20 + rand() * 20,
							phase: rand() * 10,
							age: 0,
							life: 1.2 + rand(),
						});
					prey.orbit = null;
					prey.carried = { len0: prey.length };
					takenCount++;
					lastTakenVariety = prey.variety;
					respace();
					respawnIn = (cfg?.respawnMs ?? 5000) / 1000;
				}
			} else if (b.state === "grab") {
				// a beat of hard flapping right at the water, then up and away
				b.flap = 1;
				b.phase += sd * 15;
				b.x += Math.cos(b.heading) * 30 * sd;
				b.y += Math.sin(b.heading) * 30 * sd;
				b.alt = 0.05;
				if (b.t > 0.55) {
					b.state = "out";
					b.t = 0;
					const g = orbitGeom();
					// away from the middle, roughly the way it was already going
					const a0 = Math.atan2(b.y - g.cy, b.x - g.cx);
					const a = Math.atan2(Math.sin(a0) + Math.sin(b.heading) * 0.8, Math.cos(a0) + Math.cos(b.heading) * 0.8);
					b.ex = b.x + Math.cos(a) * (W + H);
					b.ey = b.y + Math.sin(a) * (W + H) - H * 0.3;
				}
			} else {
				const want = Math.atan2(b.ey - b.y, b.ex - b.x);
				const turn = clamp(wrapAngle(want - b.heading), -1.4 * sd, 1.4 * sd);
				const v = 50 + 400 * smoothstep(0, 1.8, b.t);
				const hd = b.heading + turn;
				b.x += Math.cos(hd) * v * sd;
				b.y += Math.sin(hd) * v * sd;
				b.alt = Math.min(1, 0.05 + b.t * 0.55);
				b.flap = 1 - 0.25 * smoothstep(1, 2.5, b.t);
				b.phase += sd * 12;
				const m = 420;
				if (b.x < -m || b.y < -m || b.x > W + m || b.y > H + m) {
					const k = fish.indexOf(prey);
					if (k >= 0) fish.splice(k, 1);
					bird = null;
					return;
				}
			}
			const mv = Math.hypot(b.x - px, b.y - py);
			if (mv > 0.05 && b.state !== "grab") b.heading += wrapAngle(Math.atan2(b.y - py, b.x - px) - b.heading) * Math.min(1, sd * 8);
			if (prey.carried) {
				// the koi hangs in its talons, wriggling, folding its fins as it leaves the water
				prey.length = lerp(prey.carried.len0, prey.carried.len0 * 0.68, smoothstep(0, 0.9, b.state === "grab" ? b.t : 0.55 + b.t));
				// gripped by the head under the body, so most of the koi trails out behind and wriggles
				const back = prey.length * 0.42;
				prey.x = b.x - Math.cos(b.heading) * back;
				prey.y = b.y - Math.sin(b.heading) * back;
				prey.v = Math.max(40, mv / Math.max(sd, 1e-4));
				prey.angVel = 0;
				prey.heading = b.heading;
				prey.phase += sd * 9;
				bodyUpdate(prey, dt, speedMul, 1.5, false, false);
			}
		};

		// ------------------------------------------------ Kagurabachi kanji easter egg: the minnows write the blades' names
		const kanjiConfig = () => {
			const L = live.current;
			const v = L.kanjiEgg;
			if (v === false || C.enten) return null;
			const o: KanjiEggOptions = typeof v === "object" ? v : {};
			const trigger = o.trigger ?? "variant-full";
			const explicit = v !== undefined;
			const ok =
				trigger === "always" ||
				(trigger === "water-high" && L.waterIntensity === "high") ||
				(trigger === "variant-full" && (L.variant === "full" || (explicit && C.schools > 0)));
			if (!ok) return null;
			return {
				idleMs: Math.max(0, o.idleMs ?? 15000),
				holdMs: Math.max(800, o.holdMs ?? 4500),
				blades: resolveBlades(o.blades),
				fish: o.fish,
				finaleMs: o.finaleMs === false || o.finaleMs === 0 ? 0 : Math.max(1, o.finaleMs ?? 60000),
				turtles: clamp(Math.round(o.turtles ?? 10), 0, 24),
				captions: o.captions === undefined ? ("kanji" as const) : o.captions,
			};
		};
		type KPhase = "off" | "gather" | "hold" | "scatter";
		/** the blade the next formation starts with: an interrupted run picks up after the last kanji shown */
		let kNext = 0;
		const kegg = {
			phase: "off" as KPhase,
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
		};
		let kForce = false;
		let kRokuForce = false;
		// ---- the 六平 ending's sea turtles
		const turtles: Turtle[] = [];
		let turtleClock = 0;
		const turtleSpawn = () => {
			const len = 190 + rand() * 50;
			const kx = kegg.x0 + kegg.size / 2;
			const nearKanji = (x: number, y: number) =>
				Math.abs(x - kx) < kegg.size * 0.5 + len * 0.6 && y > kegg.y0 - len * 0.5 && y < kegg.y0 + kegg.size * 2 + len * 0.5;
			const tu: Turtle = { x: 0, y: 0, heading: 0, len, phase: rand() * 6, vis: 1, v: 20 + rand() * 12, state: "swim", t: 0, turn: 0, exitA: 0 };
			if (rand() < 0.5) {
				// pops up from below with rings and a few bubbles
				for (let k = 0; k < 24; k++) {
					const mg = len * 0.6 + Math.min(W, H) * 0.1;
					tu.x = mg + rand() * Math.max(1, W - 2 * mg);
					tu.y = mg + rand() * Math.max(1, H - 2 * mg);
					if (!nearKanji(tu.x, tu.y) && !(Math.abs(tu.x - W / 2) < W * 0.2 && Math.abs(tu.y - H / 2) < H * 0.16)) break;
				}
				tu.heading = rand() * Math.PI * 2;
				tu.vis = 0;
				tu.t = 5;
				addWave(tu.x, tu.y, 0.9, 40, 2.6);
				addWave(tu.x + 12, tu.y - 8, 0.6, 30, 2.0);
				for (let k = 0; k < 5; k++)
					bubbles.push({
						x: tu.x + (rand() - 0.5) * 60,
						y: tu.y + (rand() - 0.5) * 40,
						vy: 16 + rand() * 16,
						phase: rand() * 10,
						age: 0,
						life: 1.2 + rand(),
					});
			} else {
				// swims in from an edge
				const side = Math.floor(rand() * 4);
				tu.x = side === 1 ? W + len : side === 3 ? -len : len + rand() * (W - 2 * len);
				tu.y = side === 0 ? -len : side === 2 ? H + len : len + rand() * (H - 2 * len);
				tu.heading = Math.atan2(H * (0.2 + rand() * 0.6) - tu.y, W * (0.15 + rand() * 0.7) - tu.x);
			}
			turtles.push(tu);
		};
		const turtlesLeave = () => {
			for (const tu of turtles) {
				if (tu.state !== "swim") continue;
				if (rand() < 0.5) {
					tu.state = "dive";
					addWave(tu.x, tu.y, 0.7, 34, 2.2);
				} else {
					tu.state = "off";
					const d = [tu.x, W - tu.x, tu.y, H - tu.y];
					const m = d.indexOf(Math.min(...d));
					tu.exitA = [Math.PI, 0, -Math.PI / 2, Math.PI / 2][m];
				}
			}
		};
		const stepTurtles = (dt: number, speedMul: number) => {
			const sd = dt * speedMul;
			for (let k = turtles.length - 1; k >= 0; k--) {
				const tu = turtles[k];
				tu.t += sd;
				tu.phase += sd * (tu.state === "swim" ? 1.9 : 3.4);
				const stroke = Math.max(0, Math.sin(tu.phase));
				const v = tu.v * (0.6 + 0.65 * stroke) * (tu.state === "off" ? 2.4 : tu.state === "dive" ? 1.3 : 1);
				let steer = 0;
				if (tu.state === "swim") {
					tu.vis = Math.min(1, tu.vis + sd / 1.8);
					tu.turn = (tu.turn + (rand() - 0.5) * sd * 0.8) * Math.exp(-sd * 0.4);
					steer = tu.turn;
					// stay clear of the edges (and the border effect's band)
					const m = tu.len * 0.6 + Math.min(W, H) * 0.1;
					if (tu.t > 3 && (tu.x < m || tu.x > W - m || tu.y < m || tu.y > H - m))
						steer += clamp(wrapAngle(Math.atan2(H / 2 - tu.y, W / 2 - tu.x) - tu.heading), -1, 1) * 1.2;
					if (kegg.phase !== "off") {
						// keep off the kanji
						const kx = kegg.x0 + kegg.size / 2;
						if (
							Math.abs(tu.x - kx) < kegg.size * 0.5 + tu.len * 0.6 &&
							tu.y > kegg.y0 - tu.len * 0.5 &&
							tu.y < kegg.y0 + kegg.size * 2 + tu.len * 0.5
						)
							steer += clamp(wrapAngle((tu.x < kx ? Math.PI : 0) - tu.heading), -1, 1) * 0.8;
					}
				} else if (tu.state === "dive") {
					tu.vis -= sd / 1.6;
				} else steer = clamp(wrapAngle(tu.exitA - tu.heading), -1, 1) * 1.2;
				tu.heading += clamp(steer, -0.7, 0.7) * sd;
				tu.x += Math.cos(tu.heading) * v * sd;
				tu.y += Math.sin(tu.heading) * v * sd;
				const off = tu.x < -tu.len * 1.2 || tu.x > W + tu.len * 1.2 || tu.y < -tu.len * 1.2 || tu.y > H + tu.len * 1.2;
				if (tu.vis <= 0 || (off && tu.state !== "swim") || (off && tu.t > 40)) turtles.splice(k, 1);
			}
		};
		const kLayout = () => {
			// two kanji stacked in one tall column, beside the page's centre UI (left and right in turn)
			const size = Math.min(H * 0.41, W * 0.3);
			kegg.size = size;
			const side = kegg.idx % 2 === 0 ? -1 : 1;
			const cx = W / 2 + side * Math.max(W * 0.3, Math.min(W * 0.34, W / 2 - size * 0.7));
			kegg.x0 = cx - size / 2;
			kegg.y0 = H / 2 - size;
		};
		const kAssign = () => {
			const bl = kegg.roku ? ROKUHIRA : kegg.blades[kegg.idx % kegg.blades.length];
			kegg.blade = bl;
			kLayout();
			const ms = kegg.members;
			const { pts, spacing } = kanjiTargets(bl.kanji, ms.length, kegg.x0, kegg.y0, kegg.size, 7 + kegg.idx);
			kegg.flen = clamp(spacing * 1.75, 22, 48);
			// outer targets choose first, each takes the nearest free fish
			const cx = kegg.x0 + kegg.size / 2;
			const cy = H / 2;
			const order = pts.map((_, i) => i).sort((a, b) => Math.hypot(pts[b].x - cx, pts[b].y - cy) - Math.hypot(pts[a].x - cx, pts[a].y - cy));
			const used = new Uint8Array(ms.length);
			for (const ti of order) {
				const p = pts[ti];
				let bi = -1;
				let bd = Infinity;
				for (let j = 0; j < ms.length; j++) {
					if (used[j]) continue;
					const d = (ms[j].x - p.x) ** 2 + (ms[j].y - p.y) ** 2;
					if (d < bd) {
						bd = d;
						bi = j;
					}
				}
				if (bi < 0) break;
				used[bi] = 1;
				const k = ms[bi].kj!;
				// all fish on a stroke face the same way: rightwards, or down for vertical strokes
				let th = wrapAngle(p.th);
				if (th <= -Math.PI / 2 || th > Math.PI / 2) th = wrapAngle(th + Math.PI);
				k.tx = p.x;
				k.ty = p.y;
				k.th = th;
				k.settled = false;
			}
			kegg.ver++;
			notify({ egg: "kanji", active: true, blade: bl.id });
		};
		const kStart = (cfg: NonNullable<ReturnType<typeof kanjiConfig>>) => {
			const want = Math.round(clamp(cfg.fish ?? (W * H) / 14000, 40, 170));
			const pool = fish.filter((f) => f.species === "minnow" && !f.ghost && !f.kjExit);
			const ms = pool.slice(0, want);
			while (ms.length < want) {
				// extra minnows swim in from the edges
				const pl = placement(rand, W, H, 60, false);
				const f = makeFish(rand, "minnow", 80 + rand() * 35, pl.x, pl.y, pl.heading, false);
				f.depthBase = f.depth = 0.15 + rand() * 0.2;
				fish.push(f);
				ms.push(f);
			}
			for (const f of ms) {
				const len0 = f.lenTo ?? f.length;
				f.lenTo = undefined;
				f.kj = { tx: f.x, ty: f.y, th: f.heading, sx: f.x, sy: f.y, len0, extra: !pool.includes(f), settled: false, ph: rand() * Math.PI * 2 };
			}
			kegg.members = ms;
			kegg.blades = cfg.blades;
			kegg.holdMs = cfg.holdMs;
			kegg.idx = kNext % Math.max(1, cfg.blades.length);
			kegg.roku = kRokuForce;
			kRokuForce = false;
			kegg.phase = "gather";
			kegg.t = 0;
			kegg.start = performance.now();
			kAssign();
		};
		const kRelease = () => {
			kNext = kegg.idx + (kegg.phase === "gather" ? 0 : 1);
			for (const f of kegg.members) {
				const k = f.kj;
				if (!k) continue;
				f.kj = undefined;
				f.lenTo = k.len0;
				f.mode = "burst";
				f.vTarget = f.speed * 1.6;
				f.v = Math.max(f.v, f.speed);
				f.modeLeft = 0.8;
				if (k.extra) {
					// the extra minnows swim back out and are gone
					f.kjExit = true;
					f.exiting = true;
					const a = Math.atan2(f.y - H / 2, f.x - W / 2) + (rand() - 0.5) * 0.6;
					f.tx = f.x + Math.cos(a) * (W + H);
					f.ty = f.y + Math.sin(a) * (W + H);
					f.retargetIn = 1e9;
				} else startle(f, W / 2, H / 2, rand, 0.6);
			}
			kegg.members = [];
			kegg.phase = "off";
			kegg.roku = false;
			turtlesLeave();
			notify({ egg: "kanji", active: false });
		};
		const stepKanji = (dt: number, speedMul: number) => {
			const cfg = kanjiConfig();
			const now = performance.now();
			const sd = dt * speedMul;
			if (kegg.phase === "off") {
				kegg.vis = Math.max(0, kegg.vis - dt * 1.2);
				if (cfg && !reduceMotion.matches && (kForce || now - lastActive >= cfg.idleMs)) {
					kForce = false;
					kStart(cfg);
				}
				return;
			}
			// any activity (or the egg being switched off) scatters the formation and restarts the idle clock
			if (!cfg || lastActive > kegg.start) {
				kRelease();
				return;
			}
			kegg.t += sd;
			const n = kegg.members.length;
			let settled = 0;
			for (const f of kegg.members) if (f.kj?.settled) settled++;
			const frac = settled / Math.max(1, n);
			let want = 0;
			if (kegg.phase === "gather") {
				want = smoothstep(0.35, 0.95, frac);
				if (frac > 0.94 || kegg.t > 8) {
					kegg.phase = "hold";
					kegg.t = 0;
					turtleClock = 1.6;
				}
			} else if (kegg.phase === "hold") {
				want = 1;
				if (kegg.roku) {
					// 六平 stays until there is activity; sea turtles turn up now and then
					turtleClock -= sd;
					if (turtleClock <= 0) {
						if (turtles.filter((q) => q.state === "swim").length < cfg.turtles) turtleSpawn();
						turtleClock = 2.5 + rand() * 3.5;
					}
				} else if (kegg.t > kegg.holdMs / 1000) {
					kegg.phase = "scatter";
					kegg.t = 0;
					// a burst outward from the column, then on to the next blade
					const cx = kegg.x0 + kegg.size / 2;
					const cy = H / 2;
					for (const f of kegg.members) {
						const k = f.kj!;
						const a = Math.atan2(f.y - cy, f.x - cx) + (rand() - 0.5) * 1.2;
						const d = 110 + rand() * 170;
						k.sx = clamp(f.x + Math.cos(a) * d, 30, W - 30);
						k.sy = clamp(f.y + Math.sin(a) * d, 30, H - 30);
						k.settled = false;
					}
				}
			} else if (kegg.phase === "scatter") {
				want = 0;
				if (kegg.t > 1.5) {
					// after a minute of idle the cycle ends with 六平
					if (cfg.finaleMs && now - lastActive >= cfg.finaleMs) kegg.roku = true;
					else kegg.idx++;
					kegg.phase = "gather";
					kegg.t = 0;
					kAssign();
				}
			}
			kegg.vis += (want - kegg.vis) * Math.min(1, dt * 2.2);
		};
		/** one formation fish: swim to its spot on the stroke, then hold there, gently wobbling, lying along the stroke */
		const stepKanjiFish = (f: Fish, dt: number, speedMul: number) => {
			const k = f.kj!;
			const sd = dt * speedMul;
			const scatter = kegg.phase === "scatter";
			f.length += ((scatter ? Math.max(kegg.flen, k.len0 * 0.55) : kegg.flen) - f.length) * Math.min(1, sd * 1.6);
			const L = f.length;
			const tx = scatter ? k.sx : k.tx + Math.cos(k.th) * L * 0.42;
			const ty = scatter ? k.sy : k.ty + Math.sin(k.th) * L * 0.42;
			const dist = Math.hypot(tx - f.x, ty - f.y);
			if (!k.settled && !scatter && dist < 6) k.settled = true;
			if (k.settled) {
				f.heading += wrapAngle(k.th - f.heading) * Math.min(1, sd * 4);
				const wob = Math.sin(t * 1.9 + k.ph) * 1.6;
				const surge = Math.sin(t * 1.3 + k.ph * 1.7) * 1.2;
				const nx = -Math.sin(k.th);
				const ny = Math.cos(k.th);
				f.x += (tx + nx * wob + Math.cos(k.th) * surge - f.x) * Math.min(1, sd * 8);
				f.y += (ty + ny * wob + Math.sin(k.th) * surge - f.y) * Math.min(1, sd * 8);
				f.v = 26;
				f.angVel = 0;
			} else {
				const want = Math.atan2(ty - f.y, tx - f.x);
				if (dist < 22) {
					// the last stretch: glide straight in
					f.x += (tx - f.x) * Math.min(1, sd * 5);
					f.y += (ty - f.y) * Math.min(1, sd * 5);
					f.heading += wrapAngle(want - f.heading) * Math.min(1, sd * 6);
					f.v = dist * 5;
				} else {
					const turnMax = (dist < 80 ? 8 : 4.5) * sd;
					f.heading += clamp(wrapAngle(want - f.heading), -turnMax, turnMax);
					const v = clamp(dist * 2.2, 60, scatter ? 230 : 300);
					f.x += Math.cos(f.heading) * v * sd;
					f.y += Math.sin(f.heading) * v * sd;
					f.v = v;
				}
				f.angVel = 0;
			}
			bodyUpdate(f, dt, speedMul, k.settled ? 0.55 : 1.0, false, false);
			if (k.settled) {
				// hold the body straight along the stroke (the tail beat still waves it)
				const pth: number[] = [];
				const cx = Math.cos(f.heading);
				const cy = Math.sin(f.heading);
				for (let d = Math.ceil(L * 1.3); d >= 0; d -= 2) pth.push(f.x - cx * d, f.y - cy * d);
				f.path = pth;
			}
		};

		const stepEnten = (f: Fish, dt: number, speedMul: number) => {
			const o = f.orbit!;
			const g = orbitGeom();
			// the shared ring angle moves (in step); each koi just holds its slot on it (and eases to a new one after a re-spacing)
			// never faster than +70% / slower than −40% of the ring's own speed, so nobody swims backwards
			const turnRate = (live.current.entenSpeed * dt * speedMul) / (Math.PI * (g.rx + g.ry));
			o.frac += clamp((o.target - o.frac) * Math.min(1, dt * speedMul * 0.75), -0.4 * turnRate, 0.7 * turnRate);
			o.angle = entenSlot(o, t);
			const [tx, ty] = orbitPoint(g, o.angle, o.i, t);
			if (o.joining) {
				stepJoin(f, tx, ty, dt, speedMul);
				return;
			}
			const dx = tx - f.x;
			const dy = ty - f.y;
			const dist = Math.hypot(dx, dy);
			if (dist > 1e-3) {
				const h = Math.atan2(dy, dx);
				const dh = wrapAngle(h - f.heading);
				f.angVel += (dh / Math.max(dt, 1e-3) / Math.max(speedMul, 0.05) - f.angVel) * Math.min(1, dt * 6);
				f.heading = h;
			}
			f.x = tx;
			f.y = ty;
			f.v = dist / Math.max(dt * speedMul, 1e-4);
			// gentle beats: a little stronger while a koi surges ahead in its slot, near-glide as it eases back
			const surging = Math.cos(t * 0.43 + o.i * 2.4);
			bodyUpdate(f, dt, speedMul, 0.36 + 0.16 * Math.max(0, surging), surging < -0.6, false);
		};

		const step = (dt: number, speedMul: number) => {
			t += dt;
			const decay = Math.exp(-dt / 0.3);
			for (let i = 0; i < trail.length; i++) trail[i] *= decay;
			// the current slowly turns and changes strength
			current.x = 5 * Math.cos(t * 0.021) + 2 * Math.sin(t * 0.057);
			current.y = 3.5 * Math.sin(t * 0.017 + 1);
			events.length = 0;
			// while the minnows hold a kanji, the other fish swim around the column instead of through it
			const kObs: Obstacle[] =
				kegg.phase === "off"
					? []
					: [0.5, 1.5].map((q) => ({ x: kegg.x0 + kegg.size / 2, y: kegg.y0 + kegg.size * q, r: kegg.size * 0.62, firm: 1 }));
			const world: World = {
				w: W,
				h: H,
				rand,
				schools,
				obstacles: kObs.length ? [...obstacles, ...kObs] : obstacles,
				pointer: live.current.interactive ? pointer : null,
				pads: pond.lilies,
				current,
				events,
			};
			for (const f of fish) {
				// a point ~45% down the body, from the head's path
				const pth = f.path;
				let acc = 0;
				let mx = f.x;
				let my = f.y;
				for (let i = pth.length - 2; i >= 2; i -= 2) {
					acc += Math.hypot(pth[i] - pth[i - 2], pth[i + 1] - pth[i - 1]);
					mx = pth[i - 2];
					my = pth[i - 1];
					if (acc > f.length * 0.45) break;
				}
				f.midX = mx;
				f.midY = my;
			}
			// school aggregates (centroid, mean heading), goals, and the occasional startle
			for (const sc of schools.values()) {
				sc.cx = sc.cy = sc.hx = sc.hy = 0;
				sc.n = 0;
			}
			for (const f of fish) {
				const sc = f.group >= 0 ? schools.get(f.group) : undefined;
				if (!sc) continue;
				sc.cx += f.x;
				sc.cy += f.y;
				sc.hx += Math.cos(f.heading);
				sc.hy += Math.sin(f.heading);
				sc.n++;
			}
			for (const sc of schools.values()) {
				if (!sc.n) continue;
				sc.cx /= sc.n;
				sc.cy /= sc.n;
				sc.retargetIn -= dt;
				sc.calm -= dt;
				if (sc.retargetIn <= 0 || (!sc.exiting && Math.hypot(sc.tx - sc.cx, sc.ty - sc.cy) < 90)) {
					const wp = pickWaypoint({ x: sc.cx, y: sc.cy, heading: Math.atan2(sc.hy, sc.hx) }, rand, W, H, fish);
					sc.tx = wp.x;
					sc.ty = wp.y;
					sc.exiting = wp.exiting;
					sc.retargetIn = 5 + rand() * 5;
				}
				// startle: a shark close by, or now and then for no visible reason
				const shark = fish.find((o) => isShark(o.species) && Math.hypot(o.x - sc.cx, o.y - sc.cy) < o.length * 0.9);
				if (sc.calm <= 0 && (shark || rand() < dt / 14)) {
					sc.calm = 6 + rand() * 8;
					for (const f of fish) if (f.group === sc.id) startle(f, shark ? shark.x : sc.cx, shark ? shark.y : sc.cy, rand);
				}
			}
			if (C.enten) {
				const g = orbitGeom();
				const v = live.current.entenSpeed * (1 + 0.06 * Math.sin(t * 0.17));
				ringAngle += ((live.current.entenDirection === "ccw" ? -1 : 1) * v * dt * speedMul) / ((g.rx + g.ry) / 2);
			}
			if (C.enten) stepEgg(dt, speedMul);
			else stepKanji(dt, speedMul);
			if (turtles.length) stepTurtles(dt, speedMul);
			for (const list of [fish, ghosts]) {
				for (const s of list) {
					if (s.carried) continue;
					if (s.leap) stepLeap(s, dt, speedMul);
					else if (s.kj) stepKanjiFish(s, dt, speedMul);
					else if (s.orbit) stepEnten(s, dt, speedMul);
					else stepFish(s, dt, speedMul, world, list);
					if (s.lenTo !== undefined) {
						// back to full size after the kanji egg
						s.length += (s.lenTo - s.length) * Math.min(1, dt * 1.2);
						if (Math.abs(s.lenTo - s.length) < 0.5) {
							s.length = s.lenTo;
							s.lenTo = undefined;
						}
					}
					// slow drift up and down in the water column
					s.depth = clamp(s.depthBase + 0.12 * Math.sin(t * 0.06 + s.length), 0, 1) * (1 - s.surface);
				}
				// respawn solo fish that left; schools respawn together once all members are out
				const out = (s: Fish) => {
					const m = s.length * 1.2;
					return s.x < -m || s.y < -m || s.x > W + m || s.y > H + m;
				};
				for (let k = 0; k < list.length; k++) {
					const s = list[k];
					if (s.orbit || s.carried || s.kj) continue;
					if (s.kjExit) {
						if (out(s)) list.splice(k--, 1);
						continue;
					}
					if (s.group < 0) {
						if (out(s)) {
							const sp = s.ghost || isShark(s.species) ? sharkSpecies[Math.floor(rand() * sharkSpecies.length)] : s.species;
							const fresh = spawn(sp, s.ghost, false)[0];
							list[k] = fresh;
							for (const o of list) if (o.leader === s) o.leader = null;
							if (sp === "koi" && rand() < 0.5) {
								// a newcomer often swims over to join a lone koi
								const lone = list.filter(
									(o) => o.species === "koi" && !o.orbit && !o.leader && o !== fresh && !list.some((q) => q.leader === o),
								);
								if (lone.length) {
									fresh.leader = lone[Math.floor(rand() * lone.length)];
									fresh.followSide = rand() < 0.5 ? -1 : 1;
								}
							}
						}
					} else {
						const members = list.filter((m) => m.group === s.group);
						if (members[0] === s && members.every(out)) {
							schools.delete(s.group);
							const fresh = spawn(s.species, s.ghost, false, members.length);
							let j = 0;
							for (let q = 0; q < list.length; q++) if (list[q].group === s.group) list[q] = fresh[j++];
						}
					}
				}
			}
			if (pointer.active) {
				pointer.vx *= Math.exp(-dt * 8);
				pointer.vy *= Math.exp(-dt * 8);
			}
			if (simRef.current) {
				simRef.current.fish = fish;
				simRef.current.ghosts = ghosts;
				simRef.current.schools = schools;
				simRef.current.t = t;
				simRef.current.ring = ringAngle;
			}
			// pond life
			if (D.bubbles && pond.sources.length) {
				bubbleClock -= dt;
				if (bubbleClock <= 0) {
					bubbleClock = 0.25 + rand() * 0.6;
					const [sx, sy] = pond.sources[Math.floor(rand() * pond.sources.length)];
					const n = 1 + Math.floor(rand() * 3);
					for (let k = 0; k < n; k++)
						bubbles.push({
							x: clamp(sx + (rand() - 0.5) * 60, 4, W - 4),
							y: clamp(sy + (rand() - 0.5) * 30, 4, H - 4) + k * 14,
							vy: 16 + rand() * 18,
							phase: rand() * 10,
							age: 0,
							life: 2.5 + rand() * 3,
						});
				}
			}
			for (let k = bubbles.length - 1; k >= 0; k--) {
				const b = bubbles[k];
				b.age += dt;
				b.y -= b.vy * dt;
				b.x += Math.sin(t * 2.2 + b.phase) * 9 * dt;
				if (b.age > b.life) bubbles.splice(k, 1);
			}
			if (D.ripples && pond.lilies.length) {
				rippleClock -= dt;
				if (rippleClock <= 0) {
					rippleClock = (1.6 + rand() * 2.2) / (pond.level >= 3 ? 1.8 : pond.level === 2 ? 1.3 : 1);
					const l = pond.lilies[Math.floor(rand() * pond.lilies.length)];
					if (pond.level >= 3 && rand() < 0.35) {
						// a drop or an insect touching open water
						const x = rand() * W;
						const y = rand() * H;
						ripples.push({ x, y, r0: 4, age: 0 });
					} else ripples.push({ x: l.x, y: l.y, r0: l.r + 6, age: 0 });
				}
			}
			// koi touching the surface: a small ring and a bubble or two
			for (const e of events) {
				if (hasDecor && D.ripples && ripples.length < 24) ripples.push({ x: e.x, y: e.y, r0: 5, age: 0.9 });
				addWave(e.x, e.y, 0.8, 32, 2.2); // a koi touching the surface
				const n = 1 + Math.floor(rand() * 2);
				for (let k = 0; k < n; k++)
					bubbles.push({
						x: e.x + (rand() - 0.5) * 14,
						y: e.y + (rand() - 0.5) * 10,
						vy: 6 + rand() * 8,
						phase: rand() * 10,
						age: 0,
						life: 0.8 + rand() * 0.8,
					});
			}
			// petals drift on the current and slowly sink
			if (D.petals && pond.level >= 2) {
				petalClock -= dt;
				const max = pond.level >= 3 ? 10 : 4;
				if (petalClock <= 0) {
					petalClock = pond.level >= 3 ? 1.2 + rand() * 1.5 : 3 + rand() * 3;
					const fl = pond.lilies.filter((l) => l.flower);
					if (petals.length < max && fl.length) {
						const l = fl[Math.floor(rand() * fl.length)];
						const pt = {
							x: l.x + (rand() - 0.5) * l.r,
							y: l.y + (rand() - 0.5) * l.r,
							rot: rand() * Math.PI,
							vr: (rand() - 0.5) * 0.6,
							color: l.flower!.color,
							age: 0,
							life: 14 + rand() * 12,
							phase: rand() * 10,
						};
						petals.push(pt);
						addWave(pt.x, pt.y, 0.32, 22, 1.5); // a petal lands
					}
				}
			}
			for (let k = petals.length - 1; k >= 0; k--) {
				const pt = petals[k];
				pt.age += dt;
				pt.x += (current.x * 2.2 + Math.sin(t * 0.4 + pt.phase) * 5) * dt;
				pt.y += (current.y * 2.2 + Math.cos(t * 0.33 + pt.phase) * 4) * dt;
				pt.rot += pt.vr * dt;
				if (pt.age > pt.life || pt.x < -20 || pt.y < -20 || pt.x > W + 20 || pt.y > H + 20) petals.splice(k, 1);
			}
			// dragonflies: dart, hover, dart again; they avoid the overlay
			for (const d of dragonflies) {
				d.phase += dt;
				if (d.rest > 0) {
					d.rest -= dt;
					d.x += Math.sin(d.phase * 3.1) * 6 * dt;
					d.y += Math.cos(d.phase * 2.3) * 4 * dt;
					if (d.rest <= 0) {
						for (let k = 0; k < 8; k++) {
							d.tx = W * (0.03 + rand() * 0.94);
							d.ty = H * (0.05 + rand() * 0.9);
							const inSafe =
								d.tx > safe.x * W - 40 && d.tx < (safe.x + safe.w) * W + 40 && d.ty > safe.y * H - 40 && d.ty < (safe.y + safe.h) * H + 40;
							if (!inSafe && Math.hypot(d.tx - d.x, d.ty - d.y) > 150) break;
						}
					}
				} else {
					const dx = d.tx - d.x;
					const dy = d.ty - d.y;
					const dist = Math.hypot(dx, dy);
					const want = Math.atan2(dy, dx);
					d.heading += wrapAngle(want - d.heading) * Math.min(1, dt * 6);
					const v = Math.min(260, 40 + dist * 2.2);
					d.x += Math.cos(d.heading) * v * dt;
					d.y += Math.sin(d.heading) * v * dt;
					if (dist < 12) d.rest = 0.8 + rand() * 2.5;
				}
			}
			stepFrogs(dt);
			// water: age the rings; fish near the surface ring the water when they turn hard or burst,
			// the Enten koi trail rings off their tails, fast fish leave a ringed wake when lively
			for (let k = waves.length - 1; k >= 0; k--) {
				waves[k].age += dt;
				if (waves[k].age > waves[k].life) waves.splice(k, 1);
			}
			const wc = waterConfig();
			const cdK = wc && waterLevelN() ? 1.8 : 1; // medium / high: fish ring the water less often
			if (wc && wc.ripples) {
				for (const f of fish) {
					f.rippleCd -= dt;
					if (f.rippleCd > 0 || f.ghost || f.carried) continue;
					if (f.orbit) {
						const [tx, ty] = pathPoint(f, f.length * 0.92);
						addWave(tx, ty, wc.lively ? 0.6 : 0.42, 24, 2);
						f.rippleCd = (wc.lively ? 0.9 : 1.6) * (0.85 + rand() * 0.3) * cdK;
						continue;
					}
					if (f.depth > 0.35) continue;
					const turning = Math.abs(f.angVel) > 1.1 && f.v > 22;
					const fast = f.v > f.speed * 1.5 && f.v > 40;
					if (turning || (fast && wc.lively)) {
						const [px, py] = fast && !turning ? pathPoint(f, f.length * 0.7) : [f.x, f.y];
						addWave(px, py, turning ? 0.65 : 0.35, turning ? 34 : 22, turning ? 2 : 1.2);
						f.rippleCd = (turning ? (wc.lively ? 0.7 : 1.5) : 0.35) * cdK;
					}
				}
			}
			const lvW = wc && !reduceMotion.matches ? waterLevelN() : 0;
			if (lvW && wc) {
				// wakes: fish near the surface drag a trail of small dips behind them (Enten koi always)
				if (wc.ripples)
					for (const f of fish) {
						if (f.ghost || f.carried) continue;
						const near = f.orbit ? 1 : 1 - f.depth / 0.6;
						if (near <= 0 || f.v < 8) continue;
						const [px, py] = pathPoint(f, f.length * 0.75);
						splash(px, py, near * Math.min(1.2, f.v / 70) * dt * (lvW === 2 ? 0.7 : 0.4), 8);
					}
				simStep(dt, lvW, wc.lively);
				// splash droplets arc out and drip back in
				for (let k = drops.length - 1; k >= 0; k--) {
					const d = drops[k];
					d.x += d.vx * dt;
					d.y += d.vy * dt;
					d.vz -= 520 * dt;
					d.z += d.vz * dt;
					if (d.z <= 0) {
						drops.splice(k, 1);
						addWave(d.x, d.y, 0.22, 24, 1.1); // a tiny ring where it drips back in
					}
				}
			} else drops.length = 0;
			for (let k = ripples.length - 1; k >= 0; k--) {
				ripples[k].age += dt;
				if (ripples[k].age > 3.2) ripples.splice(k, 1);
			}
		};
		const frame = (now: number) => {
			const dt = Math.min(0.05, (now - last) / 1000);
			last = now;
			const L = live.current;
			if (!L.paused && !reduceMotion.matches) {
				// fixed-size substeps keep the steering stable at any frame rate
				const n = Math.ceil(dt / (1 / 60) - 1e-6) || 1;
				for (let k = 0; k < n; k++) step(dt / n, L.speed);
				render(t);
			}
			raf = requestAnimationFrame(frame);
		};

		resize();
		// test hook for headless recordings: read-only access to the live simulation
		const dbg = (window as unknown as { __ASCII_SHARKS_DEBUG__?: Record<string, unknown> }).__ASCII_SHARKS_DEBUG__;
		if (dbg)
			Object.assign(dbg, {
				fish: () => fish,
				pond: () => pond,
				size: () => [W, H],
				frogs: () => frogs,
				flies: () => flies,
				waves: () => waves,
				height: () => [hCur, simCols, simRows],
				drops: () => drops,
				petals: () => petals,
				dragonflies: () => dragonflies,
				bird: () => bird,
				egg: () => (eggForce = true),
				nearDecor: () => nearDecor,
				finale: () => {
					if (C.enten && !finaleDone) startFinale();
				},
				kanji: () => (kForce = true),
				rokuhira: () => {
					kForce = true;
					kRokuForce = true;
				},
				turtles: () => turtles,
				kanjiState: () => ({
					phase: kegg.phase,
					blade: kegg.blade.id,
					roku: kegg.roku,
					vis: kegg.vis,
					members: kegg.members.length,
					settled: kegg.members.filter((f) => f.kj?.settled).length,
					turtles: turtles.length,
				}),
				taken: () => takenCount,
				sword: () => {
					if (!C.enten) return;
					if (!finaleDone) startFinale();
					finT = Math.max(finT, FIN_SWORD_AT - 0.3);
				},
				perch: () => perch,
				leaps: () => fish.filter((f) => f.leapKoi).map((f) => [Math.round(f.x), Math.round(f.y), f.leap ? 1 : 0]),
			});
		// reduced motion: let the scene settle for a moment, then show one still frame
		if (reduceMotion.matches) {
			for (let k = 0; k < 90; k++) step(1 / 30, 1);
			trail.fill(0);
		}
		render(t);
		raf = requestAnimationFrame(frame);

		const ro = new ResizeObserver(() => {
			resize();
			render(t);
		});
		ro.observe(canvas);
		const onMove = (e: PointerEvent) => {
			const r = canvas.getBoundingClientRect();
			const x = e.clientX - r.left;
			const y = e.clientY - r.top;
			const now = performance.now();
			const dtp = Math.max(8, now - pointer.t) / 1000;
			if (pointer.active) {
				pointer.vx = (x - pointer.x) / dtp;
				pointer.vy = (y - pointer.y) / dtp;
			}
			pointer.x = x;
			pointer.y = y;
			pointer.t = now;
			pointer.active = true;
		};
		const onLeave = () => (pointer.active = false);
		// any activity sends the frogs away and restarts the idle timer
		const onActive = () => (lastActive = performance.now());
		// ripples: a click always rings the water; a moving pointer does too when lively (or water.pointer) and interactive
		let lastRipple = { x: -1e9, y: -1e9 };
		const onDown = (e: PointerEvent) => {
			const r = canvas.getBoundingClientRect();
			const x = e.clientX - r.left;
			const y = e.clientY - r.top;
			const lvC = waterLevelN();
			addWave(x, y, lvC ? 0.75 : 1, 44, 2.6);
			if (lvC === 2 && waterConfig()?.ripples && !reduceMotion.matches) {
				// high: two or three small droplets that drip back in with their own tiny rings
				const n = 2 + Math.floor(rand() * 2);
				for (let k = 0; k < n && drops.length < 12; k++) {
					const a = rand() * Math.PI * 2;
					const v = 35 + rand() * 35;
					drops.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8, z: 0, vz: 110 + rand() * 50 });
				}
			}
		};
		const onMoveRipple = (e: PointerEvent) => {
			const wcfg = waterConfig();
			if (!wcfg?.pointer || !live.current.interactive) return;
			const r = canvas.getBoundingClientRect();
			const x = e.clientX - r.left;
			const y = e.clientY - r.top;
			const lvP = waterLevelN();
			if (Math.hypot(x - lastRipple.x, y - lastRipple.y) < (lvP ? 140 : 90)) return;
			lastRipple = { x, y };
			addWave(x, y, lvP ? 0.3 : 0.4, 30, 1.6);
		};
		window.addEventListener("pointerdown", onDown, { passive: true });
		window.addEventListener("pointermove", onMoveRipple, { passive: true });
		const activity = ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"] as const;
		for (const ev of activity) window.addEventListener(ev, onActive, { passive: true, capture: true });
		window.addEventListener("scroll", onActive, { passive: true, capture: true });
		window.addEventListener("pointermove", onMove, { passive: true });
		document.addEventListener("pointerleave", onLeave);
		// fonts may arrive after the first paint: re-render the atlas
		document.fonts?.ready.then(() => {
			atlasKey = "";
			buildAtlas();
			render(t);
		});

		return () => {
			cancelAnimationFrame(raf);
			ro.disconnect();
			window.removeEventListener("pointermove", onMove);
			for (const ev of activity) window.removeEventListener(ev, onActive, { capture: true });
			window.removeEventListener("pointerdown", onDown);
			window.removeEventListener("pointermove", onMoveRipple);
			window.removeEventListener("scroll", onActive, { capture: true });
			document.removeEventListener("pointerleave", onLeave);
		};
	}, [countsKey, decorKey, cellWidth, cellHeight, minLength, maxLength, speciesKey, seed]);

	return (
		<canvas ref={canvasRef} aria-hidden="true" className={className} style={{ display: "block", width: "100%", height: "100%", ...style }} />
	);
}

export default AsciiSharks;
