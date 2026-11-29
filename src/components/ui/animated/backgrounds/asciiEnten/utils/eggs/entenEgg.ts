import { clamp, lerp, smoothstep, wrapAngle } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import { FIN_SWORD_AT, FIN_SWORD_REVEAL } from "@/components/ui/animated/backgrounds/asciiEnten/utils/finale.ts";
import { bodyUpdate, makeFish } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/sim.ts";
import { KOI_VARIETIES } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/species.ts";
import { DEFAULT_ENTEN_KOI } from "@/components/ui/animated/backgrounds/asciiEnten/utils/presets.ts";
import { NAIL_AFTER, NAIL_TIME } from "./eggInk.ts";

import type { Bubble, Ripple, Counts, EasterEggEvent, KoiVariety } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";
import type { LiveValues } from "@/components/ui/animated/backgrounds/asciiEnten/utils/startAsciiSharks.ts";
import type { SwordLayout } from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/bladeArt.ts";
import type { Fish } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/species.ts";
import type { Bird } from "@/components/ui/animated/backgrounds/asciiEnten/utils/bird.ts";

/** What the Enten egg needs from the scene. Getters, because these change on resize / every frame; the rest is stable. */
export interface EntenEggEnv {
	rand: () => number;
	live: { current: LiveValues };
	C: Counts;
	reduceMotion: MediaQueryList;
	ripples: Array<Ripple>;
	bubbles: Array<Bubble>;
	/** the pond's `ripples` decoration flag, with decor on */
	ripplesEnabled: boolean;
	addWave: (x: number, y: number, amp: number, rippleSpeed: number, life: number) => void;
	notify: (e: EasterEggEvent) => void;
	/** the Enten ring helpers shared with the fish code */
	orbitGeom: () => { cx: number; cy: number; rx: number; ry: number };
	orbitPoint: (g: ReturnType<EntenEggEnv["orbitGeom"]>, a: number, i: number, tt: number) => ReadonlyArray<number>;
	entenLength: () => number;
	respace: () => void;
	sendAway: (f: Fish, list: Array<Fish>, tx: number, ty: number) => void;
	ringAngle: () => number;
	/** the koi that started on the ring (the pheasant takes these first, in order) */
	originals: () => Array<Fish>;
	/** after an interrupted run the refilled ring becomes the new originals */
	setOriginals: (list: Array<Fish>) => void;
	/** the finale's sword, rebuilt by the renderer */
	sword: () => SwordLayout | null;
	fish: () => Array<Fish>;
	width: () => number;
	height: () => number;
	/** simulation seconds */
	time: () => number;
	/** `performance.now()` of the last user activity */
	lastActive: () => number;
	/** the last deliberate leave signal (or any activity with eggEndsOn="activity") */
	lastBreak: () => number;
}

export interface EntenEgg {
	readonly bird: Bird | null;
	readonly perch: Bird | null;
	/** seconds since the finale's reveal (−1 = not showing); writable for the debug hook */
	finT: number;
	/** 0..1: how visible the finale's kanji and sword are */
	readonly finVis: number;
	readonly takenCount: number;
	readonly finaleDone: boolean;
	/** an interrupted run is refilling the ring (the egg waits for the next idle once it is full) */
	readonly restarting: boolean;
	step: (dt: number, speedMul: number) => void;
	/** one small koi's jump off the sword's edge */
	stepLeap: (f: Fish, dt: number, speedMul: number) => void;
	startFinale: () => void;
	/** bring the pheasant on the next step, ignoring the idle timer */
	forceEgg: () => void;
}

/**
 * The Enten egg: a pheasant takes a koi from the ring, and once every original is gone the finale (kanji, ripple ring,
 * sword on top of the ring, perched pheasant) plays. Any activity mid-run starts it over: the finale fades, the ring
 * fills back up to its koi, and the next idle begins again from the first pheasant.
 */
