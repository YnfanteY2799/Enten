/**
 * The Kagurabachi blades egg (variant "full" by default): after a pause rainbow fish swim in; ten seconds later the
 * five enchanted blades ink in, nailed point-down into the pond around the screen, each with its companion, and the
 * rainbow fish circle Magatsumi. Clicking a blade plays its effect over the whole screen; three clicks in a row on the
 * same blade theme the pond after it. While the rainbow fish wander any activity ends it; once the blades are in, a
 * press on the water (not on a blade or a fish), a key, the wheel or a scroll does. It ends gracefully (blades fade,
 * companions leave, fish swim off, the theme eases back); the next idle starts it again.
 * The state lives here; bladesInk.ts paints it (bladeEffects.ts the effects, bladeThemes.ts the themes).
 */
import {
	ENTEN,
	KOYOI,
	KUREGUMO,
	MAGATSUMI,
	NAIL_SUB,
	TOBIMUNE,
	bladeAxis,
	type BladeProfile,
} from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/bladeArt.ts";
import { EFFECT_DUR } from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/bladeEffects.ts";
import {
	type Bolt,
	type Drifter,
	type Percher,
	leavePercher,
	makeBolt,
	makeDrifter,
	makePercher,
	stepDrifter,
	stepPercher,
} from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/companions.ts";
import { bodyUpdate, makeFish, placement } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/sim.ts";
import { clamp, wrapAngle } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import type { Fish } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/types.ts";
import type { Counts, BladesEggOptions, EasterEggEvent } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";
import type { LiveValues } from "@/components/ui/animated/backgrounds/asciiEnten/utils/startAsciiSharks.ts";

export type BladeId = "enten" | "magatsumi" | "tobimune" | "koyoi" | "kuregumo";

/** where one blade lies: centred on (cx, cy), pointing along `angle` (point down), the edge to `side`, entering the water at (ex, ey) */
export interface BladeSlot {
	ex: number;
	ey: number;
	id: BladeId;
	kanji: string;
	profile: BladeProfile;
	cx: number;
	cy: number;
	angle: number;
	L: number;
	side: 1 | -1;
	/** seconds after the blades phase starts that this one begins to ink in */
	delay: number;
}

export type BladesPhase = "off" | "rainbow" | "blades" | "ending";

export interface BladesConfig {
	idleMs: number;
	rainbowFish: number;
	bladesAfter: number;
	lightningEvery: number;
	clickable: boolean;
}

/** one click's effect, playing over the whole screen */
export interface BladeEffect {
	id: BladeId;
	/** simulation seconds it started */
	t0: number;
	/** where it starts: the blade's entry point */
	x: number;
	y: number;
}

/** What the blades egg needs from the scene. Getters, because these change on resize / every frame. */
export interface BladesEggEnv {
	rand: () => number;
	live: { current: LiveValues };
	C: Counts;
	reduceMotion: MediaQueryList;
	cellHeight: number;
	addWave: (x: number, y: number, amp: number, rippleSpeed: number, life: number) => void;
	notify: (e: EasterEggEvent) => void;
	sendAway: (f: Fish, list: Array<Fish>, tx: number, ty: number) => void;
	fish: () => Array<Fish>;
	width: () => number;
	height: () => number;
	/** simulation seconds */
	time: () => number;
	/** `performance.now()` of the last user activity */
	lastActive: () => number;
	/** `performance.now()` of the last press that wasn't on a blade or a fish (pointer down, key, wheel, scroll) */
	lastBreak: () => number;
	/** the blades phase: `clickable` as in BladesEggOptions */
	lastBreakBlades: (clickable: boolean) => number;
	/** another egg is running: wait */
	busy: () => boolean;
	/** the Enten ring's geometry (variant="progressive": the rainbow fish's ring slides onto it) */
	ringTarget: () => { cx: number; cy: number; rx: number; ry: number };
}

