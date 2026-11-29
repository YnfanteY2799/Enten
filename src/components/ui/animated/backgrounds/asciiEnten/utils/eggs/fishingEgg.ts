import { bodyUpdate, startle } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/sim.ts";
import { clamp, wrapAngle } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import { isShark } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/species.ts";
import { fxPut, clearFx, makeFxBuf } from "./eggs.ts";

import type { Counts, EasterEggEvent, FishSpecies, FishingEggOptions, RGB } from "../types.ts";
import type { LiveValues } from "@/components/ui/animated/backgrounds/asciiEnten/utils/startAsciiSharks.ts";
import type { Fish } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/species.ts";

/**
 * The fishing egg (variant "medium" by default): after a while idle a line is cast in from an edge (the bobber
 * flies in an arc and lands with a ring). Every few seconds a nearby fish takes it: the bobber dips, the fish
 * struggles, and it is reeled up and out. Every 3 catches 4 new fish (random species and colours) swim in from the
 * edges; after 10 catches in a row sakura petals drift down onto the water, each floating 10 s before it fades or
 * sinks. Any activity ends it gracefully (the line reels in, a hooked fish slips free, the pond goes back to its usual
 * fish); the next idle starts it again. The state lives here; fishingInk.ts paints it.
 */

export type FishingPhase = "off" | "casting" | "fishing" | "ending";

export interface FishingConfig {
	idleMs: number;
	catchEvery: number;
	restockEvery: number;
	restockCount: number;
	sakuraAfter: number;
	petalLife: number;
}

/** a sakura petal: drifting down (z > 0), then floating on the water, then fading / sinking */
export interface Petal {
	x: number;
	y: number;
	/** height above the water, px (drawn that much higher, a little smaller) */
	z: number;
	vx: number;
	vy: number;
	/** seconds on the water so far (−1 while still falling) */
	t: number;
	/** its own phase, for the sway and the turn */
	ph: number;
	/** 1 = fades on the surface, 0 = sinks */
	fade: boolean;
	/** 0..1 overall visibility (the egg ending fades them) */
	vis: number;
}

export interface FishingEggEnv {
	rand: () => number;
	live: { current: LiveValues };
	C: Counts;
	reduceMotion: MediaQueryList;
	addWave: (x: number, y: number, amp: number, rippleSpeed: number, life: number) => void;
	splash: (x: number, y: number) => void;
	notify: (e: EasterEggEvent) => void;
	fish: () => Array<Fish>;
	spawn: (sp: FishSpecies) => Fish;
	/** after the egg: the usual fish come back (and the extras leave) */
	reconcile: () => void;
	/** another egg is running: wait */
	busy: () => boolean;
	width: () => number;
	height: () => number;
	time: () => number;
	lastActive: () => number;
	/** the last deliberate leave signal (or any activity with eggEndsOn="activity") */
	lastBreak: () => number;
}

export interface FishingEgg {
	readonly phase: FishingPhase;
	/** where the rod's tip is (off-screen) */
	readonly anchor: { x: number; y: number };
	/** the bobber: on the water at (x, y), z = height while it flies, dip 0..1 = pulled under */
	readonly bobber: { x: number; y: number; z: number; dip: number };
	/** 0..1 the line's visibility (reels in at the end); tension 0..1 = slack .. taut */
	readonly lineVis: number;
	readonly tension: number;
	/** the fish on the hook (the line ends at its mouth while it struggles and is reeled in) */
	readonly hooked: Fish | null;
	readonly catches: number;
	readonly petals: ReadonlyArray<Petal>;
	step: (dt: number, speedMul: number) => void;
	/** debug: start now; drop a petal shower now */
	force: () => void;
	sakura: () => void;
}

const CAST_T = 1.1;
const STRUGGLE_T = 1.8;
const REEL_T = 1.5;
/** the fish that may swim in: species, weighted */
const RESTOCK: ReadonlyArray<FishSpecies> = ["koi", "koi", "koi", "kodama", "saury", "mackerel", "cod", "minnow"];

