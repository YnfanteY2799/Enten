import { ditherAt, putCell, scatter, smoothstep, type Rgb } from "@/components/ui/dither/dither.ts";

type SkyFrame = {
	/** Row of the horizon. Little is drawn below it. */
	horizon: number;
	/** Column where the numbers start. The print goes quiet there, so they stay easy to read. */
	quietFrom: number;
	/** Column where text on the left ends. The print is quiet before it, the mirror of `quietFrom`. Leave out when nothing sits on the left. */
	quietTo?: number;
	/** The sun or moon, in cells. */
	light: { x: number; y: number; radius: number; color: Rgb; glow: Rgb; crescent: boolean };
	/** The palette's own ink. */
	ink: Rgb;
	/** The hour's colour, printed into the haze. `share` is how many of its dots take it, 0 to 1. */
	hour: { color: Rgb; share: number };
	/** The season's colour, printed into the mist the same way. */
	season: { color: Rgb; share: number };
	/** 0 to 1: how many stars are out. */
	stars: number;
	starColor: Rgb;
	/** Seconds, for the drift of the mist and the twinkle. */
	time: number;
	/** Opacity of the two ink tones, 0 to 255. */
	tones: readonly [thin: number, full: number];
};

/** The long flat mist bands of a woodblock print: height (share of the sky), thickness, and how they drift. */
const BANDS = [
	{ at: 0.34, thick: 0.05, wave: 0.021, speed: 0.05, phase: 0.6, weight: 0.42 },
	{ at: 0.6, thick: 0.07, wave: 0.015, speed: -0.035, phase: 2.4, weight: 0.5 },
	{ at: 0.84, thick: 0.09, wave: 0.011, speed: 0.028, phase: 4.4, weight: 0.5 },
] as const;

const STAR_COUNT = 46;

/** Ink strength of the mist at one cell: flat bands with soft ends that slide past each other. */
function mistAt(x: number, height: number, time: number): number {
	let strength = 0;
	for (const band of BANDS) {
		const core = 1 - Math.abs(height - band.at) / band.thick;
		if (core <= 0) continue;
		const along = Math.sin(x * band.wave + band.phase + time * band.speed) + 0.4 * Math.sin(x * band.wave * 2.7 + band.phase * 3);
		strength += band.weight * Math.min(1, core * 2) * smoothstep(0.05, 0.85, along);
	}
	return strength;
}

/** True where the disc of the sun or moon has ink. */
function discAt(x: number, y: number, light: SkyFrame["light"]): boolean {
	const dx = x - light.x;
	const dy = y - light.y;
	if (Math.hypot(dx, dy) > light.radius) return false;
	if (light.crescent) return Math.hypot(dx - light.radius * 0.55, dy + light.radius * 0.25) >= light.radius * 0.95;
	// The sun dissolves from below, the way it does over water.
	return 1.15 - 0.75 * smoothstep(0, light.radius, dy) > ditherAt(x, y);
}

/**
 * Paints the sky behind the river in the same dither: haze that thickens towards the horizon, drifting mist bands, stars, and the sun or moon.
 *
 * Why dots and not a gradient: a translucent orange over a blue card averages to grey-brown. Dots keep both colours whole and let the eye mix them.
 */
export function paintSky(image: ImageData, { horizon, quietFrom, quietTo = 0, light, ink, hour, season, stars, starColor, time, tones }: SkyFrame): void {
	const { width: cols } = image;
	const bottom = Math.min(image.height, horizon + 8);
	const reach = light.radius * 5.5;
	// How much ink a column takes. The same for every row, so it is worked out once and not for each cell.
	const quiet = new Float32Array(cols);
	for (let x = 0; x < cols; x++)
		quiet[x] = (1 - 0.72 * smoothstep(quietFrom - 12, quietFrom + 12, x)) * (quietTo > 0 ? 0.28 + 0.72 * smoothstep(quietTo - 12, quietTo + 12, x) : 1);
	image.data.fill(0);

	for (let y = 0; y < bottom; y++) {
		const height = y / horizon;
		// None at the top, where the header is.
		const haze = 0.55 * height * height;
		for (let x = 0; x < cols; x++) {
			const presence = quiet[x] ?? 1;
			if (discAt(x, y, light)) {
				putCell(image, x, y, light.color, 255);
				continue;
			}
			const distance = Math.hypot(x - light.x, (y - light.y) * 1.15);
			const glow = Math.max(0, 1 - distance / reach) ** 1.7 * 0.85 * presence;
			if (glow > ditherAt(x + 3, y + 5)) {
				putCell(image, x, y, light.glow, distance < light.radius * 2.4 ? 130 : 78);
				continue;
			}
			const mist = mistAt(x, height, time);
			const tone = Math.floor((haze + mist) * presence * 1.6 + ditherAt(x, y));
			if (tone <= 0) continue;
			// Another corner of the matrix picks the ink, so the colours sit side by side and never blend.
			const second = mist > haze ? season : hour;
			putCell(image, x, y, second.share > ditherAt(x + 2, y + 5) ? second.color : ink, tone === 1 ? tones[0] : tones[1]);
		}
	}

	for (let index = 0; index < STAR_COUNT * stars; index++) {
		const twinkle = 0.5 + 0.5 * Math.sin(time * (0.6 + scatter(index + 90)) + index);
		// Clear of the header and of the numbers: a star on a letter looks like dirt.
		const x = Math.floor(quietTo + scatter(index) * Math.max(0, Math.min(cols, quietFrom) - quietTo));
		const y = Math.floor((0.28 + 0.5 * scatter(index + 40)) * horizon);
		if (!discAt(x, y, light)) putCell(image, x, y, starColor, 60 + 160 * twinkle);
	}
}
