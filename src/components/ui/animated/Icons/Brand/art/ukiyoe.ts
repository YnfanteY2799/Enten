import { createPrintArt, type PrintArt } from "./ukiyoe-print.ts";
import { createWaveArt, type WaveArt } from "./ukiyoe-wave.ts";

/** Everything the ukiyo-e entrance draws, for one optical size. */
export type UkiyoeArt = { wave: WaveArt; print: PrintArt };

/**
 * Large drawing: the full wave (many claws, five stripes, a swell with its own foam, spray). Glyph drawing (below 72 px):
 * fewer, fatter claws and stripes, thicker keylines, no spray or registration marks, a bigger seal with heavier strokes.
 */
const SPECS = {
	full: { seed: 31, stripes: 5, claws: { count: 11, length: [26, 62] as [number, number], width: 9 }, swellClaws: 7, keyline: 5, spray: 16 },
	glyph: { seed: 31, stripes: 3, claws: { count: 6, length: [40, 78] as [number, number], width: 16 }, swellClaws: 4, keyline: 10, spray: 0 },
} as const;

let full: UkiyoeArt | undefined;
let glyph: UkiyoeArt | undefined;

/** Built on first use, so apps that never play this entrance never pay for it. */
export function getUkiyoeArt(isGlyph: boolean): UkiyoeArt {
	if (isGlyph) {
		glyph ??= { wave: createWaveArt(SPECS.glyph), print: createPrintArt({ isGlyph: true }) };
		return glyph;
	}
	full ??= { wave: createWaveArt(SPECS.full), print: createPrintArt({ isGlyph: false }) };
	return full;
}
