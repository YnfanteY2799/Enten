import type { AsciiSharksVariant, KoiVariety, NewFishSpecies, SafeArea } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

export const VARIANT_PRESETS: Record<
	AsciiSharksVariant,
	{ sharkCount: number; koiCount: number; schoolCount: number; schoolSize: number; ghostCount: number; sharkScale: number }
> = {
	small: { sharkCount: 5, koiCount: 3, schoolCount: 0, schoolSize: 0, ghostCount: 3, sharkScale: 1 },
	medium: { sharkCount: 4, koiCount: 8, schoolCount: 1, schoolSize: 5, ghostCount: 3, sharkScale: 0.85 },
	full: { sharkCount: 4, koiCount: 14, schoolCount: 4, schoolSize: 6, ghostCount: 3, sharkScale: 0.7 },
	// the two circling koi are added separately
	enten: { sharkCount: 0, koiCount: 0, schoolCount: 0, schoolSize: 0, ghostCount: 0, sharkScale: 1 },
};

/** extra species per preset (small stays as it was) */
export const SPECIES_PRESETS: Record<AsciiSharksVariant, Partial<Record<NewFishSpecies, number>>> = {
	small: {},
	medium: { kodama: 2, tuna: 1, mackerel: 4 },
	full: { kodama: 3, saury: 6, tuna: 1, mackerel: 5, cod: 2 },
	enten: {},
};

export const DEFAULT_ENTEN_KOI: ReadonlyArray<KoiVariety> = ["aka", "kohaku", "karasu"];

export const DEFAULT_GLYPHS = {
	dense: "@8#%X8",
	medium: "%SXtS%",
	light: "t%S;:",
	edge: ".,':;`",
};

export const DEFAULT_ACCENTS = ["#8b6cff", "#5b5bf0", "#3fd68f", "#2fc9b8", "#f0506e", "#e8c547", "#e0884a"];
export const DEFAULT_SAFE: SafeArea = { x: 0.2, y: 0.27, w: 0.6, h: 0.4 };
