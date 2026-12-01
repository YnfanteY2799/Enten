import { prefillPath } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/sim.ts";
import { clamp } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import { drawLantern, drawVagabond, type VagabondInk } from "@/components/ui/animated/backgrounds/asciiEnten/utils/intro/introOverlay.ts";
import { makeShape, SQUASH, type Emit, type Shape, type ShapeKind } from "@/components/ui/animated/backgrounds/asciiEnten/utils/intro/introShapes.ts";
import type { Fish } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/types.ts";
import type { IntroStyle, RGB } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";
import type { LiveValues } from "@/components/ui/animated/backgrounds/asciiEnten/utils/startAsciiSharks.ts";

/**
 * The opening animation. Every style is a reveal (a front that unveils the water and sets the decorations blooming),
 * a way the fish arrive, and sometimes something painted over the frame:
 * - 'ripple' (default): one ripple ring sweeps out from the middle; the fish dart in as schools along curves, the Enten
 *   koi spiral onto their ring.
 * - 'koi-burst': three rings from the middle and the fish erupt from it in a radial bloom, then disperse.
 * - 'tide': a wave sweeps the pond across the view, the fish ride in on its wake.
 * - 'whirlpool': a vortex opens in the middle and everything spirals out of it.
 * - 'lantern': dark, then a moonlit spot widens over the already swimming pond.
 * - 'vagabond': ink on paper: a brushed 武蔵, a bold stroke and a second one cut across it, the paper parts along the
 *   cut and the pond bleeds up out of ink; fish slip out of the cut.
 * - 'school': only the fish arrive. 'fade': the pond fades in from the background.
 * The frogs hop in last in all of them.
 *
 * The state is plain data in `SimState.intro` (the fish carry their own `arrive` script), so it survives the engine
 * being torn down and rebuilt (React StrictMode, decoration changes) without playing twice.
 */

export const REPLAY_EVENT = "asciisharks:replay-intro";
/** Play the opening animation again on every mounted <AsciiSharks />. */
export function replayAsciiSharksIntro(): void {
	window.dispatchEvent(new Event(REPLAY_EVENT));
}

/** the reveal ring is an ellipse this much squashed vertically, like the water's other rings */
export const INTRO_SQUASH = SQUASH;
const REDUCED_MS = 900;

type FishPlan = "curve" | "burst" | "tide" | "whirl" | "cut" | null;
interface StyleCfg {
	/** default duration, ms */
	ms: number;
	shape: ShapeKind | null;
	/** the water and grid are hidden beyond the front */
	gate: boolean;
	/** the front starts at t0 (share of D) and takes T of it */
	t0: number;
	T: number;
	/** the decorations' bloom: start and length (shares of D); null = they are simply there */
	bloom: [number, number] | null;
	fish: FishPlan;
	/** rings from the middle (shares of D) */
	waves?: ReadonlyArray<number>;
}
const STYLES: Record<IntroStyle, StyleCfg> = {
	ripple: { ms: 3200, shape: "ellipse", gate: true, t0: 0, T: 0.5, bloom: [0.1, 0.58], fish: "curve" },
	school: { ms: 3200, shape: null, gate: false, t0: 0, T: 0.5, bloom: null, fish: "curve" },
	fade: { ms: 3200, shape: null, gate: false, t0: 0, T: 0.5, bloom: null, fish: null },
	"koi-burst": { ms: 3000, shape: "ellipse", gate: true, t0: 0.02, T: 0.36, bloom: [0.14, 0.5], fish: "burst", waves: [0.03, 0.12, 0.22] },
	tide: { ms: 3300, shape: "line", gate: true, t0: 0, T: 0.6, bloom: [0.05, 0.62], fish: "tide" },
	whirlpool: { ms: 3600, shape: "spiral", gate: true, t0: 0, T: 0.62, bloom: [0.08, 0.6], fish: "whirl" },
	lantern: { ms: 3600, shape: "ellipse", gate: false, t0: 0, T: 0.8, bloom: null, fish: null },
	vagabond: { ms: 4000, shape: "band", gate: false, t0: 0.32, T: 0.34, bloom: [0.34, 0.5], fish: "cut" },
};
export const INTRO_STYLES = Object.keys(STYLES) as Array<IntroStyle>;

