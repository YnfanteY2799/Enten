import { bodyUpdate, pickWaypoint, prefillPath, startle, stepFish } from "./sim.ts";
import { clamp, wrapAngle } from "../math.ts";
import { isShark } from "./species.ts";
import type { Fish, Obstacle, World } from "./types.ts";
import type { FishPopulation } from "./population.ts";
import type { Counts, Pond, FishSpecies } from "../types.ts";
import type { LiveValues } from "../startAsciiSharks.ts";

/** What the fish steppers need from the scene. */
export interface FishStepperEnv {
	rand: () => number;
	live: { current: LiveValues };
	C: Counts;
	population: FishPopulation;
	sharkSpecies: Array<FishSpecies>;
	pointer: { x: number; y: number; vx: number; vy: number; t: number; active: boolean };
	current: { x: number; y: number };
	events: Array<{ x: number; y: number }>;
	pond: () => Pond;
	/** rocks and pads */
	obstacles: () => Array<Obstacle>;
	stepLeap: (f: Fish, dt: number, speedMul: number) => void;
	/** blades egg: a rainbow fish circling Magatsumi */
	stepGuest: (f: Fish, dt: number, speedMul: number) => void;
	width: () => number;
	height: () => number;
	/** simulation seconds */
	time: () => number;
	/** a ripple ring on the water (the opening animation's entry splashes and wakes) */
	addWave: (x: number, y: number, amp: number, rippleSpeed?: number, life?: number) => void;
}

export interface FishStepper {
	/** the per-step setup: the world the fish see, mid-body points, school goals and startles, the Enten ring's turn */
	prepare: (dt: number, speedMul: number) => void;
	/** move every fish (whichever mode it is in) and respawn the ones that left */
	stepAll: (dt: number, speedMul: number) => void;
}

