import { makeFish, pickWaypoint, placement } from "./sim.ts";
import { BF_BODY, BF_MAX } from "./draw.ts";
import { clamp, lerp } from "../math.ts";
import { DEFAULT_ENTEN_KOI } from "../presets.ts";
import { NEW_SPECIES, isShark } from "./species.ts";
import type { Fish, School } from "./types.ts";
import type { Counts, FishSpecies, KoiVariety } from "../types.ts";
import type { LiveValues, SimState } from "../startAsciiSharks.ts";

/** What the population needs from the scene. */
export interface FishPopulationEnv {
	rand: () => number;
	live: { current: LiveValues };
	C: Counts;
	sharkSpecies: Array<FishSpecies>;
	minLength: number;
	maxLength: number;
	width: () => number;
	height: () => number;
}

export interface FishPopulation {
	/** stable arrays: always mutated in place */
	readonly fish: Array<Fish>;
	readonly ghosts: Array<Fish>;
	readonly schools: Map<number, School>;
	/** formation angle of the Enten ring (all koi share it, so the spacing stays even) */
	ringAngle: number;
	/** the koi the ring started with (the pheasant takes these first, in order); reset when an interrupted run refills the ring */
	originals: Array<Fish>;
	orbitGeom: () => { cx: number; cy: number; rx: number; ry: number };
	orbitPoint: (g: ReturnType<FishPopulation["orbitGeom"]>, a: number, i: number, tt: number) => readonly [number, number];
	entenSlot: (o: NonNullable<Fish["orbit"]>, tt: number) => number;
	entenLength: () => number;
	respace: () => void;
	spawn: (sp: FishSpecies, ghost: boolean, inside: boolean, size?: number) => Array<Fish>;
	sendAway: (f: Fish, list: Array<Fish>, tx: number, ty: number) => void;
	/** a fish swims off through the nearest edge and is removed once it is out */
	leaveByEdge: (f: Fish, list?: Array<Fish>) => void;
	/** fill the pond from the counts */
	makeFishes: () => void;
	/** from the previous counts to the new ones: add fish at the edges, send the extra ones off */
	reconcile: () => void;
	/** a leap the previous run left half-done: let those fish go back to normal */
	settleLeftovers: () => void;
	/** carry on from the previous sim's fish, schools and ring angle */
	restore: (prev: SimState) => void;
}

