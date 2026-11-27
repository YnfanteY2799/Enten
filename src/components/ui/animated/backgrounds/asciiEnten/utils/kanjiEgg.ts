import { type Blade, BLADES, ROKUHIRA, kanjiTargets, resolveBlades } from "./eggs.ts";
import { bodyUpdate, makeFish, placement, startle } from "./fishSim.ts";
import { clamp, smoothstep, wrapAngle } from "./math.ts";
import { type Turtle } from "./turtle.ts";
import type { Fish, Obstacle } from "./fishTypes.ts";
import type { LiveValues } from "./startAsciiSharks.ts";
import type { Bubble } from "./pondTypes.ts";
import type { Counts, KanjiPhase } from "./simTypes.ts";
import type { EasterEggEvent, KanjiEggOptions } from "./types.ts";

/** The kanji formation's shared state: read by the renderer (ink, border, captions) and written only here. */
export interface KanjiState {
	phase: KanjiPhase;
	t: number;
	idx: number;
	blades: Array<Blade>;
	blade: Blade;
	members: Array<Fish>;
	/** 0..1: how visible the kanji's ink, caption and border effect are */
	vis: number;
	start: number;
	/** bumps when the layout / blade changes (the ink cells are rebuilt) */
	ver: number;
	x0: number;
	y0: number;
	size: number;
	flen: number;
	holdMs: number;
	/** the ending: 六平, held until activity, with turtles */
	roku: boolean;
}

export interface KanjiConfig {
	idleMs: number;
	holdMs: number;
	blades: Array<Blade>;
	fish: KanjiEggOptions["fish"];
	finaleMs: number;
	turtles: number;
	captions: NonNullable<KanjiEggOptions["captions"]> | false;
}

/** What the kanji egg needs from the scene. Getters, because these change on resize / every frame; the rest is stable. */
export interface KanjiEnv {
	rand: () => number;
	live: { current: LiveValues };
	C: Counts;
	reduceMotion: MediaQueryList;
	bubbles: Array<Bubble>;
	addWave: (x: number, y: number, amp: number, rippleSpeed: number, life: number) => void;
	notify: (e: EasterEggEvent) => void;
	fish: () => Array<Fish>;
	width: () => number;
	height: () => number;
	/** simulation seconds */
	time: () => number;
	/** `performance.now()` of the last user activity */
	lastActive: () => number;
}

export interface KanjiEgg {
	readonly kegg: KanjiState;
	readonly turtles: Array<Turtle>;
	config: () => KanjiConfig | null;
	step: (dt: number, speedMul: number) => void;
	stepFish: (f: Fish, dt: number, speedMul: number) => void;
	/** while the minnows hold a kanji, the other fish swim around the column instead of through it */
	obstacles: () => Array<Obstacle>;
	stepTurtles: (dt: number, speedMul: number) => void;
	/** start the kanji formation on the next step, ignoring the idle timer */
	forceKanji: () => void;
	/** same, but straight to the 六平 ending */
	forceRoku: () => void;
}

