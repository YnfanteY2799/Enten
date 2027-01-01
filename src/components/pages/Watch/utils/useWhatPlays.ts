import { around, playable, type NextUp, type Playable } from "./episodes.ts";
import { seriesDetailOptions, type SeriesDetail } from "@/api/Library/index.ts";
import { unitLabel } from "@/components/pages/Series/utils/words.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useShield from "@/utils/hooks/useShield.ts";
import { useQuery } from "@tanstack/react-query";
import useNext from "./useNext.ts";

import type { PlayTarget, usePlayerStore } from "@/stores/playerStore.ts";
import type { WatchState } from "@/api/Player/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

export type WhatPlays = {
	detail: SeriesDetail | undefined;
	/** The episodes that are on this computer, in order. */
	units: Array<Playable>;
	/** The one that plays. */
	unit: Playable | null;
	previous: Playable | null;
	next: NextUp | null;
	/** Of the series, or the name of the file. */
	title: string;
	subtitle: string | null;
	cover: string | null;
	/** The spoiler shield counts for what plays (F46). */
	shielded: boolean;
};

type Coming = ReturnType<typeof usePlayerStore.getState>["arriving"];

/** The episode, in words. Until the series is here, as it was asked for. */
function subtitleOf(unit: Playable | null, asked: PlayTarget | null, coming: Coming, t: IntlState["t"]): string | null {
	if (unit) return [unitLabel(unit, t), unit.title].filter(Boolean).join(" · ");
	return asked?.unit ? unitLabel(asked.unit, t) : (coming?.unit ?? null);
}

/** The video without the spoiler shield, for who shows nothing that it hides: the mini-player. */
export function useNowPlaying(state: WatchState | null, asked: PlayTarget | null = null, coming: Coming = null): Omit<WhatPlays, "shielded"> {
	// Hooks
	const t = useT();
	const { data: detail } = useQuery({ ...seriesDetailOptions("anime", state?.seriesId ?? 0), enabled: typeof state?.seriesId === "number" });

	// Constants
	const units = playable(detail);
	const unit = units.find(({ id }) => id === state?.unitId) ?? null;
	const { previous } = around(units, state?.fileId ?? null);

	// Dependant Hooks
	const next = useNext(units, state?.fileId ?? null, detail);

	return {
		detail,
		units,
		unit,
		previous,
		next,
		title: detail?.series.title ?? asked?.series ?? coming?.title ?? state?.name ?? "",
		subtitle: subtitleOf(unit, asked, coming, t),
		cover: detail?.series.cover ?? asked?.cover ?? null,
	};
}

/**
 * What the video is: its series, its episode, and the ones around it.
 *
 * @param asked - What was asked for, until the series is here.
 * @param coming - The same for a download that still arrives.
 *
 * @example
 * ```ts
 * const { title, subtitle, next } = useWhatPlays(state, asked, coming);
 * ```
 */
export default function useWhatPlays(state: WatchState | null, asked: PlayTarget | null, coming: Coming): WhatPlays {
	// Hooks
	const shield = useShield("anime");
	const plays = useNowPlaying(state, asked, coming);

	// Constants
	const { unit } = plays;
	const shielded =
		state !== null && unit !== null && !unit.progress?.completed && shield.hides("picture", { ...unit, seriesId: state.seriesId ?? 0, seen: false });

	return { ...plays, shielded };
}
