/**
 * The small variant's egg: after a long idle it starts to rain over the pond. Streaks fall and each drop that lands
 * makes a tiny ring on the water; every `strikeEveryMs` (14 s) lightning strikes (a jagged bolt from the top into the
 * water, a short flash, a splash ring where it lands, the fish nearby scatter). With variant="progressive" the
 * `strikesToTornado`th strike is followed by a small tornado: a funnel comes down, touches the water, and the fish of the
 * next stage spin out of its foot while the pond moves on to medium. The state lives here (the sim: drops, bolt,
 * funnel); rainInk.ts draws it.
 */
import { clamp } from "../math.ts";
import type { Fish } from "../fish/types.ts";
import type { LiveValues } from "../startAsciiSharks.ts";
import type { EasterEggEvent, SmallEggOptions } from "../types.ts";

export type SmallPhase = "off" | "rain" | "tornado" | "ending";

interface SmallConfig {
	idleMs: number;
	strikeS: number;
	strikes: number;
	tornadoS: number;
}

export interface SmallEggEnv {
	rand: () => number;
	live: { current: LiveValues };
	reduceMotion: MediaQueryList;
	addWave: (x: number, y: number, amp: number, rippleSpeed: number, life: number) => void;
	notify: (e: EasterEggEvent) => void;
	fish: () => Array<Fish>;
	/** kick a fish into a burst away from a point */
	startle: (f: Fish, x: number, y: number) => void;
	/** a new fish of the next stage comes out of the tornado's foot (x, y) after `delay` s, taking `dur` s */
	emerge: (f: Fish, x: number, y: number, delay: number, dur: number) => void;
	width: () => number;
	height: () => number;
	time: () => number;
	lastActive: () => number;
	lastBreak: () => number;
	/** another egg is running: wait */
	busy: () => boolean;
}

export interface RainDrop {
	/** where it lands */
	x: number;
	y: number;
	/** height above the water, px */
	z: number;
	vz: number;
}
export interface Impact {
	x: number;
	y: number;
	age: number;
}
export interface Bolt {
	/** the polyline segments [x0, y0, x1, y1] (the main stroke first, then the branches) */
	segs: Array<[number, number, number, number]>;
	/** how many of them are the main stroke */
	main: number;
	/** where it lands */
	x: number;
	y: number;
	age: number;
}
export interface Tornado {
	/** the foot on the water */
	x: number;
	y: number;
	/** seconds since it began to come down */
	age: number;
}
/** what the next engine needs to carry on a tornado across the stage change */
export interface SmallCarry {
	rainK: number;
	tornado: Tornado;
	/** how long the funnel stands after it touches down, s */
	standS: number;
}

export interface SmallEgg {
	readonly phase: SmallPhase;
	/** the rest of the scene does not step back in the rain */
	readonly dim: number;
	/** 0..1 how hard it rains */
	readonly rainK: number;
	readonly drops: ReadonlyArray<RainDrop>;
	readonly impacts: ReadonlyArray<Impact>;
	readonly bolt: Bolt | null;
	readonly tornado: Tornado | null;
	/** the lightning's flash, 0..1 (already softened with reduced motion) */
	readonly flash: number;
	/** the splash rings of the strikes (simulation seconds they started) */
	readonly rings: ReadonlyArray<{ x: number; y: number; t0: number }>;
	readonly strikes: number;
	/** how long the funnel stands once it has touched down, s */
	readonly standS: number;
	step: (dt: number, speedMul: number) => void;
	/** debug: start now */
	force: () => void;
	/** debug: strike now (while it rains) */
	strike: () => void;
	/** the tornado's state for the engine that replaces this one (the stage changes), or undefined */
	carry: () => SmallCarry | undefined;
	/** carry on a tornado from the engine before, and send the new fish out of it */
	adopt: (c: SmallCarry, fresh: Array<Fish>) => void;
}

/** seconds a strike's ring takes to spread and fade */
export const RING_LIFE = 3.2;
/** how long the bolt shows, s */
export const BOLT_LIFE = 0.6;
/** seconds the funnel takes to come down and touch the water */
export const TORNADO_DOWN = 2.2;
/** seconds the funnel takes to thin out and go at the end */
export const TORNADO_OUT = 1.6;
const RAIN_UP = 0.3;
const RAIN_DOWN = 0.5;
const MAX_DROPS = 260;
const isFree = (f: Fish) => !f.departing && !f.carried && !f.grabbed && !f.hooked && !f.leap && !f.leapKoi && !f.arrive && !f.orbit && !f.circle && !f.ghost;