/** The Kagurabachi egg: after a pause the minnows gather into the blades' kanji, and the 六平 ending brings sea turtles. */
export function createKanjiEgg(env: KanjiEnv): KanjiEgg {
	const { rand, live, C, reduceMotion, bubbles, addWave, notify } = env;
	// ------------------------------------------------ Kagurabachi kanji easter egg: the minnows write the blades' names
	const kanjiConfig = (): KanjiConfig | null => {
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
	/** the blade the next formation starts with: an interrupted run picks up after the last kanji shown */
	let kNext = 0;
	const kegg: KanjiState = {
		phase: "off" as KanjiPhase,
		t: 0,
		idx: 0,
		blades: BLADES as Array<Blade>,
		blade: BLADES[0] as Blade,
		members: [] as Array<Fish>,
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
	const turtles: Array<Turtle> = [];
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
				const mg = len * 0.6 + Math.min(env.width(), env.height()) * 0.1;
				tu.x = mg + rand() * Math.max(1, env.width() - 2 * mg);
				tu.y = mg + rand() * Math.max(1, env.height() - 2 * mg);
				if (!nearKanji(tu.x, tu.y) && !(Math.abs(tu.x - env.width() / 2) < env.width() * 0.2 && Math.abs(tu.y - env.height() / 2) < env.height() * 0.16)) break;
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
			tu.x = side === 1 ? env.width() + len : side === 3 ? -len : len + rand() * (env.width() - 2 * len);
			tu.y = side === 0 ? -len : side === 2 ? env.height() + len : len + rand() * (env.height() - 2 * len);
			tu.heading = Math.atan2(env.height() * (0.2 + rand() * 0.6) - tu.y, env.width() * (0.15 + rand() * 0.7) - tu.x);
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
				const d = [tu.x, env.width() - tu.x, tu.y, env.height() - tu.y];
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
				const m = tu.len * 0.6 + Math.min(env.width(), env.height()) * 0.1;
				if (tu.t > 3 && (tu.x < m || tu.x > env.width() - m || tu.y < m || tu.y > env.height() - m))
					steer += clamp(wrapAngle(Math.atan2(env.height() / 2 - tu.y, env.width() / 2 - tu.x) - tu.heading), -1, 1) * 1.2;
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
			const off = tu.x < -tu.len * 1.2 || tu.x > env.width() + tu.len * 1.2 || tu.y < -tu.len * 1.2 || tu.y > env.height() + tu.len * 1.2;
			if (tu.vis <= 0 || (off && tu.state !== "swim") || (off && tu.t > 40)) turtles.splice(k, 1);
		}
	};
	const kLayout = () => {
		// two kanji stacked in one tall column, beside the page's centre UI (left and right in turn)
		const size = Math.min(env.height() * 0.41, env.width() * 0.3);
		kegg.size = size;
		const side = kegg.idx % 2 === 0 ? -1 : 1;
		const cx = env.width() / 2 + side * Math.max(env.width() * 0.3, Math.min(env.width() * 0.34, env.width() / 2 - size * 0.7));
		kegg.x0 = cx - size / 2;
		kegg.y0 = env.height() / 2 - size;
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
		const cy = env.height() / 2;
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
	const kStart = (cfg: KanjiConfig) => {
		const want = Math.round(clamp(cfg.fish ?? (env.width() * env.height()) / 14000, 40, 170));
		const pool = env.fish().filter((f) => f.species === "minnow" && !f.ghost && !f.kjExit);
		const ms = pool.slice(0, want);
		while (ms.length < want) {
			// extra minnows swim in from the edges
			const pl = placement(rand, env.width(), env.height(), 60, false);
			const f = makeFish(rand, "minnow", 80 + rand() * 35, pl.x, pl.y, pl.heading, false);
			f.depthBase = f.depth = 0.15 + rand() * 0.2;
			env.fish().push(f);
			ms.push(f);
		}
		const poolSet = new Set(pool);
		for (const f of ms) {
			const len0 = f.lenTo ?? f.length;
			f.lenTo = undefined;
			f.kj = { tx: f.x, ty: f.y, th: f.heading, sx: f.x, sy: f.y, len0, extra: !poolSet.has(f), settled: false, ph: rand() * Math.PI * 2 };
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
				const a = Math.atan2(f.y - env.height() / 2, f.x - env.width() / 2) + (rand() - 0.5) * 0.6;
				f.tx = f.x + Math.cos(a) * (env.width() + env.height());
				f.ty = f.y + Math.sin(a) * (env.width() + env.height());
				f.retargetIn = 1e9;
			} else startle(f, env.width() / 2, env.height() / 2, rand, 0.6);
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
			if (cfg && !reduceMotion.matches && (kForce || now - env.lastActive() >= cfg.idleMs)) {
				kForce = false;
				kStart(cfg);
			}
			return;
		}
		// any activity (or the egg being switched off) scatters the formation and restarts the idle clock
		if (!cfg || env.lastActive() > kegg.start) {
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
				const cy = env.height() / 2;
				for (const f of kegg.members) {
					const k = f.kj!;
					const a = Math.atan2(f.y - cy, f.x - cx) + (rand() - 0.5) * 1.2;
					const d = 110 + rand() * 170;
					k.sx = clamp(f.x + Math.cos(a) * d, 30, env.width() - 30);
					k.sy = clamp(f.y + Math.sin(a) * d, 30, env.height() - 30);
					k.settled = false;
				}
			}
		} else if (kegg.phase === "scatter") {
			want = 0;
			if (kegg.t > 1.5) {
				// after a minute of idle the cycle ends with 六平
				if (cfg.finaleMs && now - env.lastActive() >= cfg.finaleMs) kegg.roku = true;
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
			const wob = Math.sin(env.time() * 1.9 + k.ph) * 1.6;
			const surge = Math.sin(env.time() * 1.3 + k.ph * 1.7) * 1.2;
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
			const pth: Array<number> = [];
			const cx = Math.cos(f.heading);
			const cy = Math.sin(f.heading);
			for (let d = Math.ceil(L * 1.3); d >= 0; d -= 2) pth.push(f.x - cx * d, f.y - cy * d);
			f.path = pth;
		}
	};

	return {
		kegg,
		turtles,
		config: kanjiConfig,
		step: stepKanji,
		stepFish: stepKanjiFish,
		obstacles: () =>
			kegg.phase === "off"
				? []
				: [0.5, 1.5].map((q) => ({ x: kegg.x0 + kegg.size / 2, y: kegg.y0 + kegg.size * q, r: kegg.size * 0.62, firm: 1 })),
		stepTurtles,
		forceKanji: () => {
			kForce = true;
		},
		forceRoku: () => {
			kForce = true;
			kRokuForce = true;
		},
	};
}