export interface BladesEgg {
	readonly phase: BladesPhase;
	/** seconds since the blades started inking in (−1 = not yet) */
	readonly bladeT: number;
	/** 0..1 how visible the blades are (fades out when the egg ends) */
	readonly vis: number;
	/** variant="progressive": 0..1 how far the blades but Enten have faded (during the ascent) */
	readonly fade: number;
	/** variant="progressive": seconds into Enten's ascent (−1: not started) */
	readonly ascendT: number;
	/** 0..1 how much the rest of the scene steps back (a little for the rainbow fish, more for the blades) */
	readonly dim: number;
	slots: () => Array<BladeSlot>;
	readonly perchers: Array<Percher>;
	readonly butterfly: Drifter | null;
	readonly cloud: Drifter | null;
	readonly lily: Drifter | null;
	readonly bolt: Bolt | null;
	/** 0..1 the cloud building up to the next strike */
	readonly charge: number;
	readonly strikes: number;
	/** the effects playing now (a click each) */
	readonly effects: ReadonlyArray<BladeEffect>;
	/** 0..1 how far the pond has taken on each blade's theme (they cross-fade) */
	readonly themeW: Readonly<Record<BladeId, number>>;
	/** the blade the pond is themed after (null = none) */
	readonly theme: BladeId | null;
	/** the blade under a point, if the blades are in and clickable */
	bladeAt: (x: number, y: number) => BladeId | null;
	/** a click on a blade: its effect, and on the third in a row its theme */
	click: (id: BladeId) => void;
	/** debug: theme the pond after a blade now (null clears it) */
	setTheme: (id: BladeId | null) => void;
	step: (dt: number, speedMul: number) => void;
	/** a rainbow fish circling Magatsumi */
	stepGuest: (f: Fish, dt: number, speedMul: number) => void;
	/** debug: start now (rainbow fish), straight to the blades, or a lightning strike now */
	forceRainbow: () => void;
	forceBlades: () => void;
	strike: () => void;
}

/** variant="progressive": seconds after the blades start inking in before Enten ascends, and how long the ascent takes */
const ASCEND_AT = 11;
const ASCEND_T = 5;

