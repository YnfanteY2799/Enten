import { refOf, seriesKey } from "@/utils/functions/seriesRef.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { seriesOpen } from "@/api/Library/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useState } from "react";

import type { Edited } from "@/components/pages/Following/parts/rule/RuleEditor.tsx";
import type { NextOut } from "@/api/Rules/index.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

export type FollowFrom = {
	/** The series whose rule is open. Kept while the dialog closes, so it does not go empty on its way out. */
	edited: Edited | null;
	isOpen: boolean;
	/** The `seriesKey` of the one that is being fetched from its tracker. */
	opening: string | null;
	edit: (series: SeriesCard, next: NextOut | null) => void;
	close: () => void;
};

/**
 * Opens the rule of a series from a card. One that has no row yet gets it from its tracker first, and joins the library only when the rule is
 * saved.
 *
 * @example
 * ```tsx
 * const follow = useFollowFrom("anime");
 * <button type="button" onClick={(): void => follow.edit(series, next)} />
 * ```
 */
export default function useFollowFrom(mode: Mode): FollowFrom {
	// State
	const [edited, setEdited] = useState<Edited | null>(null);
	const [isOpen, setIsOpen] = useState<boolean>(false);
	const [opening, setOpening] = useState<string | null>(null);

	// Hooks
	const t = useT();

	// Functions
	async function edit(series: SeriesCard, next: NextOut | null): Promise<void> {
		if (opening !== null) return;
		const { title } = series;
		let { seriesId } = series;
		if (seriesId === null) {
			setOpening(seriesKey(series));
			try {
				({ id: seriesId } = await seriesOpen(mode, refOf(series)));
			} catch (cause) {
				showToast({ key: "series-open", tone: "error", text: t("series.open.failed", { error: ipcMessage(cause, t("series.error.anilist")) }) });
				return;
			} finally {
				setOpening(null);
			}
		}
		setEdited({ seriesId, name: title, next });
		setIsOpen(true);
	}

	return { edited, isOpen, opening, edit: (series, next) => void edit(series, next), close: () => setIsOpen(false) };
}
