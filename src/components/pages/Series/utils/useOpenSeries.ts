import { refOf, seriesKey } from "@/utils/functions/seriesRef.ts";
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
 * Opens the page of a series that may not have a local row yet: `series_open` makes one from the tracker first. It does not join the library.
 *
 * @example
 * ```tsx
 * const { open, opening } = useOpenSeries();
 * <button type="button" onClick={(): void => void open(card, "anime")} aria-busy={opening === seriesKey(card)} />
 * ```
 */
export default function useOpenSeries(): { open: (series: Pick<SeriesCard, "seriesRef" | "seriesId">, mode: Mode) => Promise<void>; opening: string | null } {
	// State
	const [opening, setOpening] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const navigate = useNavigate();

	// Functions
	async function open(series: Pick<SeriesCard, "seriesRef" | "seriesId">, mode: Mode): Promise<void> {
		if (opening !== null) return;
		if (series.seriesId !== null) {
			void navigate(seriesPath(series.seriesId));
			return;
		}
		setOpening(seriesKey(series));
		try {
			const { id } = await seriesOpen(mode, refOf(series));
			void navigate(seriesPath(id));
		} catch (cause) {
			showToast({ key: "series-open", tone: "error", text: t("series.open.failed", { error: ipcMessage(cause, t("series.error.anilist")) }) });
		} finally {
			setOpening(null);
		}
	}

	return { open, opening };
}
