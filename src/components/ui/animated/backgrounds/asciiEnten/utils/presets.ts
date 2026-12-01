import { NEW_SPECIES } from "./fish/species.ts";
import type {
	AsciiSharksProps,
	AsciiSharksVariant,
	Counts,
	FishSpecies,
	KoiVariety,
	NewFishSpecies,
	SafeArea,
	DecorationVariant,
	ProgressiveOptions,
	ProgressiveStage,
} from "./types.ts";

type TVariantPresets = Record<
	AsciiSharksVariant,
	{ sharkCount: number; koiCount: number; schoolCount: number; schoolSize: number; ghostCount: number; sharkScale: number }
>;

export const VARIANT_PRESETS: TVariantPresets = {
	small: { sharkCount: 5, koiCount: 3, schoolCount: 0, schoolSize: 0, ghostCount: 3, sharkScale: 1 },
	medium: { sharkCount: 4, koiCount: 8, schoolCount: 1, schoolSize: 5, ghostCount: 3, sharkScale: 0.85 },
	full: { sharkCount: 4, koiCount: 14, schoolCount: 4, schoolSize: 6, ghostCount: 3, sharkScale: 0.7 },
	// the two circling koi are added separately
	enten: { sharkCount: 0, koiCount: 0, schoolCount: 0, schoolSize: 0, ghostCount: 0, sharkScale: 1 },
};

/** extra species per preset (small stays as it was) */
export const SPECIES_PRESETS: Record<AsciiSharksVariant, Partial<Record<NewFishSpecies, number>>> = {
	full: { kodama: 3, saury: 6, tuna: 1, mackerel: 5, cod: 2 },
	medium: { kodama: 2, tuna: 1, mackerel: 4 },
	small: {},
	enten: {},
};

export const DEFAULT_SPECIES: Array<FishSpecies> = ["hammerhead", "hammerhead", "reef", "leopard", "reef"];
export const DEFAULT_ACCENTS = ["#8b6cff", "#5b5bf0", "#3fd68f", "#2fc9b8", "#f0506e", "#e8c547", "#e0884a"];
export const DEFAULT_GLYPHS = { dense: "@8#%X8", medium: "%SXtS%", light: "t%S;:", edge: ".,':;`" };
export const DEFAULT_ENTEN_KOI: ReadonlyArray<KoiVariety> = ["aka", "kohaku", "karasu"];
export const DEFAULT_SAFE: SafeArea = { x: 0.2, y: 0.27, w: 0.6, h: 0.4 };

/**
 * variant="progressive": the pond grows small → medium → full → enten, each step taken by that stage's easter egg.
 * The stage lives in React state (index.tsx), so a step is an ordinary variant change: the counts and decorations
 * change, the engine is rebuilt, and the fish swim in and out through the usual transitions. The engine only asks for
 * the step (`advance`) at an egg's climax; this file holds what both sides share.
 */

export const STAGES: ReadonlyArray<ProgressiveStage> = ["small", "medium", "full", "enten"];

/** decorations per stage (grow with the pond) unless the `decorations` prop is set */
export const STAGE_DECOR: Record<ProgressiveStage, DecorationVariant> = { small: "small", medium: "medium", full: "full", enten: "full" };

export interface ResolvedProgressive {
	stageIdleMs: number;
	startAt: ProgressiveStage;
	loop: boolean;
	resetOnActivity: boolean;
}

export const resolveProgressive = (o: ProgressiveOptions | undefined): ResolvedProgressive => ({
	stageIdleMs: Math.max(0, o?.stageIdleMs ?? 8000),
	startAt: o?.startAt && STAGES.includes(o.startAt) ? o.startAt : "small",
	loop: o?.loop === true,
	resetOnActivity: o?.resetOnActivity === true,
});

/** the stage after this one (null: it stays at the last one unless it loops) */
export const nextStage = (s: ProgressiveStage, loop: boolean): ProgressiveStage | null => {
	const i = STAGES.indexOf(s);
	return i < STAGES.length - 1 ? STAGES[i + 1] : loop ? STAGES[0] : null;
};

/** what the engine sees of a progressive pond (undefined for every other variant) */
export interface ProgressLive {
	stage: ProgressiveStage;
	/** idle before each stage's egg starts */
	idleMs: number;
	loop: boolean;
	resetOnActivity: boolean;
	/** move on to the next stage (or to `to`); a no-op once there */
	advance: (to?: ProgressiveStage) => void;
}

/** Fish counts for the shown variant: an explicit prop wins over the preset. */
export function buildCounts(
	shown: AsciiSharksVariant,
	props: Pick<AsciiSharksProps, "speciesCounts" | "schoolSize" | "schoolCount" | "ghostCount" | "sharkCount" | "koiCount">,
	entenKoi: ReadonlyArray<KoiVariety>,
): Counts {
	const { speciesCounts, schoolSize, schoolCount, ghostCount, sharkCount, koiCount } = props;
	const preset = VARIANT_PRESETS[shown] ?? VARIANT_PRESETS.small;
	const enten = shown === "enten";
	return {
		extra: NEW_SPECIES.map((sp) => Math.max(0, Math.round(speciesCounts?.[sp] ?? SPECIES_PRESETS[shown]?.[sp] ?? 0))),
		schoolSize: schoolSize ?? preset.schoolSize,
		schools: schoolCount ?? preset.schoolCount,
		ghosts: ghostCount ?? preset.ghostCount,
		sharks: sharkCount ?? preset.sharkCount,
		entenKoi: enten ? entenKoi : null,
		koi: koiCount ?? preset.koiCount,
		sharkScale: preset.sharkScale,
		enten,
	};
}
