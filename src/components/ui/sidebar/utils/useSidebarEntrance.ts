import { getEntranceTiming, resolveEntrancePreset, type EntranceProp, type EntranceState } from "./entrance.ts";
import { useEffect, useMemo, useState } from "react";

import type { EntenPalette } from "@/utils/consts/palettes.ts";

type Options = {
	entrance: EntranceProp;
	animateOnMount: boolean;
	palette: EntenPalette;
	reduce: boolean;
	inView: boolean;
};

type SidebarEntrance = {
	entranceDone: boolean;
	entranceEnabled: boolean;
	entranceValue: EntranceState;
	resolvedEntrance: ReturnType<typeof resolveEntrancePreset>;
	entrancePhase: "none" | "done" | "playing" | "pending";
};

/** Resolves the sidebar entrance preset, its context value, and marks it done once the timeline has played. */
export default function useSidebarEntrance({ entrance, animateOnMount, palette, reduce, inView }: Options): SidebarEntrance {
	// State
	const [entranceDone, setEntranceDone] = useState<boolean>(!(animateOnMount && entrance !== "none"));

	// Constants
	const resolvedEntrance = resolveEntrancePreset(entrance, palette);
	const timing = getEntranceTiming(resolvedEntrance);
	const entranceEnabled = resolvedEntrance !== "none" && animateOnMount;
	const entrancePhase = !entranceEnabled ? "none" : entranceDone ? "done" : inView ? "playing" : "pending";

	// Memoized Constants
	const entranceValue = useMemo(
		() => ({
			enabled: entranceEnabled,
			inView,
			done: entranceDone || !entranceEnabled,
			reduce,
			preset: resolvedEntrance,
			timing,
			navDelay: (index: number): number => timing.navStart + index * timing.navStagger,
			badgeDelay: (index: number): number => timing.navStart + index * timing.navStagger + timing.badgeAfter,
		}),
		[entranceEnabled, inView, entranceDone, reduce, resolvedEntrance, timing],
	);

	// Functions
	function syncEntrance(): (() => void) | undefined {
		if (!entranceEnabled) {
			setEntranceDone(true);
			return;
		}
		if (!inView || entranceDone) return;
		const ms = (reduce ? timing.reduceDuration : timing.total) * 1000 + 40;
		const t = window.setTimeout((): void => setEntranceDone(true), ms);
		return (): void => window.clearTimeout(t);
	}

	// Effects
	useEffect(syncEntrance, [entranceEnabled, inView, entranceDone, reduce, timing.reduceDuration, timing.total]);

	return { entranceDone, entranceEnabled, entranceValue, resolvedEntrance, entrancePhase };
}