export function createFishingEgg(env: FishingEggEnv): FishingEgg {
	const { rand, live, C, reduceMotion, addWave, splash, notify } = env;
	const config = (): FishingConfig | null => {
		const L = live.current;
		const v = L.fishingEgg;
		if (v === false || C.enten) return null;
		const o: FishingEggOptions = typeof v === "object" ? v : {};
		const trigger = o.trigger ?? "variant-medium";
		const ok = trigger === "always" || L.variant === "medium" || v !== undefined;
		if (!ok) return null;
		return {
			idleMs: Math.max(0, o.idleMs ?? 10000),
			catchEvery: Math.max(2500, o.catchEveryMs ?? 7000) / 1000,
			restockEvery: Math.max(1, Math.round(o.restockEvery ?? 3)),
			restockCount: clamp(Math.round(o.restockCount ?? 4), 0, 12),
			sakuraAfter: Math.max(1, Math.round(o.sakuraAfter ?? 10)),
			petalLife: Math.max(2000, o.petalMs ?? 10000) / 1000,
		};
	};

	let phase: FishingPhase = "off";
	let startedAt = 0;
	let rest = performance.now();
	let force = false;
	const anchor = { x: 0, y: 0 };
	const bobber = { x: 0, y: 0, z: 0, dip: 0 };
	const castFrom = { x: 0, y: 0 };
	const castTo = { x: 0, y: 0 };
	let castT = 0;
	let lineVis = 0;
	let tension = 0;
	let hooked: Fish | null = null;
	let hookFrom = { x: 0, y: 0 };
	let nextHook = 0;
	let catches = 0;
	let sinceRestock = 0;
	let sakuraOn = false;
	let petalIn = 0;
	let rippleIn = 0;
	const petals: Array<Petal> = [];

	/** open water for the bobber: away from the edges, and from where it last was */
	const pickSpot = () => {
		const W = env.width();
		const H = env.height();
		let best = { x: W / 2, y: H / 2 };
		let bestD = -1;
		for (let k = 0; k < 8; k++) {
			const p = { x: W * (0.25 + rand() * 0.5), y: H * (0.3 + rand() * 0.45) };
			const d = Math.hypot(p.x - castTo.x, p.y - castTo.y) + rand() * 80;
			if (d > bestD) {
				bestD = d;
				best = p;
			}
		}
		return best;
	};
	const cast = (fromX: number, fromY: number) => {
		castFrom.x = fromX;
		castFrom.y = fromY;
		const p = pickSpot();
		castTo.x = p.x;
		castTo.y = p.y;
		castT = 0;
		phase = "casting";
	};
	const start = () => {
		const W = env.width();
		const H = env.height();
		startedAt = performance.now();
		// the angler stands off one side, the rod's tip just past a top corner
		const right = rand() < 0.5;
		anchor.x = right ? W + 30 : -30;
		anchor.y = -30 + rand() * H * 0.25;
		catches = 0;
		sinceRestock = 0;
		sakuraOn = false;
		lineVis = 1;
		tension = 0;
		cast(anchor.x, anchor.y);
		notify({ egg: "fishing", active: true, phase: "cast" });
	};
	const unhook = (f: Fish) => {
		f.hooked = undefined;
		f.grabbed = false;
		startle(f, f.x - Math.cos(f.heading) * 60, f.y - Math.sin(f.heading) * 60, rand, 1.3);
		f.v = f.speed * 1.6;
	};
	const end = () => {
		phase = "ending";
		if (hooked) {
			// it slips the hook
			splash(hooked.x, hooked.y);
			unhook(hooked);
			hooked = null;
		}
		for (const p of petals) p.t = Math.max(p.t, 0);
		sakuraOn = false;
	};
	/** can this fish take the bait? */
	const biteable = (f: Fish) =>
		!f.ghost &&
		!f.orbit &&
		!f.rainbow &&
		!f.carried &&
		!f.grabbed &&
		!f.hooked &&
		!f.leap &&
		!f.leapKoi &&
		!f.departing &&
		!f.circle &&
		!f.exiting &&
		!isShark(f.species) &&
		f.species !== "tuna" &&
		f.length < 300;
	const hook = () => {
		const list = env.fish().filter(biteable);
		if (!list.length) return false;
		const W = env.width();
		const H = env.height();
		const inView = list.filter((f) => f.x > 0 && f.y > 0 && f.x < W && f.y < H);
		const pool = inView.length ? inView : list;
		let best = pool[0];
		for (const f of pool) if (Math.hypot(f.x - bobber.x, f.y - bobber.y) < Math.hypot(best.x - bobber.x, best.y - bobber.y)) best = f;
		best.hooked = { stage: "approach", t: 0 };
		hooked = best;
		return true;
	};
	const restock = (n: number) => {
		for (let k = 0; k < n; k++) env.fish().push(env.spawn(RESTOCK[Math.floor(rand() * RESTOCK.length)]));
	};
	const dropPetal = () => {
		const W = env.width();
		const H = env.height();
		if (petals.length >= 40) return;
		petals.push({
			x: W * (0.04 + rand() * 0.92),
			y: H * (0.06 + rand() * 0.88),
			z: 120 + rand() * 120,
			vx: (rand() - 0.5) * 10,
			vy: (rand() - 0.5) * 6,
			t: -1,
			ph: rand() * 6,
			fade: rand() < 0.5,
			vis: 1,
		});
	};

	/** steer the hooked fish: to the bobber, thrashing on the line, then up and out along it */
	const stepHooked = (f: Fish, dt: number, speedMul: number, cfg: FishingConfig) => {
		const sd = dt * speedMul;
		const o = f.hooked!;
		o.t += sd;
		const px = f.x;
		const py = f.y;
		let amp = 1;
		if (o.stage === "approach") {
			const dh = wrapAngle(Math.atan2(bobber.y - f.y, bobber.x - f.x) - f.heading);
			f.heading += clamp(dh, -3 * sd, 3 * sd);
			const v = 70 + 50 * Math.min(1, o.t);
			f.x += Math.cos(f.heading) * v * sd;
			f.y += Math.sin(f.heading) * v * sd;
			if (Math.hypot(bobber.x - f.x, bobber.y - f.y) < 12 || o.t > 5) {
				o.stage = "struggle";
				o.t = 0;
				hookFrom = { x: f.x, y: f.y };
				addWave(bobber.x, bobber.y, 0.8, 40, 2);
			}
		} else if (o.stage === "struggle") {
			// the head jerks about the hook in a tight figure-of-eight, the body thrashing behind
			const k = o.t * 9;
			const tx = hookFrom.x + Math.sin(k) * 16;
			const ty = hookFrom.y + Math.sin(k * 2) * 7;
			f.heading = Math.atan2(ty - f.y, tx - f.x);
			f.x = tx;
			f.y = ty;
			amp = 2.2;
			rippleIn -= sd;
			if (rippleIn <= 0) {
				rippleIn = 0.3;
				addWave(f.x, f.y, 0.45, 36, 1.4);
			}
			if (o.t >= STRUGGLE_T) {
				o.stage = "reel";
				o.t = 0;
				f.grabbed = true; // (drawn lifted out of the water, over everything)
				splash(f.x, f.y);
				hookFrom = { x: f.x, y: f.y };
			}
		} else {
			// up and out along the line, mouth first, still twisting
			const e = Math.min(1, o.t / REEL_T);
			const q = e * e;
			const tx = hookFrom.x + (anchor.x - hookFrom.x) * q;
			const ty = hookFrom.y + (anchor.y - hookFrom.y) * q - Math.sin(Math.PI * Math.min(1, e * 1.4)) * 50;
			f.heading = Math.atan2(ty - f.y, tx - f.x) + Math.sin(o.t * 14) * 0.25;
			f.x = tx;
			f.y = ty;
			amp = 1.6;
			if (e >= 1) {
				const list = env.fish();
				const i = list.indexOf(f);
				if (i >= 0) list.splice(i, 1);
				f.grabbed = false;
				f.hooked = undefined;
				hooked = null;
				catches++;
				sinceRestock++;
				notify({ egg: "fishing", active: true, phase: "catch", catches });
				if (sinceRestock >= cfg.restockEvery) {
					sinceRestock = 0;
					restock(cfg.restockCount);
				}
				if (catches >= cfg.sakuraAfter && !sakuraOn) {
					sakuraOn = true;
					notify({ egg: "fishing", active: true, phase: "sakura", catches });
				}
				cast(anchor.x, anchor.y);
				return;
			}
		}
		const mv = Math.hypot(f.x - px, f.y - py);
		f.v = mv / Math.max(sd, 1e-4);
		f.angVel = 0;
		bodyUpdate(f, dt, speedMul, amp, false, false);
	};

	const step = (dt: number, speedMul: number) => {
		const cfg = config();
		const now = performance.now();
		const sd = dt * speedMul;
		const t = env.time();
		// petals: down onto the water, then floating; each fades or sinks after its time
		const life = cfg?.petalLife ?? 10;
		for (let k = petals.length - 1; k >= 0; k--) {
			const p = petals[k];
			if (p.t < 0) {
				p.z -= sd * (28 + 10 * Math.sin(t * 0.7 + p.ph));
				p.x += Math.sin(t * 1.3 + p.ph) * 14 * sd;
				if (p.z <= 0) {
					p.z = 0;
					p.t = 0;
					addWave(p.x, p.y, 0.14, 24, 1.1);
				}
			} else {
				p.t += sd * (phase === "ending" ? 6 : 1);
				p.x += (p.vx + Math.sin(t * 0.4 + p.ph) * 3) * sd;
				p.y += p.vy * sd;
			}
			if (phase === "ending") p.vis = Math.max(0, p.vis - sd * 0.8);
			if (p.t > life || p.vis <= 0) petals.splice(k, 1);
		}
		if (phase === "off") {
			if (!cfg || reduceMotion.matches || env.busy()) {
				force = false;
				return;
			}
			if (force || now - Math.max(env.lastActive(), rest) >= cfg.idleMs) {
				force = false;
				start();
				nextHook = t + CAST_T + Math.min(cfg.catchEvery, 2.5);
			}
			return;
		}
		if (phase !== "ending" && (!cfg || env.lastBreak() > startedAt || env.busy())) end();
		if (phase === "ending") {
			// the line reels in; the egg is over once it's gone and the petals have faded
			lineVis = Math.max(0, lineVis - sd * 1.2);
			bobber.x += (anchor.x - bobber.x) * Math.min(1, sd * 2.5);
			bobber.y += (anchor.y - bobber.y) * Math.min(1, sd * 2.5);
			bobber.z = 0;
			bobber.dip = 0;
			if (lineVis <= 0 && !petals.length) {
				phase = "off";
				rest = now;
				env.reconcile();
				notify({ egg: "fishing", active: false });
			}
			return;
		}
		if (sakuraOn) {
			petalIn -= sd;
			if (petalIn <= 0) {
				petalIn = 0.45 + rand() * 0.4;
				dropPetal();
			}
		}
		if (phase === "casting") {
			// the bobber flies in a high arc and drops onto the water
			castT = Math.min(1, castT + sd / CAST_T);
			const e = castT;
			bobber.x = castFrom.x + (castTo.x - castFrom.x) * e;
			bobber.y = castFrom.y + (castTo.y - castFrom.y) * e;
			bobber.z = Math.sin(Math.PI * e) * Math.min(220, Math.hypot(castTo.x - castFrom.x, castTo.y - castFrom.y) * 0.35) + (1 - e) * 40;
			bobber.dip = 0;
			tension = 0.3;
			if (castT >= 1) {
				bobber.z = 0;
				addWave(bobber.x, bobber.y, 0.85, 42, 2.2);
				splash(bobber.x, bobber.y);
				phase = "fishing";
				nextHook = Math.max(nextHook, t + 0.8);
			}
			return;
		}
		// fishing: the bobber rides the water; every so often a fish takes it
		if (!hooked && t >= nextHook) {
			if (hook()) nextHook = t + cfg!.catchEvery;
			else nextHook = t + 1;
		}
		const st = hooked?.hooked?.stage;
		const dipTo = st === "struggle" ? 1 : st === "approach" ? 0 : 0;
		bobber.dip += (dipTo - bobber.dip) * Math.min(1, sd * (dipTo ? 10 : 3));
		tension += ((st === "struggle" || st === "reel" ? 1 : 0) - tension) * Math.min(1, sd * 6);
		if (st === "struggle" && hooked) {
			// the bobber is dragged about with the fish
			bobber.x += (hooked.x - bobber.x) * Math.min(1, sd * 8);
			bobber.y += (hooked.y - bobber.y) * Math.min(1, sd * 8);
		}
		if (st === "reel" && hooked) {
			bobber.x = hooked.x;
			bobber.y = hooked.y;
		}
		if (hooked && cfg) stepHooked(hooked, dt, speedMul, cfg);
	};

	return {
		get phase() {
			return phase;
		},
		anchor,
		bobber,
		get lineVis() {
			return lineVis;
		},
		get tension() {
			return tension;
		},
		get hooked() {
			return hooked;
		},
		get catches() {
			return catches;
		},
		petals,
		step,
		force: () => {
			force = true;
		},
		sakura: () => {
			sakuraOn = true;
			for (let k = 0; k < 8; k++) dropPetal();
		},
	};
}

