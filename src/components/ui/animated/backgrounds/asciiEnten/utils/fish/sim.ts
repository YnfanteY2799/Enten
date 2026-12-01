import type { Fish, World } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/types.ts";
import { clamp, lerp, wrapAngle } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import { P_BLACK, P_RED, P_WHITE, SHAPES, isShark, koiLike } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/species.ts";
import { MODE_AMP, MOTION } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/speciesMotion.ts";
import type { FishSpecies, KoiVariety } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

export function prefillPath(f: Fish, rand: () => number, bendAmount: number) {
	const path: Array<number> = [];
	const bend = (rand() - 0.5) * bendAmount;
	const n = Math.ceil((f.length * 1.3) / 3);
	for (let i = n; i >= 0; i--) {
		const d = i * 3;
		const a = f.heading + bend * (d / f.length) * 0.8;
		path.push(f.x - Math.cos(a) * d, f.y - Math.sin(a) * d);
	}
	f.path = path;
}

/** Koi markings by variety, in body coordinates so they bend with the fish. */
export function koiPattern(rand: () => number, variety: KoiVariety): Array<[number, number, number, number]> {
	const p: Array<[number, number, number, number]> = [];
	const blobs = (n: number, s0: number, s1: number, lat: number, r0: number, r1: number, flag: number) => {
		for (let i = 0; i < n; i++) p.push([lerp(s0, s1, rand()), (rand() * 2 - 1) * lat, lerp(r0, r1, rand()), flag]);
	};
	switch (variety) {
		case "kohaku": // white with large red patches, often a red head
			p.push([0.08, (rand() - 0.5) * 0.4, 0.07, P_RED]);
			blobs(3 + Math.floor(rand() * 2), 0.2, 0.68, 0.7, 0.06, 0.1, P_RED);
			break;
		case "sanke": // kohaku plus small black spots
			blobs(3, 0.12, 0.65, 0.7, 0.05, 0.09, P_RED);
			blobs(5, 0.18, 0.7, 0.9, 0.015, 0.03, P_BLACK);
			break;
		case "showa": // black base, red and white patches
			blobs(3, 0.06, 0.6, 0.7, 0.06, 0.09, P_RED);
			blobs(3, 0.15, 0.75, 0.8, 0.04, 0.07, P_WHITE);
			break;
		case "shiro": // white with black patches
			blobs(4, 0.12, 0.72, 0.85, 0.035, 0.07, P_BLACK);
			break;
		case "ogon": // solid metallic gold, a lighter head
			p.push([0.06, 0, 0.06, P_WHITE]);
			break;
	}
	return p;
}

export function makeFish(
	rand: () => number,
	species: FishSpecies,
	length: number,
	x: number,
	y: number,
	heading: number,
	ghost: boolean,
	variety?: KoiVariety,
): Fish {
	const m = MOTION[species];
	const spots: Array<[number, number, number, number]> = [];
	if (species === "leopard") for (let i = 0; i < 26; i++) spots.push([0.12 + rand() * 0.7, rand() * 2 - 1, 0.012 + rand() * 0.016, 0]);
	const kv: KoiVariety = variety ?? (["kohaku", "kohaku", "sanke", "sanke", "showa", "ogon"] as const)[Math.floor(rand() * 6)];
	if (species === "koi") spots.push(...koiPattern(rand, kv));
	// cod: dark brown mottling all over the back
	if (species === "cod") for (let i = 0; i < 22; i++) spots.push([0.1 + rand() * 0.72, rand() * 1.8 - 0.9, 0.014 + rand() * 0.02, P_BLACK]);
	const speed = (ghost ? 0.55 : 1) * lerp(m.cruise[0], m.cruise[1], rand());
	const f: Fish = {
		x,
		y,
		heading,
		v: speed,
		vTarget: speed,
		speed,
		angVel: 0,
		mode: "cruise",
		modeLeft: rand() * 3,
		ampScale: MODE_AMP.cruise,
		beat: m.beatBase + (m.beatGain * speed) / length,
		roll: 0,
		wanderA: 0,
		retargetIn: 0,
		tx: x + Math.cos(heading) * 300,
		ty: y + Math.sin(heading) * 300,
		exiting: false,
		scatterA: 0,
		scatterLeft: 0,
		length,
		species,
		phase: rand() * Math.PI * 2,
		path: [],
		spots,
		ghost,
		group: -1,
		variety: kv,
		depth: 0,
		depthBase: ghost
			? 0
			: species === "koi" || species === "kodama"
				? rand() * 0.25
				: species === "minnow" || species === "saury" || species === "mackerel"
					? 0.15 + rand() * 0.4
					: species === "cod"
						? 0.35 + rand() * 0.2
						: species === "rainbow"
							? rand() * 0.15
							: 0.1 + rand() * 0.45,
		brake: 0,
		prevV: speed,
		orbit: null,
		butterfly: false,
		rippleCd: rand() * 2,
		pers: 0.8 + rand() * 0.45,
		accV: 0,
		snap: 0,
		leader: null,
		followSide: 1,
		nibble: null,
		surface: 0,
		midX: x,
		midY: y,
	};
	f.depth = f.depthBase;
	prefillPath(f, rand, species === "minnow" || species === "saury" ? 0.6 : 1.6);
	return f;
}

