import { around, playable, type NextUp, type Playable } from "./episodes.ts";
import { seriesDetailOptions, type SeriesDetail } from "@/api/Library/index.ts";
import { unitLabel } from "@/components/pages/Series/utils/words.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useShield from "@/utils/hooks/useShield.ts";
import { useQuery } from "@tanstack/react-query";
import useNext from "./useNext.ts";

import type { PlayTarget, usePlayerStore } from "@/stores/playerStore.ts";
import type { WatchState } from "@/api/Player/index.ts";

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
export default function useWhatPlays(
	state: WatchState | null,
	asked: PlayTarget | null,
	coming: ReturnType<typeof usePlayerStore.getState>["arriving"],
): WhatPlays {
	// Hooks
	const t = useT();
	const shield = useShield("anime");
	const { data: detail } = useQuery({ ...seriesDetailOptions("anime", state?.seriesId ?? 0), enabled: typeof state?.seriesId === "number" });

	// Constants
	const units = playable(detail);
	const unit = units.find(({ id }) => id === state?.unitId) ?? null;
	const { previous } = around(units, state?.fileId ?? null);
	const next = useNext(units, state?.fileId ?? null, detail);
	const title = detail?.series.title ?? asked?.series ?? coming?.title ?? state?.name ?? "";
	const subtitle = unit ? [unitLabel(unit, t), unit.title].filter(Boolean).join(" · ") : asked?.unit ? unitLabel(asked.unit, t) : (coming?.unit ?? null);
	const cover = detail?.series.cover ?? asked?.cover ?? null;
	const shielded =
		state !== null && unit !== null && !unit.progress?.completed && shield.hides("picture", { ...unit, seriesId: state.seriesId ?? 0, seen: false });

	return { detail, units, unit, previous, next, title, subtitle, cover, shielded };
}
