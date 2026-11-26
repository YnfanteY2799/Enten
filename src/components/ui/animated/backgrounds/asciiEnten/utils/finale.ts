import type { RGB } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

/** ink of the three finale columns: vermilion (vengeance), steel (sword), jade (peace) */
export const FIN_TINT: Array<RGB> = [
	[0.93, 0.32, 0.22],
	[0.86, 0.9, 0.96],
	[0.58, 0.86, 0.7],
];

/** right to left, as vertical Japanese is read */
export const FIN_WORDS = [{ chars: "復讐" }, { chars: "剣" }, { chars: "平和" }];

/** seconds into the finale when Enten appears (the three kanji are drawn by then) */
export const FIN_SWORD_AT = 6.0;

/** the hilt inks in, then the blade slides out: this long in all */
export const FIN_SWORD_REVEAL = 2.4;

export const POPCOUNT4 = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