/** A start position + heading either inside the view or just off one edge, aimed inward. */
export function placement(rand: () => number, w: number, h: number, margin: number, inside: boolean) {
	if (inside) return { x: w * (0.1 + rand() * 0.8), y: h * (0.1 + rand() * 0.8), heading: rand() * Math.PI * 2 };
	const edge = Math.floor(rand() * 4);
	const x = edge === 0 ? -margin : edge === 1 ? w + margin : rand() * w;
	const y = edge === 2 ? -margin : edge === 3 ? h + margin : rand() * h;
	const heading = Math.atan2(h * (0.25 + rand() * 0.5) - y, w * (0.25 + rand() * 0.5) - x) + (rand() - 0.5) * 0.6;
	return { x, y, heading };
}

/** Pick a waypoint, preferring open water ahead; sometimes leave the screen. */
export function pickWaypoint(from: { x: number; y: number; heading: number }, rand: () => number, w: number, h: number, others: Array<Fish>, self?: Fish) {
	if (rand() < 0.12) {
		const a = from.heading + (rand() - 0.5) * 1.0;
		return { x: from.x + Math.cos(a) * (w + h), y: from.y + Math.sin(a) * (w + h), exiting: true };
	}
	let best = -Infinity;
	let bx = w / 2;
	let by = h / 2;
	for (let k = 0; k < 6; k++) {
		const x = w * (0.1 + rand() * 0.8);
		const y = h * (0.1 + rand() * 0.8);
		let d = 1e9;
		for (const o of others) if (o !== self && !o.ghost) d = Math.min(d, Math.hypot(o.x - x, o.y - y), Math.hypot(o.tx - x, o.ty - y));
		// prefer points roughly ahead: fish rarely reverse on the spot
		const ahead = Math.cos(Math.atan2(y - from.y, x - from.x) - from.heading);
		const score = Math.min(d, 400) + ahead * 160;
		if (score > best) {
			best = score;
			bx = x;
			by = y;
		}
	}
	return { x: bx, y: by, exiting: false };
}

