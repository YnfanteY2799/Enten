/** In CSS pixels of a card of medium size: the least that is seen of a series just begun, and of the air over one nearly done. */
const SHALLOWEST = 9;
const LEAST_AIR = 15;
const MEDIUM = 170;

/** How far the water is on its way in a second, as a share. */
const RISE = 2.4;

/**
 * Where the water of a card stands when it is flat, in CSS pixels from the top. One episode of a thousand is still seen, and so is the one that is
 * left. A finished series is under it whole: its surface is over the edge of the card.
 *
 * @example
 * ```ts
 * surfaceAt(0.5, 170, 255); // 127.5
 * ```
 */
export function surfaceAt(level: number, width: number, height: number): number {
	const k = Math.min(1.6, Math.max(0.3, width / MEDIUM));
	if (level >= 1) return -8 * k;
	return Math.min(height - SHALLOWEST * k, Math.max(LEAST_AIR * k, height * (1 - level)));
}

/** The level on its way to a new one. Without time in between it is there at once. */
export function risen(from: number, to: number, elapsed: number): number {
	return elapsed === 0 || Math.abs(to - from) < 0.002 ? to : from + (to - from) * Math.min(1, elapsed * RISE);
}