/** The fish: spawning, the Enten ring, and the smooth hand-over when the counts change. */
export function createFishPopulation(env: FishPopulationEnv): FishPopulation {
	const { rand, live, C, sharkSpecies, minLength, maxLength } = env;
	const fish: Array<Fish> = [];
	const ghosts: Array<Fish> = [];
	const schools = new Map<number, School>();
	let groupSeq = 0;
	// ------------------------------------------------ Enten orbit
	const orbitGeom = () => {
		const r = live.current.entenRadius;
		const cx = env.width() / 2;
		const cy = env.height() * 0.46;
		if (typeof r === "number") return { cx, cy, rx: r, ry: r };
		if (r && typeof r === "object") return { cx, cy, rx: r.x, ry: r.y };
		// default: one circle around the centred heading + composer, like a koi ring
		const rr = Math.max(130, Math.min(env.width() * 0.4, env.height() * 0.36));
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
									: sp === "rainbow"
										? 135 + rand() * 40
										: (ghost ? 0.85 : 1) * C.sharkScale * lerp(minLength, maxLength, rand());

	/** Spawn a solo fish or a whole school; returns every new fish. */
	const spawn = (sp: FishSpecies, ghost: boolean, inside: boolean, size = 1): Array<Fish> => {
		const len = randomLength(sp, ghost);
		let pl = placement(rand, env.width(), env.height(), len * 0.6, inside);
		if (inside && !ghost) {
			// spread initial positions out so the first frame isn't a pile-up
			let bestD = -1;
			for (let k = 0; k < 10; k++) {
				const c = placement(rand, env.width(), env.height(), 0, true);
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
		const wp = pickWaypoint(pl, rand, env.width(), env.height(), fish);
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
	let originals: Array<Fish> = [];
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
			const path: Array<number> = [];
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
		fish.length = 0;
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
		ghosts.length = 0;
		for (let i = 0; i < C.ghosts; i++) ghosts.push(...spawn(sharkSpecies[Math.floor(rand() * sharkSpecies.length)], true, true));
	};

	// ------------------------------------------------ smooth config changes: fish swim in from / out to the edges
	/** send a fish off-screen to (tx, ty); it is removed once it is out (never respawned) */
	const sendAway = (f: Fish, list: Array<Fish>, tx: number, ty: number) => {
		f.orbit = null;
		f.leap = undefined;
		f.nibble = null;
		f.group = -1;
		f.leader = null;
		for (const o of list) if (o.leader === f) o.leader = null;
		f.departing = true;
		f.exiting = true;
		f.tx = tx;
		f.ty = ty;
		f.retargetIn = 1e9;
		// a little brisker on the way out, so leaving doesn't drag on
		if (f.mode === "hover") f.mode = "cruise";
		f.speed *= 1.4;
		// (the blades egg's rainbow fish swim slowly while they circle: leaving, they need a real pace)
		if (f.species === "rainbow") f.speed = Math.max(f.speed, 100);
		f.vTarget = Math.max(f.vTarget, f.speed);
	};
	/** the nearest edge from (x, y), as a point well beyond it */
	const nearestExit = (x: number, y: number) => {
		const far = env.width() + env.height();
		const m = Math.min(x, env.width() - x, y, env.height() - y);
		return m === x
			? ([-far, y] as const)
			: m === env.width() - x
				? ([env.width() + far, y] as const)
				: m === y
					? ([x, -far] as const)
					: ([x, env.height() + far] as const);
	};
	const leave = (f: Fish, list: Array<Fish>) => {
		const [tx, ty] = nearestExit(f.x, f.y);
		sendAway(f, list, tx, ty);
	};
	/** pick n of the list at random */
	const pickN = <T>(arr: Array<T>, n: number) => {
		const a = arr.slice();
		for (let i = a.length - 1; i > 0; i--) {
			const j = Math.floor(rand() * (i + 1));
			[a[i], a[j]] = [a[j], a[i]];
		}
		return a.slice(0, Math.max(0, n));
	};
	/** a leap the previous run left half-done: let those fish go back to normal */
	const settleLeftovers = () => {
		for (const list of [fish, ghosts])
			for (const f of list.slice()) {
				// a restart mid blades egg: its rainbow fish just swim off
				if (f.rainbow) {
					f.rainbow = undefined;
					sendAway(f, list, f.x < env.width() / 2 ? -env.width() : env.width() * 2, f.y);
				}
				// a restart mid small egg: the circling shark and koi go back to wandering
				if (f.circle?.nest) f.circle = undefined;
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
		const x = side === 1 ? env.width() + 90 : side === 3 ? -90 : 60 + rand() * (env.width() - 120);
		const y = side === 0 ? -90 : side === 2 ? env.height() + 90 : 60 + rand() * (env.height() - 120);
		const g = orbitGeom();
		const len = entenLength() * (1 - 0.03 * i);
		const h = Math.atan2(g.cy - y, g.cx - x);
		const f = makeFish(rand, "koi", len, x, y, h, false, variety);
		f.butterfly = true;
		f.depthBase = f.depth = 0;
		f.speed = f.v = f.prevV = live.current.entenSpeed;
		const path: Array<number> = [];
		for (let d = Math.ceil(len * 1.3); d >= 0; d -= 3) path.push(x - Math.cos(h) * d, y - Math.sin(h) * d);
		f.path = path;
		f.heading = h;
		f.orbit = { i, angle: 0, frac, target: frac, joining: true, off: null };
		return f;
	};
	/** from the previous counts to the new ones: add fish at the edges, send the extra ones off */
	const reconcile = () => {
		const alive = (f: Fish) => !f.departing && !f.carried && !f.leap && !f.leapKoi;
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
		const byGroup = new Map<number, Array<Fish>>();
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
			const have = fish.filter((f) => alive(f) && f.species === sp);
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
		const keep: Array<Fish> = [];
		const rest = ring.slice();
		const missing: Array<KoiVariety> = [];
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

	return {
		fish,
		ghosts,
		schools,
		get ringAngle() {
			return ringAngle;
		},
		set ringAngle(v: number) {
			ringAngle = v;
		},
		get originals() {
			return originals;
		},
		set originals(v: Array<Fish>) {
			originals = v;
		},
		orbitGeom,
		orbitPoint,
		entenSlot,
		entenLength,
		respace,
		spawn,
		sendAway,
		leaveByEdge: (f, list = fish) => leave(f, list),
		makeFishes,
		reconcile,
		settleLeftovers,
		restore: (prev) => {
			const keep = prev.fish.filter((f) => !f.carried);
			fish.length = 0;
			fish.push(...keep);
			if (prev.ghosts !== ghosts) {
				ghosts.length = 0;
				ghosts.push(...prev.ghosts);
			}
			for (const [id, sc] of prev.schools) schools.set(id, sc);
			groupSeq = Math.max(0, ...schools.keys()) + 1;
			ringAngle = prev.ring;
		},
	};
}
