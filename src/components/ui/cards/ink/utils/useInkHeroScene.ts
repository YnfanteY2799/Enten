import { MEDIA_QUERIES } from "@/components/ui/animated/overlay/shared/media-queries.ts";
import { useOptionalLayout } from "@/utils/hooks/useLayout.ts";
import { useTheme } from "@/components/providers/ThemeProvider.tsx";
import useMeasure from "@/utils/hooks/useMeasure.ts";
import useMediaQuery from "@/utils/hooks/useMediaQuery.ts";
import useMergedRefs from "@/utils/hooks/useMergedRefs.ts";
import { useInView, useMotionValue, usePageInView, useReducedMotion } from "motion/react";
import { useMemo, useRef, useState } from "react";
import { STILL_T } from "../parts/InkScene.tsx";
import { makeKoiSchool } from "./koi.ts";
import useInkLure from "./useInkLure.ts";
import { useInkSky } from "./sky.ts";

import type { Hemisphere } from "@/types/common.ts";
import type { RefCallback, RefObject } from "react";
import type { MotionValue } from "motion/react";
import type { KoiPaletteId } from "./koiPalettes.ts";
import type { KoiSpec } from "./koi.ts";
import type { Lure } from "./koiSim.ts";
import type { InkPhase, InkSceneLevel, InkSeason, InkSky, KoiVarietyId } from "./types.ts";

type UseInkHeroSceneArgs = {
	time?: InkPhase | "auto";
	season?: InkSeason | "auto";
	hour?: number;
	date?: Date;
	hemisphere?: Hemisphere;
	koi: boolean | KoiVarietyId;
	koiCount: 1 | 2;
	koiPalette?: KoiPaletteId | "auto";
	seedProp?: number;
	scene: InkSceneLevel;
};

type InkHeroScene = {
	hostRefs: RefCallback<HTMLElement>;
	overlayRef: RefObject<HTMLDivElement | null>;
	sky: InkSky;
	dark: boolean;
	school: ReadonlyArray<KoiSpec>;
	seed: number;
	width: number;
	height: number;
	active: boolean;
	reduced: boolean;
	clock: MotionValue<number>;
	/** The cursor over the card, in card pixels. */
	lure: RefObject<Lure | null>;
};

/**
 * Wires theme, layout, measure and sky into the props `InkScene` needs.
 * Trap: `mountSeed` is intentionally random each mount when `seedProp` is omitted.
 */
export function useInkHeroScene({ time, season, hour, date, hemisphere, koi, koiCount, koiPalette, seedProp, scene }: UseInkHeroSceneArgs): InkHeroScene {
	// Refs
	const hostRef = useRef<HTMLElement>(null);
	const overlayRef = useRef<HTMLDivElement>(null);

	// State
	const [mountSeed] = useState<number>(() => Math.floor(Math.random() * 2 ** 31));

	// Hooks
	const layout = useOptionalLayout();
	const { theme, palette } = useTheme();
	const prefersDark = useMediaQuery(MEDIA_QUERIES.PREFERS_DARK);
	const [measureRef, rect] = useMeasure<HTMLElement>();
	const inView = useInView(hostRef, { margin: "120px" });
	const lure = useInkLure(hostRef);
	const pageVisible = usePageInView();
	const reduced = Boolean(useReducedMotion());

	// Constants
	const seed = seedProp ?? mountSeed;
	const favour = koiPalette === "auto" ? palette : koiPalette;
	const dark = theme === "dark" || (theme === "system" && prefersDark);
	const held = reduced || scene === "still";
	const active = inView && pageVisible !== false;

	// Dependant Hooks
	const sky = useInkSky({ date, hour: hour ?? layout?.hour ?? undefined, time, season, hemisphere: hemisphere ?? layout?.hemisphere ?? "north" });
	const hostRefs = useMergedRefs(hostRef, measureRef);
	const clock = useMotionValue<number>(held ? STILL_T : 4 + (seed % 1000) / 25);

	// Memoized Constants
	const school = useMemo(() => makeKoiSchool(seed, koi, koiCount, favour), [seed, koi, koiCount, favour]);

	return {
		hostRefs,
		overlayRef,
		sky,
		dark,
		school,
		seed,
		width: Math.round(rect.width),
		height: Math.round(rect.height),
		active,
		reduced,
		clock,
		lure,
	};
}
