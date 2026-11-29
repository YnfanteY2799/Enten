import { clamp, wrapAngle } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import type { Bubble, DecorConfig, Petal, Pond, Ripple, Dragonfly, SafeArea } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

/** What the pond's small life needs from the scene. */
export interface PondLifeEnv {
	rand: () => number;
	D: DecorConfig;
	safe: SafeArea;
	petals: Array<Petal>;
	dragonflies: Array<Dragonfly>;
	bubbles: Array<Bubble>;
	ripples: Array<Ripple>;
	/** koi touching the surface this step */
	events: Array<{ x: number; y: number }>;
	/** the water current (px/s) */
	current: { x: number; y: number };
	addWave: (x: number, y: number, amp: number, rippleSpeed?: number, life?: number) => void;
	pond: () => Pond;
	width: () => number;
	height: () => number;
	/** simulation seconds */
	time: () => number;
}

export interface PondLife {
	step: (dt: number) => void;
}

/** Bubbles, ripples, drifting petals and dragonflies: the pond's ambient life. */
export function createPondLife(env: PondLifeEnv): PondLife {
	const { rand, D, safe, petals, dragonflies, bubbles, ripples, events, current, addWave } = env;
	const hasDecor = D.level > 0;
	let petalClock = 2;
	let bubbleClock = 0;
	let rippleClock = 1;
	const step = (dt: number): void => {
		if (D.bubbles && env.pond().sources.length) {
			bubbleClock -= dt;
			if (bubbleClock <= 0) {
				bubbleClock = 0.25 + rand() * 0.6;
				const [sx, sy] = env.pond().sources[Math.floor(rand() * env.pond().sources.length)];
				const n = 1 + Math.floor(rand() * 3);
				for (let k = 0; k < n; k++)
					bubbles.push({
						x: clamp(sx + (rand() - 0.5) * 60, 4, env.width() - 4),
						y: clamp(sy + (rand() - 0.5) * 30, 4, env.height() - 4) + k * 14,
						vy: 16 + rand() * 18,
						phase: rand() * 10,
						age: 0,
						life: 2.5 + rand() * 3,
					});
			}
		}
		for (let k = bubbles.length - 1; k >= 0; k--) {
			const b = bubbles[k];
			b.age += dt;
			b.y -= b.vy * dt;
			b.x += Math.sin(env.time() * 2.2 + b.phase) * 9 * dt;
			if (b.age > b.life) bubbles.splice(k, 1);
		}
		if (D.ripples && env.pond().lilies.length) {
			rippleClock -= dt;
			if (rippleClock <= 0) {
				rippleClock = (1.6 + rand() * 2.2) / (env.pond().level >= 3 ? 1.8 : env.pond().level === 2 ? 1.3 : 1);
				const l = env.pond().lilies[Math.floor(rand() * env.pond().lilies.length)];
				if (env.pond().level >= 3 && rand() < 0.35) {
					// a drop or an insect touching open water
					const x = rand() * env.width();
					const y = rand() * env.height();
					ripples.push({ x, y, r0: 4, age: 0 });
				} else ripples.push({ x: l.x, y: l.y, r0: l.r + 6, age: 0 });
			}
		}
		// koi touching the surface: a small ring and a bubble or two
		for (const e of events) {
			if (hasDecor && D.ripples && ripples.length < 24) ripples.push({ x: e.x, y: e.y, r0: 5, age: 0.9 });
			addWave(e.x, e.y, 0.8, 32, 2.2); // a koi touching the surface
			const n = 1 + Math.floor(rand() * 2);
			for (let k = 0; k < n; k++)
				bubbles.push({
					x: e.x + (rand() - 0.5) * 14,
					y: e.y + (rand() - 0.5) * 10,
					vy: 6 + rand() * 8,
					phase: rand() * 10,
					age: 0,
					life: 0.8 + rand() * 0.8,
				});
		}
		// petals drift on the current and slowly sink
		if (D.petals && env.pond().level >= 2) {
			petalClock -= dt;
			const max = env.pond().level >= 3 ? 10 : 4;
			if (petalClock <= 0) {
				petalClock = env.pond().level >= 3 ? 1.2 + rand() * 1.5 : 3 + rand() * 3;
				const fl = env.pond().lilies.filter((l) => l.flower);
				if (petals.length < max && fl.length) {
					const l = fl[Math.floor(rand() * fl.length)];
					const pt = {
						x: l.x + (rand() - 0.5) * l.r,
						y: l.y + (rand() - 0.5) * l.r,
						rot: rand() * Math.PI,
						vr: (rand() - 0.5) * 0.6,
						color: l.flower!.color,
						age: 0,
						life: 14 + rand() * 12,
						phase: rand() * 10,
					};
					petals.push(pt);
					addWave(pt.x, pt.y, 0.32, 22, 1.5); // a petal lands
				}
			}
		}
		for (let k = petals.length - 1; k >= 0; k--) {
			const pt = petals[k];
			pt.age += dt;
			pt.x += (current.x * 2.2 + Math.sin(env.time() * 0.4 + pt.phase) * 5) * dt;
			pt.y += (current.y * 2.2 + Math.cos(env.time() * 0.33 + pt.phase) * 4) * dt;
			pt.rot += pt.vr * dt;
			if (pt.age > pt.life || pt.x < -20 || pt.y < -20 || pt.x > env.width() + 20 || pt.y > env.height() + 20) petals.splice(k, 1);
		}
		// dragonflies: dart, hover, dart again; they avoid the overlay
		for (const d of dragonflies) {
			d.phase += dt;
			if (d.rest > 0) {
				d.rest -= dt;
				d.x += Math.sin(d.phase * 3.1) * 6 * dt;
				d.y += Math.cos(d.phase * 2.3) * 4 * dt;
				if (d.rest <= 0) {
					for (let k = 0; k < 8; k++) {
						d.tx = env.width() * (0.03 + rand() * 0.94);
						d.ty = env.height() * (0.05 + rand() * 0.9);
						const inSafe =
							d.tx > safe.x * env.width() - 40 &&
							d.tx < (safe.x + safe.w) * env.width() + 40 &&
							d.ty > safe.y * env.height() - 40 &&
							d.ty < (safe.y + safe.h) * env.height() + 40;
						if (!inSafe && Math.hypot(d.tx - d.x, d.ty - d.y) > 150) break;
					}
				}
			} else {
				const dx = d.tx - d.x;
				const dy = d.ty - d.y;
				const dist = Math.hypot(dx, dy);
				const want = Math.atan2(dy, dx);
				d.heading += wrapAngle(want - d.heading) * Math.min(1, dt * 6);
				const v = Math.min(260, 40 + dist * 2.2);
				d.x += Math.cos(d.heading) * v * dt;
				d.y += Math.sin(d.heading) * v * dt;
				if (dist < 12) d.rest = 0.8 + rand() * 2.5;
			}
		}
	};

	return { step };
}