/** Switch swim mode when the current one runs out (burst → glide → …). */
export function nextMode(f: Fish, rand: () => number) {
	const m = MOTION[f.species];
	if (!m.burstGlide) {
		// sharks: steady cruising with slow, subtle speed changes, now and then a slow patrol
		const r = rand();
		if (r < 0.08) {
			f.mode = "burst";
			f.vTarget = f.speed * m.burstMul;
			f.modeLeft = 1.5 + rand() * 1.5;
		} else if (r < 0.32 && !f.ghost) {
			f.mode = "cruise";
			f.vTarget = f.speed * (0.48 + rand() * 0.14);
			f.modeLeft = (6 + rand() * 7) * f.pers;
		} else {
			f.mode = "cruise";
			f.vTarget = f.speed * (0.82 + rand() * 0.32);
			f.modeLeft = (3 + rand() * 5) * f.pers;
		}
		return;
	}
	const koi = koiLike(f.species) || f.species === "cod";
	if (f.mode === "burst") {
		f.mode = "glide";
		f.modeLeft = f.departing ? 0.3 + rand() * 0.4 : koi ? 1.1 + rand() * 1.8 : 0.35 + rand() * 0.6;
	} else if (f.mode === "glide" && !f.departing && rand() < m.hoverChance) {
		f.mode = "hover";
		f.vTarget = 3 + rand() * 6;
		f.modeLeft = (2.5 + rand() * 4) * f.pers;
		// a hovering koi sometimes rises to gulp at the surface
		if (koi && !f.nibble && !f.departing && rand() < 0.35) f.nibble = { x: f.x, y: f.y, px: NaN, py: NaN, left: f.modeLeft, feeding: true, gulp: 0.3, age: 0 };
	} else if (f.mode === "glide" && koi && rand() < 0.35) {
		f.mode = "cruise";
		f.vTarget = f.speed * (0.8 + rand() * 0.3);
		f.modeLeft = 1.5 + rand() * 2.5;
	} else {
		f.mode = "burst";
		f.vTarget = f.speed * m.burstMul * (0.8 + rand() * 0.4);
		f.modeLeft = koi ? 0.35 + rand() * 0.45 : 0.15 + rand() * 0.25;
	}
	f.modeLeft *= f.mode === "burst" ? 1 : f.pers;
	// followers keep up: faster when they've fallen behind, easier when close
	const ld = f.leader;
	if (ld && f.mode !== "glide") {
		const d = Math.hypot(ld.x - f.x, ld.y - f.y);
		f.vTarget *= clamp(d / (f.length * 1.3), 0.7, 1.6);
	}
}

/** Kick a fish into a fast burst away from a point. */
export function startle(f: Fish, awayX: number, awayY: number, rand: () => number, strength = 1) {
	const m = MOTION[f.species];
	f.scatterA = Math.atan2(f.y - awayY, f.x - awayX) + (rand() - 0.5) * 1.2;
	f.scatterLeft = 0.5 + rand() * 0.4;
	f.nibble = null; // a scare ends any feeding
	f.mode = "burst";
	f.vTarget = f.speed * m.burstMul * (1 + 0.3 * strength);
	f.modeLeft = 0.4 + rand() * 0.3;
}

