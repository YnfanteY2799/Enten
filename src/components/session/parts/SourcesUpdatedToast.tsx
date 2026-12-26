import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useQueryClient } from "@tanstack/react-query";
import { showToast } from "@/stores/undoStore.ts";
import { useNavigate } from "react-router";

import { SOURCES_KEYS, type SourcesUpdated } from "@/api/Sources/index.ts";

/**
 * The toast after the daily schedule updated sources by itself (F85, `enten:sources-updated`), wherever the user is.
 * It names one or two (a count past that: the toast is one line), says how many wait for an OK in Available, and refreshes
 * what the Sources page shows.
 *
 * Why: *Check for updates* reports what it did; the schedule did the same work out of sight.
 * Trap: when every updated source is of the other mode, *See them* switches the mode first, or the list would not show them.
 *
 * @example
 * ```tsx
 * <SourcesUpdatedToast />
 * ```
 */
export default function SourcesUpdatedToast(): null {
	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const { mode, setMode } = useLayout();
	const queryClient = useQueryClient();

	useTauriEvent<SourcesUpdated>("enten:sources-updated", ({ updated, waiting }) => {
		if (updated.length === 0) return;
		for (const queryKey of [SOURCES_KEYS.list, SOURCES_KEYS.available, SOURCES_KEYS.repos]) void queryClient.invalidateQueries({ queryKey });

		// One line: name one or two, else count; with something waiting, count from two and say less, so both parts fit.
		const named = updated.length === 1 || (updated.length === 2 && waiting === 0);
		const done = named
			? t("sources.auto.updated", { count: updated.length, first: updated[0]?.name ?? "", second: updated[1]?.name ?? "" })
			: t(waiting > 0 ? "sources.auto.countShort" : "sources.auto.count", { count: updated.length });
		const text = waiting > 0 ? `${done} · ${t("sources.auto.waiting", { count: waiting })}` : done;

		const other = mode === "anime" ? "manga" : "anime";
		const elsewhere = updated.every((source) => source.mode === other);
		showToast({
			key: "sources-auto-updated",
			tone: "done",
			text,
			action:
				waiting > 0
					? { label: t("sources.updates.openAvailable"), run: () => void navigate("/Sources?tab=available") }
					: {
							label: t("sources.updates.see"),
							run: (): void => {
								if (elsewhere) setMode(other);
								void navigate("/Sources");
							},
						},
		});
	});

	return null;
}
