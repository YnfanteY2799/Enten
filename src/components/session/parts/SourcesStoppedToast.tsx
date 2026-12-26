import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useQueryClient } from "@tanstack/react-query";
import { showToast } from "@/stores/undoStore.ts";
import { useNavigate } from "react-router";

import { SOURCES_KEYS, type SourcesStopped } from "@/api/Sources/index.ts";

/**
 * The toast when a scheduled check finds a source has just stopped answering (F83, `enten:sources-stopped`), wherever
 * the user is. It names one or two (a count past that: the toast is one line) and opens the source's sheet, which says
 * why in plain words, or Installed's *Needs a look* for several.
 *
 * Why: the schedule checks out of sight, and a source that stops answering only showed on the Sources page.
 * Trap: the backend sends a source once, when it tips into failing; one that stays down is not sent again.
 *
 * @example
 * ```tsx
 * <SourcesStoppedToast />
 * ```
 */
export default function SourcesStoppedToast(): null {
	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const { mode, setMode } = useLayout();
	const queryClient = useQueryClient();

	useTauriEvent<SourcesStopped>("enten:sources-stopped", ({ stopped }) => {
		if (stopped.length === 0) return;
		for (const queryKey of [SOURCES_KEYS.list, SOURCES_KEYS.health]) void queryClient.invalidateQueries({ queryKey });

		const one = stopped.length === 1 ? stopped[0] : undefined;
		const other = mode === "anime" ? "manga" : "anime";
		const elsewhere = stopped.every((source) => source.mode === other);
		showToast({
			key: "sources-stopped",
			tone: "error",
			text: t("sources.stopped.text", { count: stopped.length, first: stopped[0]?.name ?? "", second: stopped[1]?.name ?? "" }),
			action: {
				label: one ? t("sources.stopped.seeWhy") : t("sources.updates.see"),
				run: (): void => {
					if (elsewhere) setMode(other);
					void navigate(one ? `/Sources?sheet=${encodeURIComponent(one.id)}` : "/Sources?filter=look");
				},
			},
		});
	});

	return null;
}