export function createEntenEgg(env: EntenEggEnv): EntenEgg {
	const { rand, live, C, reduceMotion, ripples, bubbles, addWave, notify, orbitGeom, orbitPoint, entenLength, respace, sendAway } = env;
	// ------------------------------------------------ Enten easter egg: a green pheasant takes a koi
	const eggConfig = () => {
		const v = live.current.easterEgg;
		if (!C.enten || v === false) return null;
		const o = typeof v === "object" ? v : {};
		return {
			idleMs: Math.max(0, o.idleMs ?? 45000),
			respawnMs: Math.max(0, o.respawnMs ?? 5000),
		};
	};
	let bird: Bird | null = null;
	let takenCount = 0;
	let lastTakenVariety: KoiVariety | null = null;
	// ---- the finale: once the original koi have all been taken, the next idle brings the kanji 復讐 · 剣 · 平和
	// into the middle of the ring, Enten on top of it, and the pheasant on its handle; it lasts until the idle breaks
	let finaleDone = false;
	/** seconds since the finale's reveal (−1 = not showing) */
	let finT = -1;
	let finVis = 0;
	let finShown = false;
	/** performance.now() when the current run's first pheasant came (−1 = no run): activity after it starts the egg over */
	let seqStart = -1;
	/** an interrupted run: seconds until the next refill check (−1 = not refilling) */
	let refillIn = -1;
	/** the nailing's impact has happened during this showing */
	let nailHit = false;
	/** the koi circling the nailed sword swim off once the finale ends */
	const releaseCirclers = () => {
		for (const f of env.fish()) {
			if (!f.circle) continue;
			f.circle = undefined;
			const edge = Math.floor(rand() * 4);
			const far = 240;
			const tx = edge === 0 ? -far : edge === 1 ? env.width() + far : rand() * env.width();
			const ty = edge === 2 ? -far : edge === 3 ? env.height() + far : rand() * env.height();
			sendAway(f, env.fish(), tx, ty);
		}
	};
	const startFinale = () => {
		finaleDone = true;
		finT = 0;
		if (seqStart < 0) seqStart = performance.now();
	};
	const finaleDue = () => {
		if (env.originals().length === 0 || takenCount < env.originals().length) return false;
		const alive = new Set(env.fish());
		return !env.originals().some((f) => alive.has(f));
	};
	const stepFinale = (dt: number, speedMul: number) => {
		if (finT < 0) return;
		finT += dt * speedMul;
		// shown until the idle breaks, then it fades and the egg starts over
		const want = finaleDone;
		finVis += ((want ? 1 : 0) - finVis) * Math.min(1, dt * (want ? 3 : 0.9));
		if (want !== finShown) {
			finShown = want;
			notify({ egg: "enten-finale", active: want });
			if (!want) releaseCirclers();
		}
		// Enten driven into the pond: the impact
		const sw = env.sword();
		const nailed = want && !!sw && sw.entryY !== undefined;
		if (nailed && !nailHit && sw) {
			nailHit = true;
			addWave(sw.entryX!, sw.entryY!, 0.9, 44, 2.4);
			if (env.ripplesEnabled && ripples.length < 24) ripples.push({ x: sw.entryX!, y: sw.entryY!, r0: 4, age: 0 });
			for (let k = 0; k < 4; k++)
				bubbles.push({
					x: sw.entryX! + (rand() - 0.5) * 30,
					y: sw.entryY! + (rand() - 0.5) * 16,
					vy: 14 + rand() * 12,
					phase: rand() * 10,
					age: 0,
					life: 0.8 + rand() * 0.6,
				});
		}
		if (!want) nailHit = false;
		if (!want && finVis < 0.01) {
			finVis = 0;
			finT = -1;
		}
	};
	// ---- the finale's pheasant: once Enten appears it flies in and sits on the handle until the user moves
	let perch: Bird | null = null;
	/** it has perched (and left) during this showing of the finale; it comes back the next time the finale shows */
	let perchDone = false;
	let perchStart = 0;
	const PERCH_HEADING = Math.PI;
	const spawnPerch = () => {
		const sw = env.sword();
		if (!sw) return;
		const ex = sw.perchX;
		const ey = sw.perchY;
		const cx = ex - Math.cos(PERCH_HEADING) * 340;
		const cy = ey - Math.sin(PERCH_HEADING) * 340 - 60;
		const sx = env.width() + 320;
		const sy = Math.min(-200, ey - env.height() * 0.7);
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
			else if (
				!perchDone &&
				env.sword() &&
				finT > FIN_SWORD_AT + FIN_SWORD_REVEAL + NAIL_AFTER + NAIL_TIME + 0.4 &&
				env.sword()?.entryY !== undefined &&
				!reduceMotion.matches &&
				now - env.lastActive() > 600
			)
				spawnPerch();
			return;
		}
		const b = perch;
		const sd = dt * speedMul;
		b.t += sd;
		const px = b.x;
		const py = b.y;
		if (b.state === "land" && !finaleDone) {
			// the finale ended while it was still gliding in: it turns away
			b.state = "leave";
			b.t = 0;
			b.ex = b.x + (b.x < env.width() / 2 ? -1 : 1) * env.width();
			b.ey = b.y - env.height();
		}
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
			if (env.lastBreak() > perchStart || !finaleDone) {
				b.state = "leave";
				b.t = 0;
				const a = -Math.PI / 2 - 0.7 + rand() * 0.3;
				b.ex = b.x + Math.cos(a) * (env.width() + env.height());
				b.ey = b.y + Math.sin(a) * (env.width() + env.height());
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
			if (b.x < -m || b.y < -m || b.x > env.width() + m || b.y > env.height() + m) {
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
		const pool = env.fish().filter((f) => f.orbit && !f.orbit.joining && !f.grabbed);
		if (!pool.length) return false;
		// the original koi first, in order; after that never the same variety as last time
		const poolSet = new Set(pool);
		const orig = env
			.originals()
			.filter((f) => poolSet.has(f))
			.sort((a, b) => a.orbit!.i - b.orbit!.i);
		const other = pool.filter((f) => f.variety !== lastTakenVariety);
		const prey = orig.length ? orig[0] : other.length ? other[Math.floor(rand() * other.length)] : pool[Math.floor(rand() * pool.length)];
		const fromLeft = rand() < 0.5;
		const sx = fromLeft ? -280 : env.width() + 280;
		const sy = env.height() * (0.05 + rand() * 0.3) - 140;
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
			cy: Math.min(sy, prey.y) - env.height() * 0.12,
			ex: 0,
			ey: 0,
			vx: 0,
			vy: 0,
			prey,
		};
		return true;
	};
	// ---- once Enten is nailed, small koi leap out of the water at its foot and circle it
	let leapIn = 0.6;
	const LEAP_MAX = 5;
	const stepLeaps = (dt: number, speedMul: number) => {
		const out = env.sword()?.entryY !== undefined && finShown && finVis > 0.6 && !reduceMotion.matches;
		if (!out) {
			leapIn = 0.6;
			return;
		}
		leapIn -= dt * speedMul;
		if (leapIn > 0) return;
		leapIn = 1 + rand();
		if (env.fish().filter((f) => f.leapKoi).length >= LEAP_MAX) return;
		const sw = env.sword()!;
		// out of the water at the blade's foot, a short arc away from it
		const a0 = rand() * Math.PI * 2;
		const x0 = sw.entryX! + Math.cos(a0) * 10;
		const y0 = sw.entryY! + Math.sin(a0) * 6;
		const dist = 60 + rand() * 40;
		const x1 = x0 + Math.cos(a0) * dist;
		const y1 = y0 + Math.sin(a0) * dist * 0.6;
		const ring = env
			.fish()
			.filter((f) => f.orbit)
			.map((f) => f.variety);
		const kinds = ring.length ? ring : (C.entenKoi ?? DEFAULT_ENTEN_KOI);
		const len = 96 + rand() * 24;
		const h = Math.atan2(y1 - y0, x1 - x0);
		const f = makeFish(rand, "koi", len, x0, y0, h, false, kinds[Math.floor(rand() * kinds.length)]);
		f.leapKoi = true;
		f.speed = 42 + rand() * 12; // brisk for a koi (×1.4 once it heads off)
		f.depthBase = f.depth = 0;
		const path: Array<number> = [];
		for (let d = Math.ceil(len * 1.3); d >= 0; d -= 3) path.push(x0 - Math.cos(h) * d, y0 - Math.sin(h) * d);
		f.path = path;
		f.leap = { t: 0, T: 0.55 + rand() * 0.2, x0, y0, x1, y1, len0: len };
		env.fish().push(f);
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
		if (env.ripplesEnabled && ripples.length < 24) ripples.push({ x: f.x, y: f.y, r0: 4, age: 0 });
		for (let k = 0; k < 3; k++)
			bubbles.push({
				x: f.x + (rand() - 0.5) * 24,
				y: f.y + (rand() - 0.5) * 16,
				vy: 14 + rand() * 12,
				phase: rand() * 10,
				age: 0,
				life: 0.8 + rand() * 0.6,
			});
		// then it circles the nailed sword (or swims off, if the finale is already over)
		const sw = env.sword();
		if (sw?.entryY !== undefined && finShown) {
			const R = 70 + rand() * 10;
			f.circle = {
				cx: sw.entryX!,
				cy: sw.entryY!,
				rx: R,
				ry: R * 0.62,
				ang: Math.atan2((f.y - sw.entryY!) / 0.62, f.x - sw.entryX!),
				lane: 0.8 + rand() * 0.45,
				dir: rand() < 0.5 ? 1 : -1,
			};
			// they all go round the same way
			const first = env.fish().find((q) => q.circle && q !== f);
			if (first) f.circle.dir = first.circle!.dir;
			return;
		}
		const edge = Math.floor(rand() * 4);
		const far = 240;
		const tx = edge === 0 ? -far : edge === 1 ? env.width() + far : rand() * env.width();
		const ty = edge === 2 ? -far : edge === 3 ? env.height() + far : rand() * env.height();
		sendAway(f, env.fish(), tx, ty);
		f.mode = "burst";
		f.vTarget = f.speed * 1.5;
		f.modeLeft = 0.6;
	};
	const spawnJoiner = (variety?: KoiVariety) => {
		const g = orbitGeom();
		const dir = live.current.entenDirection === "ccw" ? -1 : 1;
		const side = Math.floor(rand() * 4);
		const x = side === 1 ? env.width() + 90 : side === 3 ? -90 : 60 + rand() * (env.width() - 120);
		const y = side === 0 ? -90 : side === 2 ? env.height() + 90 : 60 + rand() * (env.height() - 120);
		// the slot: the biggest gap on the ring, preferring one near where it comes in
		const fr = env
			.fish()
			.filter((f) => f.orbit)
			.map((f) => ((f.orbit!.target % 1) + 1) % 1)
			.sort((a, b) => a - b);
		let mid = rand();
		let best = -1e9;
		for (let k = 0; k < fr.length; k++) {
			const next = k + 1 < fr.length ? fr[k + 1] : fr[0] + 1;
			const m = fr[k] + (next - fr[k]) / 2;
			const [qx, qy] = orbitPoint(g, env.ringAngle() + dir * m * Math.PI * 2, 0, env.time());
			const sc = (next - fr[k]) * 2 - Math.hypot(qx - x, qy - y) / Math.max(env.width(), env.height());
			if (sc > best) {
				best = sc;
				mid = m;
			}
		}
		const len = entenLength() * 0.97;
		const h = Math.atan2(g.cy - y, g.cx - x);
		// a variety that isn't already on the ring and isn't the one just taken
		const present = new Set(
			env
				.fish()
				.filter((q) => q.orbit)
				.map((q) => q.variety),
		);
		const choices = KOI_VARIETIES.filter((v) => !present.has(v) && v !== lastTakenVariety);
		const pickFrom = choices.length ? choices : KOI_VARIETIES;
		const f = makeFish(rand, "koi", len, x, y, h, false, variety ?? pickFrom[Math.floor(rand() * pickFrom.length)]);
		f.butterfly = true;
		f.depthBase = f.depth = 0;
		f.speed = f.v = f.prevV = live.current.entenSpeed;
		const path: Array<number> = [];
		for (let d = Math.ceil(len * 1.3); d >= 0; d -= 3) path.push(x - Math.cos(h) * d, y - Math.sin(h) * d);
		f.path = path;
		f.heading = h;
		f.orbit = { i: Math.max(0, ...env.fish().map((q) => q.orbit?.i ?? 0)) + 1, angle: 0, frac: mid, target: mid, joining: true, off: null };
		env.fish().push(f);
		respace();
	};
	/** the koi the ring is meant to have */
	const ringKinds = () => C.entenKoi ?? DEFAULT_ENTEN_KOI;
	/** activity mid-run: call off the swoop, fade the finale, reset the count, and refill the ring */
	const resetRun = () => {
		seqStart = -1;
		takenCount = 0;
		lastTakenVariety = null;
		respawnIn = -1;
		finaleDone = false; // (stepFinale fades the kanji and the sword out)
		eggRunning = false;
		const b = bird;
		if (b && b.state === "in") {
			// the pheasant pulls up and away without the koi
			b.prey = null;
			b.state = "out";
			b.t = 0;
			const a = Math.atan2(-1, b.x < env.width() / 2 ? -0.6 : 0.6);
			b.ex = b.x + Math.cos(a) * (env.width() + env.height());
			b.ey = b.y + Math.sin(a) * (env.width() + env.height());
		}
		refillIn = 0.8;
	};
	const stepRefill = (dt: number, speedMul: number) => {
		if (refillIn < 0) return;
		refillIn -= dt * speedMul;
		if (refillIn >= 0) return;
		const ring = env.fish().filter((f) => f.orbit);
		const want = ringKinds();
		if (ring.length < want.length) {
			// the ring's own koi swim back in, one after another
			const have = ring.map((f) => f.variety);
			const missing = want.find((v) => {
				const k = have.indexOf(v);
				if (k < 0) return true;
				have.splice(k, 1);
				return false;
			});
			spawnJoiner(missing);
			refillIn = 1.1;
		} else if (ring.some((f) => f.orbit!.joining)) refillIn = 0.3;
		else {
			// full again: these are the koi the next run takes, and the idle clock starts over
			env.setOriginals(ring.slice().sort((a, b) => a.orbit!.i - b.orbit!.i));
			refillIn = -1;
			eggRest = performance.now();
		}
	};
	const stepEgg = (dt: number, speedMul: number) => {
		const cfg = eggConfig();
		const now = performance.now();
		if (seqStart >= 0 && env.lastBreak() > seqStart) resetRun();
		stepFinale(dt, speedMul);
		stepPerch(dt, speedMul);
		stepLeaps(dt, speedMul);
		stepRefill(dt, speedMul);
		if (!bird && respawnIn < 0 && refillIn < 0 && !env.fish().some((f) => f.orbit?.joining)) {
			if (eggRunning) {
				// the new koi has joined: the idle clock starts over
				eggRunning = false;
				eggRest = now;
			}
			if (cfg && !reduceMotion.matches && !finaleDone && (eggForce || now - Math.max(env.lastActive(), eggRest) >= cfg.idleMs)) {
				eggForce = false;
				if (finaleDue()) startFinale();
				else if (startBird()) {
					eggRunning = true;
					if (seqStart < 0) seqStart = now;
				}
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
		const prey = b.prey;
		if (b.state === "in" && prey) {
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
				if (env.ripplesEnabled && ripples.length < 24) ripples.push({ x: prey.x, y: prey.y, r0: 6, age: 0 });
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
		} else if (b.state === "grab" && prey) {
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
				b.ex = b.x + Math.cos(a) * (env.width() + env.height());
				b.ey = b.y + Math.sin(a) * (env.width() + env.height()) - env.height() * 0.3;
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
			if (b.x < -m || b.y < -m || b.x > env.width() + m || b.y > env.height() + m) {
				const k = prey ? env.fish().indexOf(prey) : -1;
				if (k >= 0) env.fish().splice(k, 1);
				bird = null;
				return;
			}
		}
		const mv = Math.hypot(b.x - px, b.y - py);
		if (mv > 0.05 && b.state !== "grab") b.heading += wrapAngle(Math.atan2(b.y - py, b.x - px) - b.heading) * Math.min(1, sd * 8);
		if (prey?.carried) {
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

	return {
		get bird() {
			return bird;
		},
		get perch() {
			return perch;
		},
		get finT() {
			return finT;
		},
		set finT(v: number) {
			finT = v;
		},
		get finVis() {
			return finVis;
		},
		get takenCount() {
			return takenCount;
		},
		get finaleDone() {
			return finaleDone;
		},
		get restarting() {
			return refillIn >= 0;
		},
		step: stepEgg,
		stepLeap,
		startFinale,
		forceEgg: () => {
			eggForce = true;
		},
	};
}