export function stepFish(f: Fish, dt: number, speedMul: number, world: World, layer: Array<Fish>) {
	const { w, h, rand } = world;
	const m = MOTION[f.species];
	const L = f.length;
	const hx = Math.cos(f.heading);
	const hy = Math.sin(f.heading);

	// ---- swim mode / speed
	f.modeLeft -= dt;
	if (f.modeLeft <= 0 && !(f.nibble?.feeding && f.mode === "hover")) nextMode(f, rand);
	if (f.mode === "glide") {
		f.v *= Math.exp(-dt / m.glideTau);
		f.accV *= Math.exp(-dt * 4);
	} else {
		// critically damped speed spring: accelerations ramp in and out instead of snapping
		const wn =
			(f.species === "minnow" || f.species === "saury" || f.species === "mackerel"
				? 4.5
				: koiLike(f.species) || (f.departing && f.species === "rainbow")
					? 2.0
					: 1.0) * (f.scatterLeft > 0 || f.snap > 0 ? 2.5 : 1);
		f.accV += (wn * wn * (f.vTarget - f.v) - 2 * wn * f.accV) * dt;
		f.accV = clamp(f.accV, -m.accel * 1.5, m.accel * 1.5);
		f.v = Math.max(0, f.v + f.accV * dt);
	}
	const shark = isShark(f.species);
	if (f.snap > 0) f.snap -= dt;
	else if (shark && !f.ghost && !f.exiting && f.x > w * 0.15 && f.x < w * 0.85 && f.y > h * 0.15 && f.y < h * 0.85 && rand() < dt / 50) {
		// a rare, sudden change of mind: a quick hard turn and a push of speed
		const a = f.heading + (rand() < 0.5 ? -1 : 1) * (1.4 + rand() * 0.9);
		f.snap = 1.6;
		f.scatterA = a;
		f.scatterLeft = 1.0;
		f.mode = "burst";
		f.vTarget = f.speed * 1.45;
		f.modeLeft = 1.8;
		f.tx = f.x + Math.cos(a) * 450;
		f.ty = f.y + Math.sin(a) * 450;
		f.retargetIn = 3 + rand() * 2;
	}

	// ---- steering: sum of desired-direction vectors
	let dx = 0;
	let dy = 0;
	const add = (vx: number, vy: number, wgt: number) => {
		const l = Math.hypot(vx, vy);
		if (l > 1e-6) {
			dx += (vx / l) * wgt;
			dy += (vy / l) * wgt;
		}
	};
	const school = f.group >= 0 ? world.schools.get(f.group) : undefined;
	let exiting = f.exiting;
	if (school && school.n > 1) {
		// boids: cohesion, alignment, separation (within the school) + shared goal
		exiting = school.exiting;
		const ccx = (school.cx * school.n - f.x) / (school.n - 1);
		const ccy = (school.cy * school.n - f.y) / (school.n - 1);
		const dc = Math.hypot(ccx - f.x, ccy - f.y);
		add(ccx - f.x, ccy - f.y, clamp((dc - L * 0.8) / (L * 2), 0, 1.6));
		add(school.hx, school.hy, 1.1);
		add(school.tx - f.x, school.ty - f.y, 0.55);
		for (const o of layer) {
			if (o === f || o.group !== f.group) continue;
			const d = Math.hypot(o.x - f.x, o.y - f.y);
			const R = L * 0.95;
			if (d < R) add(f.x - o.x, f.y - o.y, 2.4 * (1 - d / R));
		}
	} else if (f.leader && !f.nibble) {
		// loose pair / trio: hold a spot behind and beside the leader, roughly matching its heading
		const ld = f.leader;
		const lh = ld.heading;
		const gx = ld.x - Math.cos(lh) * L * 0.8 - Math.sin(lh) * f.followSide * L * 0.68;
		const gy = ld.y - Math.sin(lh) * L * 0.8 + Math.cos(lh) * f.followSide * L * 0.68;
		const d = Math.hypot(gx - f.x, gy - f.y);
		add(gx - f.x, gy - f.y, clamp(d / (L * 0.6), 0.25, 1.5));
		add(Math.cos(lh), Math.sin(lh), 0.45);
		exiting = f.exiting = ld.exiting;
		// join the leader when it stops to feed
		if (ld.nibble?.feeding && !Number.isNaN(ld.nibble.px) && rand() < dt * 0.6) {
			const a = Math.atan2(ld.nibble.y - ld.nibble.py, ld.nibble.x - ld.nibble.px) + f.followSide * (0.7 + rand() * 0.5);
			const pr = Math.hypot(ld.nibble.x - ld.nibble.px, ld.nibble.y - ld.nibble.py);
			f.nibble = {
				x: ld.nibble.px + Math.cos(a) * pr,
				y: ld.nibble.py + Math.sin(a) * pr,
				px: ld.nibble.px,
				py: ld.nibble.py,
				left: 3 + rand() * 4,
				feeding: false,
				gulp: 0.5,
				age: 0,
			};
		}
	} else {
		f.retargetIn -= dt;
		if (!f.nibble && (f.retargetIn <= 0 || Math.hypot(f.tx - f.x, f.ty - f.y) < L * 0.6)) {
			f.retargetIn = 4 + rand() * 5;
			const pads = world.pads;
			if (f.species === "koi" && pads.length && rand() < 0.3) {
				// swim to a lily pad and nibble at its edge
				const near = pads
					.map((p) => ({ p, d: Math.hypot(p.x - f.x, p.y - f.y) }))
					.sort((a, b) => a.d - b.d)
					.slice(0, 3);
				const { p, d } = near[Math.floor(rand() * near.length)];
				const k = (p.r * 0.85) / Math.max(1, d);
				f.nibble = {
					x: p.x + (f.x - p.x) * k,
					y: p.y + (f.y - p.y) * k,
					px: p.x,
					py: p.y,
					left: (3 + rand() * 5) * f.pers,
					feeding: false,
					gulp: 0.4,
					age: 0,
				};
				f.exiting = exiting = false;
			} else {
				const wp = pickWaypoint(f, rand, w, h, layer, f);
				f.tx = wp.x;
				f.ty = wp.y;
				f.exiting = exiting = wp.exiting;
			}
		}
		// (a fish on its way out of the pond heads there firmly)
		if (!f.nibble) add(f.tx - f.x, f.ty - f.y, f.departing ? 2.6 : f.mode === "hover" ? 0.25 : 1);
	}
	const nb = f.nibble;
	if (nb) {
		const pad = !Number.isNaN(nb.px);
		if (!nb.feeding) {
			// approach: slow down near the pad; give up if it takes too long
			const d = Math.hypot(nb.x - f.x, nb.y - f.y);
			nb.age += dt;
			if (nb.age > 20) f.nibble = null;
			if (f.mode === "hover") {
				f.mode = "cruise";
				f.vTarget = f.speed * 0.9;
				f.modeLeft = 2;
			}
			add(nb.x - f.x, nb.y - f.y, d < L * 2 ? 2.2 : 1.8);
			if (d < L * 0.9) {
				f.mode = "cruise";
				f.vTarget = Math.min(f.vTarget, 10 + d * 0.15);
				f.modeLeft = 1;
			}
			if (d < L * 0.3) {
				nb.feeding = true;
				f.mode = "hover";
				f.vTarget = 2.5;
				f.modeLeft = nb.left;
			}
		} else {
			// feeding: nose to the pad edge (or just hang at the surface), mouth working
			if (pad) add(nb.px - f.x, nb.py - f.y, 1.2);
			nb.left -= dt;
			nb.gulp -= dt;
			if (nb.gulp <= 0) {
				nb.gulp = 0.7 + rand() * 1.1;
				world.events.push({ x: f.x + Math.cos(f.heading) * L * 0.06, y: f.y + Math.sin(f.heading) * L * 0.06 });
			}
			if (nb.left <= 0) {
				f.nibble = null;
				f.mode = "cruise";
				f.vTarget = f.speed * 0.8;
				f.modeLeft = 2;
				f.retargetIn = 0;
			}
		}
	}
	f.surface += ((nb?.feeding ? 1 : 0) - f.surface) * Math.min(1, dt * 0.9);
	// wander: a slowly drifting offset angle (smooth random walk)
	f.wanderA = clamp(f.wanderA + (rand() * 2 - 1) * m.wander * f.pers * Math.sqrt(dt) * 1.6, -0.9, 0.9) * Math.exp(-dt * 0.3);
	add(Math.cos(f.heading + f.wanderA), Math.sin(f.heading + f.wanderA), nb?.feeding ? 0.15 : 0.6);
	if (f.scatterLeft > 0) {
		f.scatterLeft -= dt;
		add(Math.cos(f.scatterA), Math.sin(f.scatterA), 3.2);
	}

	// other fish: keep clear (other schools / species); small fish flee sharks
	for (const o of layer) {
		if (o === f || (f.group >= 0 && o.group === f.group)) continue;
		// nearest of the other fish's head and mid-body
		let ox = o.x - f.x;
		let oy = o.y - f.y;
		let d = Math.hypot(ox, oy);
		const mx = o.midX - f.x;
		const my = o.midY - f.y;
		const dm = Math.hypot(mx, my);
		if (dm < d) {
			ox = mx;
			oy = my;
			d = dm;
		}
		const prey = !isShark(f.species) && isShark(o.species);
		const pair = f.leader === o || o.leader === f || (f.leader !== null && f.leader === o.leader);
		const R = prey ? o.length * 0.65 + L * 0.6 : (L + o.length) * (pair ? 0.42 : 0.5);
		if (d < R && d > 1e-3) {
			const k = 1 - d / R;
			// steer sideways rather than straight back: pick the side that's already turning away
			const side = ox * -hy + oy * hx > 0 ? -1 : 1;
			add(-hy * side - (ox / d) * 0.6, hx * side - (oy / d) * 0.6, (prey ? 2.4 : 2.3) * k * k * clamp(o.length / L, 0.3, 1.5));
			if (prey && d < o.length * 0.7 && f.scatterLeft <= 0 && rand() < dt * 3) startle(f, o.x, o.y, rand, 0.6);
			// soft collision: bodies at about the same depth don't pass through each other
			const minD = (SHAPES[f.species].girth * L + SHAPES[o.species].girth * o.length) * 1.25 + 6;
			if (!f.ghost && d < minD && Math.abs(f.depth - o.depth) < 0.3) {
				const push = (minD - d) * Math.min(1, dt * 10);
				f.x -= (ox / d) * push;
				f.y -= (oy / d) * push;
			}
		}
	}

	if (!f.ghost) {
		// obstacles (rocks firmly, lily pads loosely): look ahead and slide around them
		const look = L * 0.5 + f.v * 1.1;
		const px = f.x + hx * look;
		const py = f.y + hy * look;
		for (const ob of world.obstacles) {
			if (ob.pad && nb) continue;
			const firm = isShark(f.species) ? ob.firm * 0.35 : ob.firm;
			if (firm <= 0) continue;
			const d = Math.hypot(px - ob.x, py - ob.y);
			const R = ob.r + L * 0.35;
			if (d < R) {
				const side = (ob.x - f.x) * -hy + (ob.y - f.y) * hx > 0 ? -1 : 1;
				add(-hy * side, hx * side, 2.2 * firm * (1 - d / R));
			}
		}
		// pointer: everyone eases away; quick flicks of the cursor startle small fish
		const p = world.pointer;
		if (p?.active) {
			const d = Math.hypot(f.x - p.x, f.y - p.y);
			const pv = Math.hypot(p.vx, p.vy);
			if (f.species === "koi") {
				// koi are curious: they drift over to a calm cursor and hang near it; a fast flick spooks them
				const R = 460 * f.pers;
				if (d < R) {
					if (pv > 700 && d < 220 && f.scatterLeft <= 0) startle(f, p.x, p.y, rand, 0.4);
					else if (pv < 450 && !f.nibble && !f.departing) {
						if (d > L * 0.55) add(p.x - f.x, p.y - f.y, 0.5 + 1.4 * (1 - d / R));
						else add(f.x - p.x, f.y - p.y, 0.8);
						if (d < L * 1.3 && f.mode !== "glide") f.vTarget = Math.min(f.vTarget, 6 + d * 0.08);
					}
				}
			} else if (f.species === "minnow" || f.species === "saury" || f.species === "mackerel") {
				const R = 230 + L;
				if (d < R) {
					add(f.x - p.x, f.y - p.y, 3.4 * (1 - d / R));
					if ((pv > 250 || d < 90) && f.scatterLeft <= 0 && rand() < dt * 6) startle(f, p.x, p.y, rand);
				}
			} else {
				const R = 150 + L * 0.3;
				if (d < R) add(f.x - p.x, f.y - p.y, 0.9 * (1 - d / R));
			}
		}
	}

	// edges: look ahead and turn early instead of bouncing
	if (!exiting) {
		const look = L * 0.8 + f.v * 1.8;
		const qx = f.x + hx * look;
		const qy = f.y + hy * look;
		const mx = Math.max(40, w * 0.05);
		const my = Math.max(40, h * 0.06);
		let ex = 0;
		let ey = 0;
		if (qx < mx) ex = (mx - qx) / look;
		else if (qx > w - mx) ex = (w - mx - qx) / look;
		if (qy < my) ey = (my - qy) / look;
		else if (qy > h - my) ey = (h - my - qy) / look;
		if (ex || ey) add(ex, ey, 2.6 * Math.min(1.5, Math.hypot(ex, ey) * 2));
	}

	// ---- turn toward the desired heading with limited angular speed / acceleration
	if (dx || dy) {
		const err = wrapAngle(Math.atan2(dy, dx) - f.heading);
		// tighter turns need speed; hovering fish still pivot slowly
		const snap = f.snap > 0 ? 1 : 0;
		const maxW = Math.max(f.v, f.speed * 0.35) / (m.turnRadius * (1 - 0.35 * snap) * L);
		const target = clamp(err * 2.2, -maxW, maxW);
		const aa = m.angAccel * (1 + 2.5 * snap);
		f.angVel += clamp(target - f.angVel, -aa * dt, aa * dt);
	} else {
		f.angVel *= Math.exp(-dt * 2);
	}
	f.heading += f.angVel * dt * speedMul;
	f.x += Math.cos(f.heading) * f.v * speedMul * dt;
	f.y += Math.sin(f.heading) * f.v * speedMul * dt;
	// everything drifts a little with the pond's slow current
	const drift = f.ghost ? 0.5 : 1;
	f.x += world.current.x * drift * speedMul * dt;
	f.y += world.current.y * drift * speedMul * dt;

	bodyUpdate(f, dt, speedMul, MODE_AMP[f.mode] + Math.min(0.15, Math.abs(f.angVel) * 0.12), f.mode === "glide", f.mode === "hover");
}

