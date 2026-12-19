export type Rng = () => number;

/** Seeded mulberry32. */
export function rngFrom(seed: number): Rng {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function range(rng: Rng, min: number, max: number): number {
	return min + (max - min) * rng();
}

export function pick<T>(rng: Rng, items: ReadonlyArray<T>, fallback: T): T {
	return items[Math.floor(rng() * items.length)] ?? fallback;
}

export function hash2(x: number, y: number, seed: number): number {
	let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1274126177);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t: number): number {
	return t * t * (3 - 2 * t);
}

/** Smooth value noise in 0..1. */
export function noise2(x: number, y: number, seed = 0): number {
	const ix = Math.floor(x);
	const iy = Math.floor(y);
	const fx = smooth(x - ix);
	const fy = smooth(y - iy);
	const a = hash2(ix, iy, seed);
	const b = hash2(ix + 1, iy, seed);
	const c = hash2(ix, iy + 1, seed);
	const d = hash2(ix + 1, iy + 1, seed);
	return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

export function noise1(x: number, seed = 0): number {
	return noise2(x, 0.5, seed);
}

/** Fractal value noise in 0..1. */
export function fbm(x: number, y: number, seed = 0, octaves = 4): number {
	let sum = 0;
	let amp = 0.5;
	let norm = 0;
	let f = 1;
	for (let i = 0; i < octaves; i++) {
		sum += noise2(x * f, y * f, seed + i * 17) * amp;
		norm += amp;
		amp *= 0.5;
		f *= 2.03;
	}
	return sum / norm;
}