/**
 * Paints the fishing egg into an effect buffer each frame (over the water and the fish): the line from the rod's tip
 * (slack, sagging while it waits, taut while a fish fights), the bobber (red over white, flying in on a cast, bobbing,
 * dipping under when a fish takes it, a little ring of foam round it) and the sakura petals (drifting down, then
 * floating; at the end of their time they fade on the surface, or sink, going dim and blue).
 */

const LINE_INK = 32;
const BOB_RED: RGB = [214, 52, 38];
const BOB_WHITE: RGB = [232, 230, 222];
const SAKURA: RGB = [255, 178, 196];
const SAKURA_LT: RGB = [255, 214, 224];

export function createFishingInk(env: { fishing: FishingEgg }) {
	const { fishing } = env;
	let fx = makeFxBuf(0, 0);

	/** a glyph for a line running along (dx, dy) */
	const lineGlyph = (dx: number, dy: number) => {
		const ax = Math.abs(dx);
		const ay = Math.abs(dy) * 1.55; // (cells are taller than wide)
		if (ay < ax * 0.4) return "-";
		if (ax < ay * 0.4) return "|";
		return dx * dy > 0 ? "\\" : "/";
	};

	const paint = (p: { cols: number; rows: number; t: number; cw: number; ch: number }) => {
		const { cols, rows, t, cw, ch } = p;
		if (fx.cols !== cols || fx.rows !== rows) fx = makeFxBuf(cols, rows);
		else clearFx(fx);
		if (fishing.phase === "off" && !fishing.petals.length) return false;
		const put = (x: number, y: number, g: string, ink: number, a: number, tile?: RGB | null, over = false) =>
			fxPut(fx, Math.floor(x / cw), Math.floor(y / ch), g, ink, a, tile, over);

		// the petals first (the line and the bobber go over them)
		for (const pe of fishing.petals) {
			const falling = pe.t < 0;
			const life = falling ? 1 : 1;
			const end = falling ? 0 : Math.max(0, (pe.t - 8.5) / 1.5); // the last moments: fading or sinking
			const a = pe.vis * life * (falling ? Math.min(1, (240 - pe.z) / 60) : 1 - end * (pe.fade ? 1 : 0.6));
			if (a <= 0.03) continue;
			const x = pe.x;
			const y = pe.y - pe.z * 0.55;
			const turn = Math.sin(t * (falling ? 3 : 0.5) + pe.ph);
			if (falling) {
				// still in the air: a small turning petal, and its shadow on the water below
				put(x, y, turn > 0 ? "(" : ")", 1, a, turn > 0.6 ? SAKURA_LT : SAKURA);
				put(x + cw, y, turn > 0 ? ")" : "(", 9, a * 0.8, SAKURA_LT);
				put(pe.x, pe.y, "·", 31, a * 0.35);
			} else {
				const sinking = !pe.fade && end > 0;
				const col: RGB = sinking ? [SAKURA[0] * (1 - end * 0.6), SAKURA[1] * (1 - end * 0.4), SAKURA[2] * (1 - end * 0.1)] : SAKURA;
				// on the water: a five-petal blossom seen small, two cells, lying still but turning slowly
				const lt: RGB | null = sinking ? [col[0] * 0.85, col[1] * 0.9, col[2]] : SAKURA_LT;
				put(x, y, "*", sinking ? 20 : 1, a, col);
				put(x - cw, y, turn > 0 ? "(" : "<", 9, a * 0.85, lt);
				put(x + cw, y, turn > 0 ? ")" : ">", 9, a * 0.85, lt);
			}
		}

		const bo = fishing.bobber;
		const lv = fishing.lineVis;
		if (lv > 0.01) {
			// the line: from the rod's tip down to the bobber (or the hooked fish's mouth), sagging while slack
			const hk = fishing.hooked;
			const st = hk?.hooked?.stage;
			const ex = st === "struggle" || st === "reel" ? hk!.x : bo.x;
			const ey = (st === "struggle" || st === "reel" ? hk!.y : bo.y) - bo.z * 0.55;
			const ax = fishing.anchor.x;
			const ay = fishing.anchor.y;
			const sag = (1 - fishing.tension) * Math.min(160, Math.hypot(ex - ax, ey - ay) * 0.22);
			const mx = (ax + ex) / 2;
			const my = (ay + ey) / 2 + sag;
			const len = Math.hypot(ex - ax, ey - ay) + sag;
			const n = Math.max(8, Math.ceil(len / (cw * 0.6)));
			for (let k = 0; k <= n; k++) {
				const u = k / n;
				const x = (1 - u) * (1 - u) * ax + 2 * u * (1 - u) * mx + u * u * ex;
				const y = (1 - u) * (1 - u) * ay + 2 * u * (1 - u) * my + u * u * ey;
				const dx = 2 * (1 - u) * (mx - ax) + 2 * u * (ex - mx);
				const dy = 2 * (1 - u) * (my - ay) + 2 * u * (ey - my);
				// a faint shimmer runs along it
				const sh = 0.7 + 0.25 * Math.sin(u * 30 - t * 4);
				put(x, y, lineGlyph(dx, dy), LINE_INK, lv * sh, [58 * sh, 58 * sh, 52 * sh], true);
			}
			if (st !== "reel" && st !== "struggle") {
				// the bobber: red over white, bobbing on the swell (pulled under while a fish fights)
				const bob = bo.z > 0 ? 0 : Math.sin(t * 2.2) * 1.5;
				const by = bo.y - bo.z * 0.55 + bob;
				const under = bo.dip;
				put(bo.x, by - ch * 0.5, "^", 26, lv * (1 - under * 0.6), [BOB_RED[0] * (1 - under * 0.5), BOB_RED[1], BOB_RED[2]], true);
				if (under < 0.5) put(bo.x, by + ch * 0.5, "o", 33, lv * (1 - under * 2), BOB_WHITE, true);
				if (bo.z <= 0) {
					// a little ring of foam round it on the water
					const fa = lv * (0.45 + 0.25 * Math.sin(t * 2.2));
					put(bo.x - cw, by + ch * 0.5, "(", 20, fa);
					put(bo.x + cw, by + ch * 0.5, ")", 20, fa);
				}
			}
		}
		return fx.touched.length > 0;
	};

	return {
		paint,
		get fx() {
			return fx;
		},
	};
}