/** Tail beat, amplitude, banking, fin flare, and the head's path (which the body follows). */
export function bodyUpdate(f: Fish, dt: number, speedMul: number, ampTarget: number, gliding: boolean, hovering: boolean) {
	const m = MOTION[f.species];
	const L = f.length;
	// frequency follows speed, amplitude follows the swim mode
	const beatTarget = Math.min(m.beatMax, m.beatBase + (m.beatGain * f.v) / L) * (gliding ? 0.4 : 1);
	f.beat += (beatTarget - f.beat) * Math.min(1, dt * 3);
	f.ampScale += (ampTarget - f.ampScale) * Math.min(1, dt * 4);
	f.phase += dt * Math.PI * 2 * f.beat * speedMul;
	f.roll += (clamp((f.v * f.angVel) / 70, -1, 1) - f.roll) * Math.min(1, dt * 3);
	// slowing down (or hovering) flares the pectoral fins
	const decel = dt > 0 ? (f.prevV - f.v) / dt : 0;
	f.brake += (clamp(decel / 30, 0, 1) + (hovering ? 0.45 : 0) - f.brake) * Math.min(1, dt * 5);
	f.prevV = f.v;

	const pth = f.path;
	const lx = pth[pth.length - 2];
	const ly = pth[pth.length - 1];
	if (Math.hypot(f.x - lx, f.y - ly) >= Math.min(3, L / 30)) pth.push(f.x, f.y);
	// trim history longer than the body needs
	let acc = 0;
	for (let i = pth.length - 2; i >= 2; i -= 2) {
		acc += Math.hypot(pth[i] - pth[i - 2], pth[i + 1] - pth[i - 1]);
		if (acc > L * 1.4) {
			pth.splice(0, i - 2);
			break;
		}
	}
}

