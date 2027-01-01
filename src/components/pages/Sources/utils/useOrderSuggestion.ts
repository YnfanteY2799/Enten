import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { suggestOrder } from "./suggestOrder.ts";
import { useState } from "react";

import type { Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";

type OrderSuggestionOptions = {
	/** The order decides what Search finds, and the list shows that order. */
	enabled: boolean;
	sources: ReadonlyArray<Source>;
	healthById: Readonly<Record<string, SourceHealthSnapshot>>;
	orderIds: ReadonlyArray<string>;
	onReorder: (ids: ReadonlyArray<string>) => void;
};

/** A better order for the sources (F84), to use or to leave for now. */
export default function useOrderSuggestion({ enabled, sources, healthById, orderIds, onReorder }: OrderSuggestionOptions): {
	suggestion: ReturnType<typeof suggestOrder>;
	use: () => void;
	later: () => void;
} {
	// State
	/** *Not now* on a suggestion: the order it proposed. Another suggestion shows again.
	 * ponytail: it lasts until the page unmounts, like *Start here*'s Hide this. */
	const [laterIds, setLaterIds] = useState<string | null>(null);

	// Hooks
	const t = useT();

	// Constants
	const found = enabled ? suggestOrder(sources, healthById) : null;
	const suggestion = found && found.ids.join(" ") !== laterIds ? found : null;

	// Functions
	/** *Use this order*: applied at once, with Undo putting the old order back. */
	function use(): void {
		if (!suggestion) return;
		const before = orderIds;
		onReorder(suggestion.ids);
		showToast({
			key: "sources-order-suggested",
			tone: "done",
			text: t("sources.suggest.applied", { lead: suggestion.lead.source.name, behind: suggestion.behind.source.name }),
			undo: () => onReorder(before),
		});
	}

	function later(): void {
		if (suggestion) setLaterIds(suggestion.ids.join(" "));
	}

	return { suggestion, use, later };
}