export function createBladesEgg(env: BladesEggEnv): BladesEgg {
	const { rand, live, C, reduceMotion, addWave, notify, sendAway } = env;
	const config = (): BladesConfig | null => {
		const L = live.current;
		const v = L.bladesEgg;
		if (v === false || C.enten) return null;
		const P = L.progress;
		// variant="progressive": this egg is the full stage's, and it ends with Enten glowing
		if (P && P.stage !== "full") return null;
		const o: BladesEggOptions = typeof v === "object" ? v : {};
		const trigger = o.trigger ?? "variant-full";
		const explicit = v !== undefined;
		const ok =
			!!P ||
			trigger === "always" ||
			(trigger === "water-high" && L.waterIntensity === "high") ||
			(trigger === "variant-full" && (L.variant === "full" || explicit));
		if (!ok) return null;
		return {
			idleMs: Math.max(0, P ? P.idleMs : (o.idleMs ?? 15000)),
			rainbowFish: clamp(Math.round(o.rainbowFish ?? 10), 4, 16),
			bladesAfter: Math.max(0, o.bladesAfterMs ?? (P ? 6000 : 10000)) / 1000,
			lightningEvery: Math.max(1500, o.lightningMs ?? 7000) / 1000,
			clickable: o.clickable !== false,
		};
	};

	// ------------------------------------------------ where the blades go
	/**
	 * 淵天 top, 勾罪 centre, 飛宗 right, 枯夜 left, 刳雲 bottom (left of centre, so its storm cloud has room); each
	 * nailed point-down with a small lean, entering the water at its foot; sized to the viewport
	 */
	let slotCache: { W: number; H: number; list: Array<BladeSlot> } | null = null;
	const nailed = (
		id: BladeId,
		kanji: string,
		profile: BladeProfile,
		ex: number,
		ey: number,
		lean: number,
		L: number,
		side: 1 | -1,
		delay: number,
	): BladeSlot => {
		const angle = Math.PI / 2 + lean;
		const k = L * (0.5 - NAIL_SUB);
		return { id, kanji, profile, ex, ey, cx: ex - Math.cos(angle) * k, cy: ey - Math.sin(angle) * k, angle, L, side, delay };
	};
	const slots = (): Array<BladeSlot> => {
		const W = env.width();
		const H = env.height();
		if (slotCache && slotCache.W === W && slotCache.H === H) return slotCache.list;
		const ch = env.cellHeight;
		const up = 1 - NAIL_SUB; // how much of a blade stands above the water
		const Le = clamp(Math.min(H * 0.32, W * 0.4), 170, 330);
		const Lm = clamp(Math.min(H * 0.42, W * 0.5), 200, 420);
		const Lt = clamp(Math.min(H * 0.6, W * 0.6), 220, 520);
		const Lk = clamp(Math.min(H * 0.32, W * 0.3), 150, 300);
		const side = Math.max(W * 0.1, 64);
		const eyE = Math.max(H * 0.34, ch * 7 + Le * up);
		const eyM = Math.min(H * 0.9, Math.max(H * 0.72, eyE + Lm * up + ch));
		const list: Array<BladeSlot> = [
			nailed("magatsumi", "勾罪", MAGATSUMI, W / 2, eyM, -0.02, Lm, 1, 0),
			nailed("enten", "淵天", ENTEN, W / 2, eyE, 0.03, Le, 1, 0.6),
			nailed("tobimune", "飛宗", TOBIMUNE, W - side, H * 0.86, -0.06, Lt, -1, 1.2),
			nailed("koyoi", "枯夜", KOYOI, side, H * 0.84, 0.08, Lk, 1, 1.8),
			nailed("kuregumo", "刳雲", KUREGUMO, W / 2 - Math.min(W * 0.27, 380), H * 0.97, 0.05, Le, 1, 2.4),
		];
		slotCache = { W, H, list };
		return list;
	};
	const axis = (s: BladeSlot) => bladeAxis(s.profile, s.cx - Math.cos(s.angle) * s.L * 0.5, s.cy - Math.sin(s.angle) * s.L * 0.5, s.angle, s.L, s.side);
	const slotOf = (id: BladeId) => slots().find((s) => s.id === id)!;
	/** the rainbow fish's ring round Magatsumi, where it enters the water (seen a little from the side) */
	const ringGeom = () => {
		const m = slotOf("magatsumi");
		const rx = clamp(env.width() * 0.11, 120, 190);
		const g = { cx: m.ex, cy: m.ey, rx, ry: rx * 0.55 };
		if (ringMix <= 0) return g;
		// during Enten's ascent the ring slides over onto the Enten ring's own track
		const q = env.ringTarget();
		const e = ringMix * ringMix * (3 - 2 * ringMix);
		return { cx: g.cx + (q.cx - g.cx) * e, cy: g.cy + (q.cy - g.cy) * e, rx: g.rx + (q.rx - g.rx) * e, ry: g.ry + (q.ry - g.ry) * e };
	};
	/** the top of a blade, its kashira */
	const kashira = (s: BladeSlot) => [s.cx - Math.cos(s.angle) * s.L * 0.5, s.cy - Math.sin(s.angle) * s.L * 0.5] as const;

	// ------------------------------------------------ state
	let phase: BladesPhase = "off";
	let phaseT = 0;
	let bladeT = -1;
	/** variant="progressive": Enten's ascent: 0.. seconds since it began (−1: no), the other blades' fade, the ring's slide onto the Enten ring */
	let ascendT = -1;
	let fade = 0;
	let ringMix = 0;
	let advanced = false;
	let leftCompanions = false;
	let vis = 0;
	let dim = 0;
	let startedAt = 0;
	let rest = performance.now();
	let force: "rainbow" | "blades" | null = null;
	let toSpawn = 0;
	let spawnIn = 0;
	const perchers: Array<Percher> = [];
	let butterfly: Drifter | null = null;
	let cloud: Drifter | null = null;
	let lily: Drifter | null = null;
	let bolt: Bolt | null = null;
	let nextStrike = 0;
	let strikes = 0;
	let strikeNow = false;
	const effects: Array<BladeEffect> = [];
	const themeW: Record<BladeId, number> = { enten: 0, magatsumi: 0, tobimune: 0, koyoi: 0, kuregumo: 0 };
	let theme: BladeId | null = null;
	let lastClick: BladeId | null = null;
	let clicks = 0;
	const guests = () => env.fish().filter((f) => f.rainbow);

	const setPhase = (p: BladesPhase) => {
		phase = p;
		phaseT = 0;
		if (p === "rainbow") notify({ egg: "blades", active: true, phase: "rainbow" });
		if (p === "blades") notify({ egg: "blades", active: true, phase: "blades" });
		if (p === "off") notify({ egg: "blades", active: false });
	};
	const spawnGuest = () => {
		const W = env.width();
		const H = env.height();
		const len = 135 + rand() * 40;
		const pl = placement(rand, W, H, len * 0.8, false);
		const f = makeFish(rand, "rainbow", len, pl.x, pl.y, pl.heading, false);
		f.rainbow = { circling: false, ang: 0, lane: 0.9 + rand() * 0.22 };
		f.tx = W * (0.2 + rand() * 0.6);
		f.ty = H * (0.2 + rand() * 0.6);
		f.retargetIn = 3 + rand() * 3;
		env.fish().push(f);
	};
	const start = (cfg: BladesConfig) => {
		startedAt = performance.now();
		setPhase("rainbow");
		toSpawn = cfg.rainbowFish;
		spawnIn = 0;
		bladeT = -1;
		strikes = 0;
	};
	const startBlades = () => {
		setPhase("blades");
		bladeT = 0;
		ascendT = -1;
		fade = 0;
		ringMix = 0;
		advanced = false;
		leftCompanions = false;
		const W = env.width();
		const H = env.height();
		// the companions come in once their blade has inked in
		// the birds stand on the kashira, the butterfly flits by Magatsumi's tsuba, the cloud hangs over Cloud Gouger
		// and the lily floats at Koyoi's foot
		const [ex, ey] = kashira(slotOf("enten"));
		perchers.length = 0;
		perchers.push(makePercher("pheasant", W + 300, -220, ex, ey - 44, Math.PI));
		const [tx, ty] = kashira(slotOf("tobimune"));
		perchers.push(makePercher("crow", W + 260, H * 0.15 - 260, tx, ty - env.cellHeight * 1.2, Math.PI));
		perchers[1].b.t = -1.2; // (it waits a moment before it sets off)
		const mg = slotOf("magatsumi");
		const [bx, by] = axis(mg).at(0.42, -axis(mg).hT * 5.5);
		butterfly = makeDrifter(-80, H * 0.3, bx, by, rand() * 6);
		const kr = slotOf("kuregumo");
		const [kx, ky0] = kashira(kr);
		cloud = makeDrifter(kx + 40, -200, kx + 30, Math.max(70, ky0 - Math.max(100, H * 0.12)), 0);
		const ko = slotOf("koyoi");
		lily = makeDrifter(ko.ex + 30, ko.ey + 2, ko.ex + 30, ko.ey + 2, rand() * 6);
		nextStrike = 0;
		effects.length = 0;
		lastClick = null;
		clicks = 0;
	};
	const end = () => {
		setPhase("ending");
		const W = env.width();
		const H = env.height();
		for (const p of perchers) leavePercher(p, W, H, rand);
		for (const d of [butterfly, cloud, lily]) if (d) d.state = "out";
		theme = null;
		lastClick = null;
		clicks = 0;
		for (const f of guests()) {
			f.rainbow = undefined;
			const far = W + H;
			const m = Math.min(f.x, W - f.x, f.y, H - f.y);
			const [tx, ty] = m === f.x ? [-far, f.y] : m === W - f.x ? [W + far, f.y] : m === f.y ? [f.x, -far] : [f.x, H + far];
			sendAway(f, env.fish(), tx, ty);
		}
		toSpawn = 0;
	};

	const step = (dt: number, speedMul: number) => {
		const cfg = config();
		const now = performance.now();
		const sd = dt * speedMul;
		phaseT += sd;
		// (a themed pond steps back less, so the theme shows)
		const themeK = themeW.enten + themeW.magatsumi + themeW.tobimune + themeW.koyoi + themeW.kuregumo;
		const dimTo = phase === "rainbow" ? 0.22 : phase === "blades" ? 0.45 - 0.25 * Math.min(1, themeK) : 0;
		dim += (dimTo - dim) * Math.min(1, sd * 1.2);
		if (phase === "off") {
			if (!cfg || reduceMotion.matches || env.busy()) {
				force = null;
				return;
			}
			if (force || now - Math.max(env.lastActive(), rest) >= cfg.idleMs) {
				const f = force;
				force = null;
				start(cfg);
				if (f === "blades") {
					for (; toSpawn > 0; toSpawn--) spawnGuest();
					startBlades();
				}
			}
			return;
		}
		// it ends (gracefully) when turned off or on a deliberate leave signal (a key, a scroll, a field taking focus, the
		// tab hiding); pointer moves, clicks and fish grabs never end it (eggEndsOn="activity" restores the old rules)
		if (phase === "rainbow" && (!cfg || env.lastBreak() > startedAt)) end();
		else if (phase === "blades" && (!cfg || env.lastBreakBlades(cfg.clickable !== false) > startedAt)) end();
		// effects run their course; the theme eases in (and back out when it changes or the egg ends)
		for (let k = effects.length - 1; k >= 0; k--) if (env.time() - effects[k].t0 > EFFECT_DUR) effects.splice(k, 1);
		for (const id of Object.keys(themeW) as Array<BladeId>) {
			const to = theme === id ? 1 : 0;
			themeW[id] += (to - themeW[id]) * Math.min(1, sd * (to ? 1.4 : 0.9));
			if (!to && themeW[id] < 0.004) themeW[id] = 0;
		}
		// the rainbow fish swim in one after another, and stay in view while they wander
		if (toSpawn > 0) {
			spawnIn -= sd;
			if (spawnIn <= 0) {
				spawnGuest();
				toSpawn--;
				spawnIn = 0.28;
			}
		}
		const W = env.width();
		const H = env.height();
		for (const f of guests()) {
			if (f.rainbow!.circling) continue;
			if (f.exiting || f.retargetIn <= 0) {
				f.exiting = false;
				f.tx = W * (0.15 + rand() * 0.7);
				f.ty = H * (0.15 + rand() * 0.7);
				f.retargetIn = 3 + rand() * 4;
			}
		}
		if (phase === "rainbow" && cfg && phaseT >= cfg.bladesAfter && toSpawn === 0) startBlades();
		if (phase === "blades") {
			bladeT += sd;
			vis = Math.min(1, vis + sd * 2);
			const P = live.current.progress;
			if (P) {
				// variant="progressive": once every blade is in and the fish have circled a while, Enten glows, the other blades
				// and their companions fade, the ring of rainbow fish slides onto the Enten ring, and the pond becomes Enten's
				if (ascendT < 0 && bladeT >= ASCEND_AT) {
					ascendT = 0;
					notify({ egg: "blades", active: true, phase: "ascend", blade: "enten" });
					api.click("enten");
				}
				if (ascendT >= 0) {
					ascendT += sd;
					fade = clamp((ascendT - 0.8) / 2.2, 0, 1);
					ringMix = clamp((ascendT - 0.6) / 3.6, 0, 1);
					if (ascendT >= 0.5 && !leftCompanions) {
						leftCompanions = true;
						for (const p of perchers) if (p.kind !== "pheasant") leavePercher(p, env.width(), env.height(), rand);
						for (const d of [butterfly, cloud, lily]) if (d) d.state = "out";
					}
					if (ascendT >= ASCEND_T && !advanced) {
						advanced = true;
						P.advance();
					}
				}
			}
			// one by one the rainbow fish leave off wandering and join the ring round Magatsumi
			const g = ringGeom();
			guests().forEach((f, k) => {
				const o = f.rainbow!;
				if (!o.circling && bladeT > 1 + k * 0.35) {
					o.circling = true;
					o.ang = Math.atan2((f.y - g.cy) / g.ry, (f.x - g.cx) / g.rx);
				}
			});
			// lightning: the first strike once the cloud has settled, then every few seconds
			if (cloud?.state === "stay" && cfg) {
				if (!nextStrike) nextStrike = env.time() + 0.8;
				if (strikeNow || env.time() >= nextStrike) {
					strikeNow = false;
					nextStrike = env.time() + cfg.lightningEvery;
					const kr = slotOf("kuregumo");
					const [x1, y1] = axis(kr).at(0.22, 0);
					bolt = makeBolt(cloud.x + (rand() - 0.5) * 30, cloud.y + 22, x1, y1, env.time(), rand);
					strikes++;
					addWave(x1, y1, 0.9, 46, 2.4);
				}
			}
		} else if (phase === "ending") {
			vis = Math.max(0, vis - sd * 0.6);
		}
		// the companions arrive in turn as their blades ink in
		const due = (id: BladeId) => bladeT >= slotOf(id).delay + 1.4 || phase === "ending";
		for (let k = perchers.length - 1; k >= 0; k--) {
			const p = perchers[k];
			if (p.b.state === "land" && !due(p.kind === "crow" ? "tobimune" : "enten")) continue;
			if (!stepPercher(p, sd, W, H)) perchers.splice(k, 1);
		}
		if (butterfly && due("magatsumi")) {
			const ph = butterfly.phase;
			if (!stepDrifter(butterfly, sd, 3.2, (t) => [Math.sin(t * 0.7 + ph) * 46, Math.sin(t * 1.3 + ph) * 22 - Math.abs(Math.sin(t * 2.6)) * 8], false))
				butterfly = null;
		}
		if (cloud && due("kuregumo")) {
			if (!stepDrifter(cloud, sd, 2.2, (t) => [Math.sin(t * 0.21) * 24, Math.sin(t * 0.33) * 6], true)) cloud = null;
		}
		if (lily && due("koyoi")) {
			if (!stepDrifter(lily, sd, 1.2, (t) => [0, Math.sin(t * 0.8) * 1.5], true)) lily = null;
		}
		if (bolt && env.time() - bolt.t0 > 0.6) bolt = null;
		if (phase === "ending" && vis <= 0 && !perchers.length && !butterfly && !cloud && !lily && !effects.length && themeK === 0) {
			bladeT = -1;
			rest = now;
			setPhase("off");
		}
	};

	/** circle Magatsumi: each fish holds its own lane, swimming round at an easy pace */
	const stepGuest = (f: Fish, dt: number, speedMul: number) => {
		const o = f.rainbow!;
		const g = ringGeom();
		const sd = dt * speedMul;
		const px = f.x;
		const py = f.y;
		// the slot this fish is aiming for: its lane, a little ahead along the ring
		o.ang += (64 / ((g.rx + g.ry) / 2)) * sd * (0.9 + 0.2 * (o.lane - 1));
		const rr = o.lane * (1 + 0.04 * Math.sin(env.time() * 0.5 + o.lane * 20));
		const tx = g.cx + Math.cos(o.ang + 0.25) * g.rx * rr;
		const ty = g.cy + Math.sin(o.ang + 0.25) * g.ry * rr;
		const dist = Math.hypot(tx - f.x, ty - f.y);
		const dh = wrapAngle(Math.atan2(ty - f.y, tx - f.x) - f.heading);
		f.heading += clamp(dh, -2.6 * sd, 2.6 * sd);
		const v = clamp(dist * 1.1, 40, 150);
		f.x += Math.cos(f.heading) * v * sd;
		f.y += Math.sin(f.heading) * v * sd;
		const mv = Math.hypot(f.x - px, f.y - py);
		f.angVel += (dh / Math.max(dt, 1e-3) / Math.max(speedMul, 0.05) - f.angVel) * Math.min(1, dt * 6);
		f.v = mv / Math.max(sd, 1e-4);
		bodyUpdate(f, dt, speedMul, 0.7, false, false);
	};

	const api: BladesEgg = {
		get fade() {
			return fade;
		},
		get ascendT() {
			return ascendT;
		},
		get phase() {
			return phase;
		},
		get bladeT() {
			return bladeT;
		},
		get vis() {
			return vis;
		},
		get dim() {
			return dim;
		},
		slots,
		perchers,
		get butterfly() {
			return butterfly;
		},
		get cloud() {
			return cloud;
		},
		get lily() {
			return lily;
		},
		get bolt() {
			return bolt;
		},
		get charge() {
			if (!cloud || phase !== "blades" || !nextStrike) return 0;
			return clamp(1 - (nextStrike - env.time()) / 1.2, 0, 1);
		},
		get strikes() {
			return strikes;
		},
		effects,
		themeW,
		get theme() {
			return theme;
		},
		bladeAt: (x, y) => {
			const cfg = config();
			if (phase !== "blades" || vis < 0.5 || !cfg?.clickable) return null;
			let best: BladeId | null = null;
			let bestD = 1;
			for (const s of slots()) {
				if (bladeT < s.delay + 1) continue;
				const ax = Math.cos(s.angle);
				const ay = Math.sin(s.angle);
				const [ox, oy] = kashira(s);
				const u = ((x - ox) * ax + (y - oy) * ay) / s.L;
				const v = Math.abs((x - ox) * ay - (y - oy) * ax);
				if (u < -0.04 || u > 1 - NAIL_SUB + 0.02) continue;
				const p = s.profile;
				const hT = (s.L / p.slender) * p.tsukaHalf;
				const nearTsuba = Math.abs(u - (p.cuts[2] + p.cuts[3]) / 2) < 0.05;
				const r = nearTsuba ? hT * p.tsubaReach : Math.max(hT * 1.4, 14);
				if (v / r < bestD) {
					bestD = v / r;
					best = s.id;
				}
			}
			return best;
		},
		click: (id) => {
			const s = slotOf(id);
			// the same blade again while its effect is young lets it play on; later it starts over
			const same = effects.findIndex((e) => e.id === id);
			if (same < 0 || env.time() - effects[same].t0 > 1.5) {
				if (same >= 0) effects.splice(same, 1);
				effects.push({ id, t0: env.time(), x: s.ex, y: s.ey });
				if (effects.length > 3) effects.shift();
			}
			notify({ egg: "blades", active: true, phase: "effect", blade: id });
			clicks = id === lastClick ? clicks + 1 : 1;
			lastClick = id;
			if (clicks >= 3) {
				clicks = 0;
				theme = id;
				notify({ egg: "blades", active: true, phase: "theme", blade: id });
			}
		},
		setTheme: (id) => {
			theme = id;
		},
		step,
		stepGuest,
		forceRainbow: () => {
			force = "rainbow";
		},
		forceBlades: () => {
			if (phase === "rainbow") startBlades();
			else force = "blades";
		},
		strike: () => {
			strikeNow = true;
		},
	};
	return api;
}
