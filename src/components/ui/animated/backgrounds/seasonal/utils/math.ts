export function clamp(n: number, a: number, b: number): number {
	return Math.max(a, Math.min(b, n));
}

export function lerp(a: number, b: number, t: number): number {
	return a + (b - a) * t;
}

/** Deterministic 0–1 RNG (Mulberry32). */
export function mulberry32(seed: number): () => number {
	let s = seed >>> 0;
	return (): number => {
		s += 0x6d2b79f5;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function hash2(x: number, y: number, seed = 0): number {
	let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ seed) >>> 0;
	h += 0x6d2b79f5;
	let t = h;
	t = Math.imul(t ^ (t >>> 15), t | 1);
	t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const INK_FONT = '"Shippori Mincho", "BIZ UDPMincho", "Noto Serif CJK JP", "Yu Mincho", "Hiragino Mincho ProN", serif';