export function createSmallEgg(env: SmallEggEnv): SmallEgg {
	const { rand, live, reduceMotion, addWave, notify } = env;
	const config = (): SmallConfig | null => {
		const L = live.current;
		const v = L.smallEgg;
		if (v === false) return null;
		if (L.variant === "enten") return null;
		const P = L.progress;
		if (P && P.stage !== "small") return null;
		const o: SmallEggOptions = typeof v === "object" ? v : {};
		const trigger = o.trigger ?? "variant-small";
		if (!(P || trigger === "always" || L.variant === "small" || v !== undefined)) return null;
		return {
			idleMs: Math.max(0, P ? P.idleMs : (o.idleMs ?? 20000)),
			strikeS: clamp((o.strikeEveryMs ?? 14000) / 1000, 1.5, 600),
			strikes: Math.max(1, Math.round(o.strikesToTornado ?? 4)),
			tornadoS: clamp((o.tornadoMs ?? 5500) / 1000, 2, 30),
		};
	};
	let phase: SmallPhase = "off";
	let startedAt = 0;
	let rest = performance.now();
	let force = false;
	let forceStrike = false;
	let rainK = 0;
	let strikes = 0;
	let strikeT = 0;
	let boltAge = 99;
	let bolt: Bolt | null = null;
	let tornado: Tornado | null = null;
	let tornadoS = 5.5;
	let advanced = false;
	let adopted = false;
	let spawnAcc = 0;
	let waveGap = 0;
	let foamGap = 0;
	let strikeEvery = 14;
	let strikesNeeded = 4;
	const drops: Array<RainDrop> = [];
	const impacts: Array<Impact> = [];
	const ringList: Array<{ x: number; y: number; t0: number }> = [];

	const setPhase = (p: SmallPhase, event?: EasterEggEvent["phase"]) => {
		phase = p;
		if (p === "off") notify({ egg: "small", active: false });
		else if (event) notify({ egg: "small", active: true, phase: event });
	};
	const start = (cfg: SmallConfig) => {
		startedAt = performance.now();
		strikes = 0;
		strikeT = 0;
		advanced = false;
		adopted = false;
		tornado = null;
		strikeEvery = cfg.strikeS;
		strikesNeeded = cfg.strikes;
		tornadoS = cfg.tornadoS;
		setPhase("rain", "rain");
	};
	const end = () => {
		setPhase("ending");
	};

	/** a jagged bolt from above the pond down to (hx, hy), with a couple of short branches */
	const makeBolt = (hx: number, hy: number): Bolt => {
		const segs: Array<[number, number, number, number]> = [];
		const top = -16;
		let x = hx + (rand() - 0.5) * 120;
		let y = top;
		const pts: Array<[number, number]> = [[x, y]];
		const n = Math.max(6, Math.round((hy - top) / 40));
		for (let k = 1; k <= n; k++) {
			const f = k / n;
			const tx = k === n ? hx : x + (hx - x) / (n - k + 1) + (rand() - 0.5) * 56 * (1 - f * 0.5);
			const ty = k === n ? hy : top + (hy - top) * f + (rand() - 0.5) * 12;
			segs.push([x, y, tx, ty]);
			x = tx;
			y = ty;
			pts.push([x, y]);
		}
		const main = segs.length;
		// branches: short forks off the middle of the stroke, leaning away from it
		const forks = 1 + (rand() < 0.5 ? 1 : 0);
		for (let b = 0; b < forks; b++) {
			const at = pts[Math.floor(pts.length * (0.25 + rand() * 0.4))];
			let bx = at[0];
			let by = at[1];
			const dir = rand() < 0.5 ? -1 : 1;
			const len = 3 + Math.floor(rand() * 3);
			for (let k = 0; k < len; k++) {
				const nx = bx + dir * (18 + rand() * 24);
				const ny = by + 26 + rand() * 22;
				segs.push([bx, by, nx, ny]);
				bx = nx;
				by = ny;
			}
		}
		return { segs, main, x: hx, y: hy, age: 0 };
	};
	const doStrike = () => {
		const W = env.width();
		const H = env.height();
		const hx = W * (0.18 + rand() * 0.64);
		const hy = H * (0.32 + rand() * 0.5);
		bolt = makeBolt(hx, hy);
		boltAge = 0;
		strikes++;
		ringList.push({ x: hx, y: hy, t0: env.time() });
		addWave(hx, hy, 1.0, 64, 2.8);
		if (!reduceMotion.matches) {
			// the fish nearby bolt away from it
			for (const f of env.fish()) {
				if (!isFree(f)) continue;
				if (Math.hypot(f.x - hx, f.y - hy) < 190 + f.length * 0.4) env.startle(f, hx, hy);
			}
		}
		notify({ egg: "small", active: true, phase: "strike" });
	};
	const beginTornado = () => {
		const W = env.width();
		const H = env.height();
		tornado = { x: W * (0.34 + rand() * 0.32), y: H * (0.52 + rand() * 0.16), age: 0 };
		setPhase("tornado", "tornado");
	};

	const update = (sd: number) => {
		// the rain: streaks fall, each drop that lands makes a ring
		if (rainK > 0 && phase !== "off") {
			const W = env.width();
			const H = env.height();
			spawnAcc += sd * rainK * 62 * clamp((W * H) / (1024 * 640), 0.6, 2.4) * (reduceMotion.matches ? 0.4 : 1);
			while (spawnAcc >= 1 && drops.length < MAX_DROPS) {
				spawnAcc -= 1;
				drops.push({ x: rand() * (W + 120) - 20, y: rand() * H, z: 300 + rand() * 90, vz: 540 + rand() * 120 });
			}
			spawnAcc = Math.min(spawnAcc, 2);
		}
		waveGap -= sd;
		for (let k = drops.length - 1; k >= 0; k--) {
			const d = drops[k];
			d.z -= d.vz * sd;
			if (d.z > 0) continue;
			drops.splice(k, 1);
			if (impacts.length < 140) impacts.push({ x: d.x, y: d.y, age: 0 });
			// a faint ring now and then (the water keeps a short list of rings, so not for every drop)
			if (waveGap <= 0 && rand() < 0.5) {
				waveGap = 0.22;
				addWave(d.x, d.y, 0.2, 30, 1.0);
			}
		}
		for (let k = impacts.length - 1; k >= 0; k--) {
			impacts[k].age += sd;
			if (impacts[k].age > 0.55) impacts.splice(k, 1);
		}
		if (bolt) {
			boltAge += sd;
			bolt.age = boltAge;
			if (boltAge > BOLT_LIFE) bolt = null;
		}
		if (tornado) {
			tornado.age += sd;
			// foam rings round the foot while it stands
			foamGap -= sd;
			if (tornado.age > TORNADO_DOWN && foamGap <= 0) {
				foamGap = 0.5;
				addWave(tornado.x, tornado.y, 0.45, 44, 1.6);
			}
		}
	};

	const step = (dt: number, speedMul: number) => {
		const cfg = config();
		const now = performance.now();
		const sd = dt * speedMul;
		while (ringList.length && env.time() - ringList[0].t0 > RING_LIFE) ringList.shift();
		if (phase === "off") {
			if (drops.length || impacts.length || bolt) update(sd);
			if (!cfg || env.busy()) {
				force = false;
				return;
			}
			if (force || now - Math.max(env.lastActive(), rest) >= cfg.idleMs) {
				force = false;
				start(cfg);
			}
			return;
		}
		// a tornado carried over from the engine before has no config (the stage changed): it only stops on activity
		if (phase !== "ending" && ((!cfg && !adopted) || env.lastBreak() > startedAt || env.busy())) end();
		rainK = clamp(rainK + sd * (phase === "ending" ? -RAIN_DOWN : RAIN_UP), 0, 1);
		update(sd);
		if (phase === "ending") {
			if (rainK <= 0 && !drops.length && !impacts.length && !bolt && (!tornado || tornado.age > TORNADO_DOWN + tornadoS + TORNADO_OUT)) {
				tornado = null;
				rest = now;
				setPhase("off");
			}
			return;
		}
		if (phase === "rain") {
			strikeT += sd;
			// progressive: the last strike is followed by the tornado
			if (live.current.progress && strikes >= strikesNeeded && strikeT >= Math.min(1.8, strikeEvery * 0.7)) {
				beginTornado();
				return;
			}
			if (forceStrike || strikeT >= strikeEvery) {
				forceStrike = false;
				strikeT = 0;
				doStrike();
			}
			return;
		}
		if (phase === "tornado" && tornado) {
			// touchdown: the pond moves on to the next stage (a new engine takes the tornado over)
			if (!advanced && tornado.age >= TORNADO_DOWN) {
				advanced = true;
				live.current.progress?.advance();
			}
			if (tornado.age >= TORNADO_DOWN + tornadoS) end();
			if (forceStrike) forceStrike = false;
		}
	};

	return {
		get phase() {
			return phase;
		},
		get dim() {
			return 0;
		},
		get rainK() {
			return rainK;
		},
		get flash() {
			if (!bolt) return 0;
			const a = bolt.age;
			if (reduceMotion.matches) return 0.3 * Math.exp(-a * 3.5);
			// a sharp first flash, then a dimmer second one as the bolt re-strikes
			return Math.max(Math.exp(-a * 11), a > 0.2 ? 0.55 * Math.exp(-(a - 0.2) * 9) : 0);
		},
		get bolt() {
			return bolt;
		},
		get tornado() {
			return tornado;
		},
		get strikes() {
			return strikes;
		},
		get standS() {
			return tornadoS;
		},
		drops,
		impacts,
		rings: ringList,
		step,
		force: () => {
			force = true;
		},
		strike: () => {
			forceStrike = true;
		},
		carry: () => (tornado && advanced ? { rainK, tornado: { ...tornado }, standS: tornadoS } : undefined),
		adopt: (c, fresh) => {
			startedAt = performance.now();
			advanced = true;
			adopted = true;
			rainK = c.rainK;
			tornado = { ...c.tornado };
			tornadoS = Math.max(2, c.standS);
			setPhase("tornado", "tornado");
			// the new fish come out of the foot one after another, spinning out to their places
			const n = fresh.length;
			for (const [k, f] of fresh.entries()) env.emerge(f, tornado!.x, tornado!.y, 0.15 + (k / Math.max(1, n)) * 2.2 + rand() * 0.25, 1.5 + rand() * 0.9);
		},
	};
}