export interface IntroState {
	/** seconds since the start (negative while `delayMs` runs) */
	el: number;
	/** seconds the choreography lasts */
	D: number;
	style: IntroStyle;
	/** the vagabond style's palette as asked for (`IntroAnimationOptions.ink`); null: follow the colour scheme */
	ink: VagabondInk | null;
	active: boolean;
	/** the frogs have been asked to hop in */
	frogged: boolean;
	/** how many of the style's rings from the middle have been dropped */
	waves: number;
	/** this run's four random numbers (the tide's slant, the brush stroke's place, ...), so a rebuilt engine agrees */
	p: Array<number>;
	/** `performance.now()` when it started and ended */
	wallStart: number;
	wallEnd: number;
}

/** What the renderer reads each frame (mutated in place; nothing is allocated). */
export interface IntroView {
	/** anything below applies */
	on: boolean;
	/** the water is still being unveiled: marks beyond the front are hidden */
	gate: boolean;
	cx: number;
	cy: number;
	/** the front's position (in `dist` units) and the position that covers the whole view */
	R: number;
	Rmax: number;
	/** alpha of the front's glyphs (0 = none) */
	ringA: number;
	/** the decorations' bloom clock: 0 = nothing yet, ~1 = all open; −1 = not blooming (shown at once) */
	bloom: number;
	/** 1 = fully shown; below that the frame is darkened toward the background */
	fade: number;
	/** how much of the faint cell grid shows (it comes up with the water) */
	grid: number;
	/** dragonflies, bubbles and flies wait until the reveal has passed */
	critters: boolean;
	/** how far a point is from where the reveal starts */
	dist: (x: number, y: number) => number;
	/** draw the front's glyphs (null: this style has none) */
	trace: ((emit: Emit, cw: number) => void) | null;
	/** painted over the finished frame (CSS pixels): the lantern's dark, the vagabond's paper and ink */
	overlay: ((ctx: CanvasRenderingContext2D, W: number, H: number, bg: RGB) => void) | null;
}

export interface IntroEnv {
	rand: () => number;
	live: { current: LiveValues };
	reduceMotion: MediaQueryList;
	/** the canvas is in light mode (the vagabond then follows with dark ink on paper) */
	light: () => boolean;
	fish: () => Array<Fish>;
	width: () => number;
	height: () => number;
	orbitGeom: () => { cx: number; cy: number; rx: number; ry: number };
	orbitPoint: (g: { cx: number; cy: number; rx: number; ry: number }, a: number, i: number, tt: number) => readonly [number, number];
	entenSlot: (o: NonNullable<Fish["orbit"]>, tt: number) => number;
	/** simulation seconds */
	time: () => number;
	/** a ripple ring on the water */
	addWave: (x: number, y: number, amp: number, rippleSpeed?: number, life?: number) => void;
	/** the frogs should hop in now */
	onFrogs: () => void;
	/** the intro finished */
	onEnd: () => void;
}

export interface Intro {
	readonly state: IntroState;
	readonly view: IntroView;
	readonly active: boolean;
	/** start it on the fish that are in the pond now (false when it is turned off) */
	begin: () => boolean;
	/** carry on from a state the previous engine left (the same component, rebuilt) */
	adopt: (s: IntroState) => void;
	/** a config change took over: let every arriving fish settle where it was heading */
	abort: () => void;
	/** advance (seconds; not scaled by the simulation speed) */
	step: (dt: number) => void;
}

const ease = (x: number) => 1 - (1 - clamp(x, 0, 1)) ** 2;

export function resolveIntro(v: LiveValues["introAnimation"]): { durationMs: number; delayMs: number; style: IntroStyle; ink: VagabondInk | null } | null {
	if (v === false) return null;
	const o = v && typeof v === "object" ? v : {};
	const style: IntroStyle = o.style && o.style in STYLES ? o.style : "ripple";
	return {
		durationMs: clamp(o.durationMs ?? STYLES[style].ms, 1200, 8000),
		delayMs: Math.max(0, o.delayMs ?? 0),
		style,
		ink: o.ink === "dark" || o.ink === "light" ? o.ink : null,
	};
}

