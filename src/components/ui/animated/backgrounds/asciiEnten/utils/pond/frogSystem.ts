import { FROG_LOOK, frogMouth, type Frog, type FrogKind } from "./frogs.ts";
import { clamp, lerp, smoothstep, wrapAngle } from "../math.ts";
import type { Lily, Pond, Ripple, Dragonfly, AsciiSharksProps } from "../types.ts";
import { swell } from "./pond.ts";

/** A spot frogs can sit on: a big lily pad or a large rock. */
export interface FrogSite {
	x: number;
	y: number;
	lily: Lily | null;
}

/** A buzzing speck that circles a sitting frog until it is caught or gives up. */
export interface Fly {
	x: number;
	y: number;
	frog: Frog | null;
	age: number;
	life: number;
	theta: number;
	phase: number;
}

/** What the frogs need from the scene. Getters, because these change on resize / every frame; the arrays and `pointer` are stable. */
export interface FrogEnv {
	rand: () => number;
	pointer: { x: number; y: number; active: boolean };
	dragonflies: Array<Dragonfly>;
	ripples: Array<Ripple>;
	/** the pond's `ripples` decoration flag: a croak rings the water around the frog */
	ripplesEnabled: boolean;
	addWave: (x: number, y: number, amp: number, rippleSpeed: number, life: number) => void;
	appearOnIdle: () => AsciiSharksProps["appearOnIdle"];
	pond: () => Pond;
	width: () => number;
	height: () => number;
	/** simulation seconds */
	time: () => number;
	/** `performance.now()` of the last user activity */
	lastActive: () => number;
	/** the opening animation brings the frogs in at once (as if the page had been idle) until there is activity */
	hold?: () => boolean;
	/** lily-pad sway (px) and swell speed for the current water level */
	sway: () => ReadonlyArray<number>;
}

export interface FrogSystem {
	readonly frogs: Array<Frog>;
	readonly flies: Array<Fly>;
	/** Set the spots frogs can sit on after a pond layout, and drop every frog. */
	reset: (sites: Array<FrogSite>) => void;
	step: (dt: number) => void;
	/** spawn the next frog soon (the opening animation) */
	kick: () => void;
}

/** Idle frogs: after a pause they hop onto lily pads and rocks, croak, catch flies, and leave at the first sign of activity. */
export function createFrogSystem(env: FrogEnv): FrogSystem {
	const { rand, pointer, dragonflies, ripples, addWave } = env;
	const frogs: Array<Frog> = [];
	const flies: Array<Fly> = [];
	let frogSites: Array<FrogSite> = [];
	let frogSeq = 1;
	let frogClock = 0;
	let flyClock = 3;
	const idleConfig = () => {
		const v = env.appearOnIdle();
		if (!v) return null;
		const o = typeof v === "object" ? v : {};
		// richer ponds get more frogs, unless maxFrogs says otherwise
		const byLevel = [0, 2, 4, 6][env.pond().level] ?? 6;
		return { delayMs: Math.max(0, o.delayMs ?? 8000), maxFrogs: clamp(Math.round(o.maxFrogs ?? byLevel), 0, 12) };
	};
	/** where a frog sits on its site right now (lily pads bob and sway with the swell) */
	const sitePos = (k: number) => {
		const st = frogSites[k];
		const l = st.lily;
		if (!l) return [st.x, st.y] as const;
		const [sway, mul] = env.sway();
		const t = env.time();
		const sw = sway ? swell(l.x, l.y, t, mul) * 0.5 * sway : 0;
		return [st.x + Math.sin(t * 0.35 + l.phase) * 2.5 + sw, st.y + Math.cos(t * 0.27 + l.phase) * 2 + sw * 0.6] as const;
	};
	const freeSites = (exclude?: Frog) => {
		// a spot is free when no other frog sits on it or close enough to touch (bullfrogs need more room)
		const others = frogs.filter((f) => f !== exclude && f.state !== "out");
		const out: Array<number> = [];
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
		const lvl = env.pond().level;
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
		const a = Math.atan2(sy - env.height() * 0.46, sx - env.width() / 2) + (rand() - 0.5) * 1.4;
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
		const ax = pointer.active ? f.x - pointer.x : f.x - env.width() / 2;
		const ay = pointer.active ? f.y - pointer.y : f.y - env.height() * 0.46;
		const a = Math.atan2(ay, ax) + (rand() - 0.5) * 0.8;
		f.toX = f.x + Math.cos(a) * 85;
		f.toY = f.y + Math.sin(a) * 85;
	};
	const mouth = frogMouth;
	const stepFrogs = (dt: number) => {
		const cfg = idleConfig();
		const can = !!cfg && cfg.maxFrogs > 0 && env.pond().level > 0 && frogSites.length > 0;
		const idle = can && (!!env.hold?.() || performance.now() - env.lastActive() >= cfg!.delayMs);
		if (idle) {
			frogClock -= dt;
			const present = frogs.filter((f) => f.state !== "out").length;
			if (frogClock <= 0 && present < Math.min(cfg!.maxFrogs, frogSites.length)) {
				spawnFrog();
				frogClock = (1.5 + rand() * 2.5) / (env.pond().level >= 3 ? 1.4 : 1);
			}
		} else {
			frogClock = 0.4;
			for (const f of frogs) if (f.state !== "out") leaveFrog(f, rand() * 0.45);
		}

		// full pond: now and then a fly buzzes over to a sitting frog
		const sitting = frogs.filter((f) => f.state === "sit");
		if (idle && env.pond().level >= 3) {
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
		const liveFrogs = new Set(frogs);
		for (let k = flies.length - 1; k >= 0; k--) {
			const fl = flies[k];
			fl.age += dt;
			fl.phase += dt;
			const fr = fl.frog && liveFrogs.has(fl.frog) && fl.frog.state === "sit" ? fl.frog : null;
			if (!fr || fl.age > fl.life || !idle) {
				// nobody to buzz around: fly off
				fl.frog = null;
				fl.x += Math.cos(fl.theta) * 160 * dt;
				fl.y += Math.sin(fl.theta) * 160 * dt - 30 * dt;
				if (fl.age > fl.life + 3 || fl.x < -20 || fl.y < -20 || fl.x > env.width() + 20 || fl.y > env.height() + 20) flies.splice(k, 1);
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
				const e = f.u < 0.5 ? 2 * f.u * f.u : 1 - (-2 * f.u + 2) ** 2 / 2;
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
							d.tx = clamp(d.x + (d.x - f.x) * 4, 30, env.width() - 30);
							d.ty = clamp(d.y + (d.y - f.y) * 4, 30, env.height() - 30);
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
			if (env.pond().level >= 2 && f.kind !== "tree") {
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
					if (env.ripplesEnabled && ripples.length < 24) ripples.push({ x: mx, y: my, r0: 4, age: 1.2 });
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

	return {
		frogs,
		flies,
		reset: (sites) => {
			frogSites = sites;
			frogs.length = 0;
		},
		step: stepFrogs,
		kick: () => {
			frogClock = Math.min(frogClock, 0.15);
		},
	};
}