/** Moves the fish: free swimming, the Enten ring, newcomers joining it, and the hand-offs to the egg modules. */
export function createFishStepper(env: FishStepperEnv): FishStepper {
	const { rand, live, C, population, sharkSpecies, pointer, current, events } = env;
	const { fish, ghosts, schools, spawn, orbitGeom, orbitPoint, entenSlot } = population;
	let world: World;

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
			const [ax, ay] = dist > 170 ? orbitPoint(g, o.angle + dir * 0.22, o.i, env.time()) : [tx, ty];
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

	/** a small orbit round a point (f.circle): each fish holds its own lane, a little ahead of where it is */
	const stepCircle = (f: Fish, dt: number, speedMul: number) => {
		const o = f.circle!;
		const sd = dt * speedMul;
		const px = f.x;
		const py = f.y;
		o.ang += o.dir * ((o.spd ?? 46) / ((o.rx + o.ry) / 2)) * sd * (0.9 + 0.2 * (o.lane - 1));
		const rr = o.lane * (1 + 0.05 * Math.sin(env.time() * 0.6 + o.lane * 17));
		const tx = o.cx + Math.cos(o.ang + o.dir * 0.3) * o.rx * rr;
		const ty = o.cy + Math.sin(o.ang + o.dir * 0.3) * o.ry * rr;
		const dist = Math.hypot(tx - f.x, ty - f.y);
		const dh = wrapAngle(Math.atan2(ty - f.y, tx - f.x) - f.heading);
		f.heading += clamp(dh, -3 * sd, 3 * sd);
		const v = clamp(dist * 1.2, 30, 120);
		f.x += Math.cos(f.heading) * v * sd;
		f.y += Math.sin(f.heading) * v * sd;
		f.angVel += (dh / Math.max(dt, 1e-3) / Math.max(speedMul, 0.05) - f.angVel) * Math.min(1, dt * 6);
		f.v = Math.hypot(f.x - px, f.y - py) / Math.max(sd, 1e-4);
		bodyUpdate(f, dt, speedMul, 0.6, false, false);
	};

	/**
	 * The opening animation (intro.ts): a scripted arrival. A curve fish darts in along a quadratic curve from off-screen
	 * (fast at first, easing out to its own cruise speed where it settles); an Enten koi spirals in onto its slot on the
	 * ring. Both are kinematic, so the body bends along the path like any swimming fish.
	 */
	const stepArrive = (f: Fish, dt: number, speedMul: number) => {
		const a = f.arrive!;
		a.t += dt;
		if (a.t < 0) return; // waiting for its turn (off-screen or hidden)
		const tau = clamp(a.t / a.dur, 0, 1);
		const u = a.a * tau + (1 - a.a) * (1 - (1 - tau) * (1 - tau));
		const W = env.width();
		const H = env.height();
		// an Enten koi's home is its slot on the ring, which keeps moving: aim for where it is now
		let hx = a.hx;
		let hy = a.hy;
		let rho = 1;
		let phi = 0;
		let g: ReturnType<typeof orbitGeom> | null = null;
		if (f.orbit) {
			const o = f.orbit;
			g = orbitGeom();
			const turnRate = (live.current.entenSpeed * dt * speedMul) / (Math.PI * (g.rx + g.ry));
			o.frac += clamp((o.target - o.frac) * Math.min(1, dt * speedMul * 0.75), -0.4 * turnRate, 0.7 * turnRate);
			o.angle = entenSlot(o, env.time());
			[hx, hy] = orbitPoint(g, o.angle, o.i, env.time());
			const ux = (hx - g.cx) / g.rx;
			const uy = (hy - g.cy) / g.ry;
			rho = Math.hypot(ux, uy) || 1;
			phi = Math.atan2(uy, ux);
		}
		const at = (u: number): [number, number] => {
			let nx: number;
			let ny: number;
			if (a.kind === "curve") {
				let cx = a.cx;
				let cy = a.cy;
				if (a.follow) {
					const d = Math.hypot(hx - a.sx, hy - a.sy) || 1;
					cx = (a.sx + hx) / 2 - ((hy - a.sy) / d) * a.bend * d;
					cy = (a.sy + hy) / 2 + ((hx - a.sx) / d) * a.bend * d;
				}
				const w = 1 - u;
				nx = w * w * a.sx + 2 * w * u * cx + u * u * hx;
				ny = w * w * a.sy + 2 * w * u * cy + u * u * hy;
			} else if (a.kind === "vortex" || a.kind === "twister") {
				// out of the middle of the view (the whirlpool intro) or of a tornado's foot (the small egg): the home point
				// swung round that centre while it grows out to it
				const ox = a.kind === "twister" ? a.sx : W / 2;
				const oy = a.kind === "twister" ? a.sy : H / 2;
				const q = 1 - u;
				const rot = -a.spin * q ** 1.4;
				const sc = 0.03 + 0.97 * u;
				const dx = (hx - ox) * sc;
				const dy = (hy - oy) * sc;
				nx = ox + dx * Math.cos(rot) - dy * Math.sin(rot);
				ny = oy + dx * Math.sin(rot) + dy * Math.cos(rot);
			} else {
				// onto the ring: spiral in towards the slot from just outside the view
				const gg = g!;
				const q = 1 - u;
				const out = (Math.hypot(W, H) / 2 + 0.7 * f.length) / Math.sqrt(gg.rx * gg.ry);
				const r2 = rho + (Math.max(out, rho + 0.5) - rho) * q;
				const p2 = phi - a.dir * a.spin * Math.PI * 2 * q ** 1.4;
				nx = gg.cx + Math.cos(p2) * r2 * gg.rx;
				ny = gg.cy + Math.sin(p2) * r2 * gg.ry;
			}
			return [nx, ny];
		};
		const [nx, ny] = at(u);
		if (!a.live) {
			// its turn has come: appear at the start of the path (not trailing a body from where it waited)
			a.live = true;
			f.x = nx;
			f.y = ny;
			// face along the path it is about to take, so the first frame of motion is not a turn
			const [lx, ly] = at(Math.min(1, u + 0.004));
			f.heading = Math.hypot(lx - nx, ly - ny) > 1e-3 ? Math.atan2(ly - ny, lx - nx) : Math.atan2(hy - ny, hx - nx);
			prefillPath(f, rand, 0.2);
		}
		const px = f.x;
		const py = f.y;
		f.x = nx;
		f.y = ny;
		const mv = Math.hypot(f.x - px, f.y - py);
		if (mv > 1e-3) {
			const h = Math.atan2(f.y - py, f.x - px);
			f.angVel += (wrapAngle(h - f.heading) / Math.max(dt, 1e-3) / Math.max(speedMul, 0.05) - f.angVel) * Math.min(1, dt * 6);
			f.heading = h;
		}
		f.v = mv / Math.max(dt * speedMul, 1e-4);
		f.depth = 0;
		// a splash where it comes into view, and a faint wake behind the fast ones
		const inside = f.x > 10 && f.y > 10 && f.x < W - 10 && f.y < H - 10;
		if (inside && !a.entered) {
			a.entered = true;
			if (f.length > 120) env.addWave(f.x, f.y, 0.42, 40, 2);
		}
		a.wake -= dt;
		if (inside && a.wake <= 0 && f.v > 150 && f.length >= 140) {
			a.wake = 0.55;
			env.addWave(f.x, f.y, 0.14, 26, 1.1);
		}
		bodyUpdate(f, dt, speedMul, clamp(0.5 + f.v / 500, 0.5, 1.25), false, false);
		if (tau >= 1) {
			if (f.orbit) {
				f.orbit.joining = false;
				f.orbit.off = null;
				f.arrive = undefined;
			} else {
				f.arrive = undefined;
				f.mode = "cruise";
				f.vTarget = f.speed;
				f.v = Math.min(f.v, f.speed * 1.6);
				f.retargetIn = 0.25;
				f.tx = f.x + Math.cos(f.heading) * 300;
				f.ty = f.y + Math.sin(f.heading) * 300;
			}
		}
	};

	const stepEnten = (f: Fish, dt: number, speedMul: number) => {
		const o = f.orbit!;
		const g = orbitGeom();
		// the shared ring angle moves (in step); each koi just holds its slot on it (and eases to a new one after a re-spacing)
		// never faster than +70% / slower than −40% of the ring's own speed, so nobody swims backwards
		const turnRate = (live.current.entenSpeed * dt * speedMul) / (Math.PI * (g.rx + g.ry));
		o.frac += clamp((o.target - o.frac) * Math.min(1, dt * speedMul * 0.75), -0.4 * turnRate, 0.7 * turnRate);
		o.angle = entenSlot(o, env.time());
		const [tx, ty] = orbitPoint(g, o.angle, o.i, env.time());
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
		const surging = Math.cos(env.time() * 0.43 + o.i * 2.4);
		bodyUpdate(f, dt, speedMul, 0.36 + 0.16 * Math.max(0, surging), surging < -0.6, false);
	};

	const prepare = (dt: number, speedMul: number): void => {
		world = {
			w: env.width(),
			h: env.height(),
			rand,
			schools,
			obstacles: env.obstacles(),
			pointer: live.current.interactive ? pointer : null,
			pads: env.pond().lilies,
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
				const wp = pickWaypoint({ x: sc.cx, y: sc.cy, heading: Math.atan2(sc.hy, sc.hx) }, rand, env.width(), env.height(), fish);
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
			const v = live.current.entenSpeed * (1 + 0.06 * Math.sin(env.time() * 0.17));
			population.ringAngle += ((live.current.entenDirection === "ccw" ? -1 : 1) * v * dt * speedMul) / ((g.rx + g.ry) / 2);
		}
	};
	const stepAll = (dt: number, speedMul: number): void => {
		for (const list of [fish, ghosts]) {
			for (const s of list) {
				if (s.carried || s.grabbed || s.hooked) continue;
				if (s.arrive) stepArrive(s, dt, speedMul);
				else if (s.leap) env.stepLeap(s, dt, speedMul);
				else if (s.orbit) stepEnten(s, dt, speedMul);
				else if (s.rainbow?.circling) env.stepGuest(s, dt, speedMul);
				else if (s.circle) stepCircle(s, dt, speedMul);
				else stepFish(s, dt, speedMul, world, list);
				// slow drift up and down in the water column
				s.depth = clamp(s.depthBase + 0.12 * Math.sin(env.time() * 0.06 + s.length), 0, 1) * (1 - s.surface);
			}
			// respawn solo fish that left; schools respawn together once all members are out
			const out = (s: Fish) => {
				const m = s.length * 1.2;
				return s.x < -m || s.y < -m || s.x > env.width() + m || s.y > env.height() + m;
			};
			for (let k = 0; k < list.length; k++) {
				const s = list[k];
				if (s.orbit || s.carried || s.grabbed || s.hooked || s.arrive) continue;
				if (s.departing) {
					if (out(s)) list.splice(k--, 1);
					continue;
				}
				// the blades egg's rainbow fish come and go with the egg, never respawned
				if (s.rainbow || s.circle) continue;
				if (s.group < 0) {
					if (out(s)) {
						const sp = s.ghost || isShark(s.species) ? sharkSpecies[Math.floor(rand() * sharkSpecies.length)] : s.species;
						const fresh = spawn(sp, s.ghost, false)[0];
						list[k] = fresh;
						for (const o of list) if (o.leader === s) o.leader = null;
						if (sp === "koi" && rand() < 0.5) {
							// a newcomer often swims over to join a lone koi
							const lone = list.filter((o) => o.species === "koi" && !o.orbit && !o.leader && o !== fresh && !list.some((q) => q.leader === o));
							if (lone.length) {
								fresh.leader = lone[Math.floor(rand() * lone.length)];
								fresh.followSide = rand() < 0.5 ? -1 : 1;
							}
						}
					}
				} else {
					const members = list.filter((m) => m.group === s.group);
					if (members[0] === s && members.every(out) && !members.some((m) => m.arrive)) {
						schools.delete(s.group);
						const fresh = spawn(s.species, s.ghost, false, members.length);
						let j = 0;
						for (let q = 0; q < list.length; q++) if (list[q].group === s.group) list[q] = fresh[j++];
					}
				}
			}
		}
	};

	return { prepare, stepAll };
}