export function createIntro(env: IntroEnv): Intro {
	const { rand } = env;
	let st: IntroState = { el: 0, D: 0, style: "ripple", ink: null, active: false, frogged: false, waves: 0, p: [0.5, 0.5, 0.5, 0.5], wallStart: 0, wallEnd: 0 };
	const view: IntroView = {
		on: false,
		gate: false,
		cx: 0,
		cy: 0,
		R: 0,
		Rmax: 1,
		ringA: 0,
		bloom: -1,
		fade: 1,
		grid: 1,
		critters: true,
		dist: () => 0,
		trace: null,
		overlay: null,
	};

	// the reveal's shape, rebuilt when the style or the view's size changes
	let shape: Shape | null = null;
	let shapeKey = "";
	const ensureShape = (): Shape | null => {
		const cfg = STYLES[st.style];
		if (!cfg.shape) return null;
		const key = `${cfg.shape}|${env.width()}|${env.height()}|${st.p.join(",")}`;
		if (key !== shapeKey || !shape) {
			shapeKey = key;
			shape = makeShape(cfg.shape, env.width(), env.height(), st.p);
		}
		return shape;
	};
	/** seconds (from the start) at which the front reaches distance d */
	const frontTime = (d: number): number => {
		const cfg = STYLES[st.style];
		const S = ensureShape();
		if (!S) return 0;
		const x = 1 - Math.sqrt(1 - clamp(d / S.Rmax, 0, 0.98));
		return (cfg.t0 + cfg.T * x) * st.D;
	};

	/** the point where a ray from (hx, hy) along (dx, dy) leaves the view (plus a body length) */
	const rayOut = (hx: number, hy: number, dx: number, dy: number, len: number): [number, number] => {
		const W = env.width();
		const H = env.height();
		const m = len * 0.9 + 70;
		const l = Math.hypot(dx, dy) || 1;
		dx /= l;
		dy /= l;
		const tx = Math.abs(dx) > 1e-4 ? ((dx > 0 ? W + m : -m) - hx) / dx : 1e9;
		const ty = Math.abs(dy) > 1e-4 ? ((dy > 0 ? H + m : -m) - hy) / dy : 1e9;
		const t = Math.max(0, Math.min(tx, ty));
		return [hx + dx * t, hy + dy * t];
	};
	/** off the edge of the view on the far side of the middle from (hx, hy), the ray turned by `rot` */
	const edgePoint = (hx: number, hy: number, rot: number, len: number): [number, number] => {
		let dx = hx - env.width() / 2;
		let dy = hy - env.height() / 2;
		if (Math.hypot(dx, dy) < 1) {
			const a = rand() * Math.PI * 2;
			dx = Math.cos(a);
			dy = Math.sin(a);
		}
		const a = Math.atan2(dy, dx) + rot;
		return rayOut(hx, hy, Math.cos(a), Math.sin(a), len);
	};
	/** off the edge the tide comes from: back along its travel, a little off to the side */
	const tideStart = (hx: number, hy: number, len: number, S: Shape | null): [number, number] => {
		const n = S?.n ?? [1, 0];
		const a = Math.atan2(-n[1], -n[0]) + (rand() - 0.5) * 0.7;
		return rayOut(hx, hy, Math.cos(a), Math.sin(a), len);
	};

	/**
	 * The palette to draw the vagabond paper in: following the scheme, bone ink on dark sumi paper in dark mode and dark
	 * ink on pale washi in light mode. An explicit `ink` is what you get, in either scheme.
	 */
	const drawInk = (want: VagabondInk | null): VagabondInk => want ?? (env.light() ? "dark" : "light");

	const hide = (f: Fish) => {
		f.x = -env.width() * 4;
		f.y = -env.height() * 4;
	};

	/** give every fish its arrival script */
	const arm = (delayS: number) => {
		const cfg = STYLES[st.style];
		const plan = cfg.fish;
		if (!plan) return;
		const D = st.D;
		const W = env.width();
		const H = env.height();
		const S = ensureShape();
		const dir: 1 | -1 = env.live.current.entenDirection === "ccw" ? -1 : 1;
		type Lead = { sx: number; sy: number; cx: number; cy: number; hx: number; hy: number; delay: number; arr: number; n: number };
		const leads = new Map<number, Lead>();
		const fishes = env.fish().filter((f) => !(f.ghost || f.carried || f.leap || f.departing || f.hooked || f.grabbed || f.rainbow || f.circle || f.arrive));
		const ringN = fishes.filter((f) => f.orbit).length;
		let ringK = 0;
		const base = {
			sx: 0,
			sy: 0,
			cx: 0,
			cy: 0,
			hx: 0,
			hy: 0,
			a: 0.2,
			spin: 0,
			dir: 1 as 1 | -1,
			wake: 0.2,
			entered: false,
			live: false,
			hide: false,
			follow: false,
			bend: 0,
		};
		for (const f of fishes) {
			f.nibble = null;
			const hx = f.x;
			const hy = f.y;
			const side = rand() < 0.5 ? -1 : 1;
			if (f.orbit) {
				// the Enten koi take their slot on the ring
				const k = ringK++;
				const o = f.orbit;
				o.joining = true;
				o.off = null;
				const fr = k / Math.max(1, ringN);
				if (plan === "curve") {
					// spiral in from outside the view, one after another
					const delay = delayS + (0.02 + 0.12 * fr) * D;
					f.arrive = { ...base, t: -delay, dur: Math.min(0.75 * D, 0.97 * D - (delay - delayS)), kind: "spiral", a: 0.25, spin: 0.28 + 0.07 * (k % 3), dir };
					hide(f);
					prefillPath(f, rand, 0.2);
					continue;
				}
				let sx = W / 2;
				let sy = H / 2;
				let delay = delayS + (0.08 + 0.12 * fr) * D;
				let dur = 0.6 * D;
				let kind: "curve" | "vortex" = "curve";
				let hid = true;
				if (plan === "tide") {
					[sx, sy] = tideStart(hx, hy, f.length, S);
					delay = delayS + Math.max(0, frontTime(S ? S.dist(hx, hy) : 0) + 0.22 * D - dur);
					hid = false;
				} else if (plan === "cut" && S) {
					sx = W * (0.25 + 0.5 * rand());
					sy = S.yc(sx);
					delay = delayS + (0.38 + 0.12 * fr) * D;
				} else if (plan === "whirl") {
					kind = "vortex";
					delay = delayS + (0.05 + 0.2 * fr) * D;
				}
				dur = Math.min(dur, 0.97 * D - (delay - delayS));
				f.arrive = {
					...base,
					t: -delay,
					dur,
					kind,
					sx,
					sy,
					hx,
					hy,
					a: 0.15,
					follow: true,
					bend: side * (0.2 + 0.2 * rand()),
					spin: kind === "vortex" ? dir * (1.6 + 0.4 * rand()) : 0,
					entered: true,
					hide: hid,
				};
				if (hid) hide(f);
				else {
					f.x = sx;
					f.y = sy;
				}
				f.heading = Math.atan2(hy - sy, hx - sx);
				prefillPath(f, rand, 0.2);
				continue;
			}
			const big = f.length > 300;
			if (plan === "curve" || plan === "tide") {
				// a school keeps its formation: the same curve, shifted by where each fish settles relative to the leader
				let lead = f.group >= 0 ? leads.get(f.group) : undefined;
				let ox = 0;
				let oy = 0;
				if (!lead) {
					let sx: number;
					let sy: number;
					let delay: number;
					let arr = 0;
					if (plan === "curve") {
						[sx, sy] = edgePoint(hx, hy, (rand() - 0.5) * 1.5, f.length);
						delay = delayS + (0.05 + 0.37 * rand()) * D;
					} else {
						// the tide's wake: from the side it comes from, once the front has passed
						[sx, sy] = tideStart(hx, hy, f.length, S);
						// it reaches where it will swim a little after the front has passed there
						arr = frontTime(S ? S.dist(hx, hy) : 0) + 0.25 * D;
						delay = delayS + Math.max(0.02 * D, arr - 0.5 * D * (big ? 1.15 : 1));
					}
					const dist = Math.hypot(hx - sx, hy - sy) || 1;
					const nx = -(hy - sy) / dist;
					const ny = (hx - sx) / dist;
					const bend = side * (0.22 + 0.2 * rand()) * dist;
					lead = { sx, sy, cx: (sx + hx) / 2 + nx * bend, cy: (sy + hy) / 2 + ny * bend, hx, hy, delay, arr, n: 0 };
					if (f.group >= 0) leads.set(f.group, lead);
				} else {
					ox = hx - lead.hx;
					oy = hy - lead.hy;
				}
				const delay = lead.delay + lead.n++ * 0.022 * D;
				const sx = lead.sx + ox * 0.55;
				const sy = lead.sy + oy * 0.55;
				const cx = lead.cx + ox * 0.8;
				const cy = lead.cy + oy * 0.8;
				const len = Math.hypot(hx - sx, hy - sy) * 1.1;
				const room = 0.97 * D - (delay - delayS);
				const A =
					plan === "tide"
						? Math.min(
								room,
								Math.max(clamp(lead.arr - (delay - delayS), 0.5 * D, Math.max(0.5 * D, room)), (2 * Math.hypot(lead.sx - lead.hx, lead.sy - lead.hy)) / 800),
							)
						: Math.max(0.3 * D, Math.min(0.5 * D * (big ? 1.15 : 1), room));
				f.arrive = {
					...base,
					t: -delay,
					dur: A,
					kind: "curve",
					sx,
					sy,
					cx,
					cy,
					hx,
					hy,
					a: clamp((f.speed * A) / Math.max(len, 1), 0.03, 0.5),
					wake: 0.1 + rand() * 0.3,
				};
				f.x = sx;
				f.y = sy;
				f.heading = Math.atan2(cy - sy, cx - sx);
				f.surface = 0;
				prefillPath(f, rand, 0.2);
				continue;
			}
			if (plan === "burst") {
				// out of the middle, curling to where each settles
				const sx = W / 2 + (rand() - 0.5) * 36;
				const sy = H / 2 + (rand() - 0.5) * 24;
				const dist = Math.hypot(hx - sx, hy - sy) || 1;
				const bend = side * (0.25 + 0.3 * rand()) * dist;
				const cx = (sx + hx) / 2 - ((hy - sy) / dist) * bend;
				const cy = (sy + hy) / 2 + ((hx - sx) / dist) * bend;
				const delay = delayS + (0.06 + 0.14 * rand()) * D;
				const A = Math.min(0.55 * D, 0.97 * D - (delay - delayS));
				f.arrive = { ...base, t: -delay, dur: A, kind: "curve", sx, sy, cx, cy, hx, hy, a: 0.08, entered: true, hide: true, wake: 0.1 + rand() * 0.3 };
				hide(f);
				f.heading = Math.atan2(cy - sy, cx - sx);
				prefillPath(f, rand, 0.2);
				continue;
			}
			if (plan === "whirl") {
				const e = S ? S.dist(hx, hy) / S.Rmax : 0.5;
				const delay = delayS + (0.04 + 0.3 * clamp(e * 1.4, 0, 1) + 0.04 * rand()) * D;
				const A = Math.min(0.55 * D, 0.97 * D - (delay - delayS));
				f.arrive = { ...base, t: -delay, dur: A, kind: "vortex", hx, hy, a: 0.15, spin: dir * (2.2 + 0.9 * rand()), entered: true, hide: true };
				hide(f);
				f.heading = Math.atan2(hy - H / 2, hx - W / 2);
				prefillPath(f, rand, 0.2);
				continue;
			}
			if (plan === "cut" && S) {
				// slipping out of the cut, once the paper has opened over where it will swim
				const sx = clamp(hx + (rand() - 0.5) * W * 0.4, W * 0.08, W * 0.92);
				const sy = S.yc(sx);
				const dist = Math.hypot(hx - sx, hy - sy) || 1;
				const bend = side * (0.2 + 0.25 * rand()) * dist;
				const cx = (sx + hx) / 2 - ((hy - sy) / dist) * bend;
				const cy = (sy + hy) / 2 + ((hx - sx) / dist) * bend;
				const delay = delayS + Math.max(0.36 * D, frontTime(S.dist(hx, hy)) - 0.12 * D);
				const A = Math.max(0.2 * D, Math.min(0.42 * D, 0.97 * D - (delay - delayS)));
				f.arrive = { ...base, t: -delay, dur: A, kind: "curve", sx, sy, cx, cy, hx, hy, a: 0.1, entered: true, hide: true, wake: 0.1 + rand() * 0.3 };
				hide(f);
				f.heading = Math.atan2(cy - sy, cx - sx);
				prefillPath(f, rand, 0.2);
			}
		}
	};

	const updateView = () => {
		const W = env.width();
		const H = env.height();
		const cfg = STYLES[st.style];
		const el = st.el;
		const D = st.D;
		view.on = st.active;
		view.cx = W / 2;
		view.cy = H / 2;
		view.gate = false;
		view.ringA = 0;
		view.bloom = -1;
		view.fade = 1;
		view.grid = 1;
		view.critters = true;
		view.trace = null;
		view.overlay = null;
		if (!st.active) return;
		if (st.style === "fade") {
			view.fade = ease(el / D);
			return;
		}
		const S = ensureShape();
		if (!S) return;
		S.t = el;
		view.Rmax = S.Rmax;
		view.dist = S.dist;
		const x = (el / D - cfg.t0) / cfg.T;
		if (st.style === "lantern") {
			const k = clamp(x, 0, 1);
			// the light breathes before it widens, and wanders a little
			view.R = S.Rmax * 1.3 * (k * k * (3 - 2 * k)) * (1 + 0.012 * Math.sin(el * 9));
			view.cx = W / 2 + W * 0.09 * Math.sin(el * 1.1) * (1 - k);
			view.cy = H / 2 + H * 0.06 * Math.sin(el * 0.8 + 1) * (1 - k);
			view.critters = k >= 0.85;
			const cx = view.cx;
			const cy = view.cy;
			const R = view.R;
			view.overlay = (ctx, w, h, bg) => drawLantern(ctx, w, h, bg, cx, cy, R, k);
			return;
		}
		view.R = S.Rmax * ease(x);
		if (st.style === "vagabond") {
			const yc = S.yc;
			const ink = st.ink;
			view.critters = el / D >= 0.6;
			view.overlay = (ctx, w, h, bg) => drawVagabond(ctx, w, h, { el, D, p: st.p, yc, ink: drawInk(ink), bg: [bg[0], bg[1], bg[2]] });
		} else if (cfg.gate) {
			view.gate = x < 1;
			view.critters = x >= 0.9;
			view.grid = 0.1 + 0.9 * ease(x);
			view.ringA = x > 0 && x < 1 ? 1 - 0.45 * x : 0;
			if (S.trace) {
				const trace = S.trace;
				const R = view.R;
				const a = view.ringA;
				view.trace = (emit, cw) => trace(R, a, emit, cw);
			}
		}
		if (cfg.bloom) view.bloom = Math.max(0, (el / D - cfg.bloom[0]) / cfg.bloom[1]);
	};

	const finish = () => {
		st.active = false;
		st.wallEnd = performance.now();
		for (const f of env.fish()) if (f.arrive) settle(f);
		updateView();
		env.onEnd();
	};

	/** an arrival ends where it was heading: continue as a normal fish */
	const settle = (f: Fish) => {
		const a = f.arrive;
		f.arrive = undefined;
		if (!a) return;
		if (f.orbit) {
			f.orbit.joining = false;
			f.orbit.off = null;
			return;
		}
		f.x = a.hx;
		f.y = a.hy;
		f.heading = a.kind === "curve" ? Math.atan2(a.hy - a.cy, a.hx - a.cx) : f.heading;
		f.mode = "cruise";
		f.vTarget = f.speed;
		f.v = f.speed;
		f.retargetIn = 0.2;
		f.tx = f.x + Math.cos(f.heading) * 300;
		f.ty = f.y + Math.sin(f.heading) * 300;
		prefillPath(f, rand, 0.2);
	};

	return {
		get state() {
			return st;
		},
		view,
		get active() {
			return st.active;
		},
		begin: () => {
			const cfg = resolveIntro(env.live.current.introAnimation);
			if (!cfg) {
				st.active = false;
				updateView();
				return false;
			}
			const reduced = env.reduceMotion.matches;
			const style: IntroStyle = reduced ? "fade" : cfg.style;
			const D = (reduced ? REDUCED_MS : cfg.durationMs) / 1000;
			const delayS = reduced ? 0 : cfg.delayMs / 1000;
			st = {
				el: -delayS,
				D,
				style,
				ink: cfg.ink,
				active: true,
				frogged: false,
				waves: 0,
				p: [rand(), rand(), rand(), rand()],
				wallStart: performance.now(),
				wallEnd: 0,
			};
			arm(delayS);
			updateView();
			return true;
		},
		adopt: (s) => {
			st = s;
			updateView();
		},
		abort: () => {
			if (!st.active) return;
			st.active = false;
			st.wallEnd = performance.now();
			for (const f of env.fish()) if (f.arrive) settle(f);
			updateView();
		},
		step: (dt) => {
			if (!st.active) return;
			st.el += dt;
			updateView();
			const cfg = STYLES[st.style];
			while (cfg.waves && st.waves < cfg.waves.length && st.el / st.D >= cfg.waves[st.waves]) {
				st.waves++;
				env.addWave(env.width() / 2, env.height() / 2, 0.5, 70, 2.6);
			}
			if (!st.frogged && st.el >= 0.85 * st.D) {
				st.frogged = true;
				env.onFrogs();
			}
			// done once the choreography has run and every fish has arrived (with a little slack for a very slow tab)
			const left = env.fish().some((f) => f.arrive);
			if (st.el >= st.D && (!left || st.el >= st.D + 1.5)) finish();
		},
	};
}
