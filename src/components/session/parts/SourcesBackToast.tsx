import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useQueryClient } from "@tanstack/react-query";
import { showToast } from "@/stores/undoStore.ts";
import { useNavigate } from "react-router";

import { SOURCES_KEYS, type SourcesBack } from "@/api/Sources/index.ts";

/**
 * The toast when a source that rests until it answers does, and the schedule switched it back on (`enten:sources-back`), wherever the user
 * is. It names one or two and counts past that, and opens the source's sheet, or the list for several.
 *
 * @example
 * ```tsx
 * <SourcesBackToast />
 * ```
 */
export default function SourcesBackToast(): null {
	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const { mode, setMode } = useLayout();
	const queryClient = useQueryClient();

	useTauriEvent<SourcesBack>("enten:sources-back", ({ back }) => {
		if (back.length === 0) return;
		for (const queryKey of [SOURCES_KEYS.list, SOURCES_KEYS.health]) void queryClient.invalidateQueries({ queryKey });

		const one = back.length === 1 ? back[0] : undefined;
		const other = mode === "anime" ? "manga" : "anime";
		const elsewhere = back.every((source) => source.mode === other);
		showToast({
			key: "sources-back",
			tone: "done",
			text: t("sources.back.text", { count: back.length, first: back[0]?.name ?? "", second: back[1]?.name ?? "" }),
			action: {
				label: t(one ? "sources.back.see" : "sources.updates.see"),
				run: (): void => {
					if (elsewhere) setMode(other);
					void navigate(one ? `/Sources?sheet=${encodeURIComponent(one.id)}` : "/Sources");
				},
			},
		});
	});

	return null;
}
