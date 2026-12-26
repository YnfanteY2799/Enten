import { seriesOpen } from "@/api/Library/index.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useNavigate } from "react-router";
import { useState } from "react";
import { seriesPath } from "./paths.ts";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

/**
 * Opens the page of a series that may not have a local row yet: `series_open` makes one from AniList first. It does not join the library.
 *
 * @example
 * ```tsx
 * const { open, opening } = useOpenSeries();
 * <button type="button" onClick={(): void => void open(card, "anime")} aria-busy={opening === card.anilistId} />
 * ```
 */
export default function useOpenSeries(): { open: (series: Pick<SeriesCard, "anilistId" | "seriesId">, mode: Mode) => Promise<void>; opening: number | null } {
	// State
	const [opening, setOpening] = useState<number | null>(null);

	// Hooks
	const t = useT();
	const navigate = useNavigate();

	// Functions
	async function open({ anilistId, seriesId }: Pick<SeriesCard, "anilistId" | "seriesId">, mode: Mode): Promise<void> {
		if (opening !== null) return;
		if (seriesId !== null) {
			void navigate(seriesPath(seriesId));
			return;
		}
		setOpening(anilistId);
		try {
			const { id } = await seriesOpen(mode, anilistId);
			void navigate(seriesPath(id));
		} catch (cause) {
			showToast({ key: "series-open", tone: "error", text: t("series.open.failed", { error: ipcMessage(cause, t("series.error.anilist")) }) });
		} finally {
			setOpening(null);
		}
	}

	return { open, opening };
}