/** Sample the body spine: points + unit normals at arc fractions s. */
export function sampleSpine(sh: Fish, n: number, sMax: number) {
	const pts = new Float32Array(n * 4); // x, y, nx, ny
	const wave = MOTION[sh.species];
	const p = sh.path;
	const L = sh.length;
	let i = p.length - 2;
	let acc = 0;
	// the newest path point lags the head a little — start from the head itself
	let ax = sh.x;
	let ay = sh.y;
	let bx = p[i];
	let by = p[i + 1];
	let seg = Math.hypot(bx - ax, by - ay);
	for (let k = 0; k < n; k++) {
		const s = (k / (n - 1)) * sMax;
		const target = s * L;
		while (acc + seg < target && i >= 2) {
			acc += seg;
			ax = bx;
			ay = by;
			i -= 2;
			bx = p[i];
			by = p[i + 1];
			seg = Math.hypot(bx - ax, by - ay);
		}
		let x: number, y: number, tx: number, ty: number;
		if (seg > 1e-6) {
			const f = clamp((target - acc) / seg, 0, 4);
			x = ax + (bx - ax) * f;
			y = ay + (by - ay) * f;
			tx = (ax - bx) / seg;
			ty = (ay - by) / seg;
		} else {
			tx = Math.cos(sh.heading);
			ty = Math.sin(sh.heading);
			x = sh.x - tx * target;
			y = sh.y - ty * target;
		}
		// travelling body wave: ~zero at the head, growing toward the tail, moving backward
		const off = L * wave.amp * sh.ampScale * (0.05 + 0.95 * (s / sMax) ** wave.stiffness) * Math.sin(sh.phase - s * wave.waveLen * Math.PI * 2);
		pts[k * 4] = x - ty * off;
		pts[k * 4 + 1] = y + tx * off;
	}
	// normals from the displaced spine so the outline follows the wave
	for (let k = 0; k < n; k++) {
		const a = Math.max(0, k - 1);
		const b = Math.min(n - 1, k + 1);
		const tx = pts[a * 4] - pts[b * 4];
		const ty = pts[a * 4 + 1] - pts[b * 4 + 1];
		const l = Math.hypot(tx, ty) || 1;
		pts[k * 4 + 2] = -ty / l;
		pts[k * 4 + 3] = tx / l;
	}
	return pts;
}
