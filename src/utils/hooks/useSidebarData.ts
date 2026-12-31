import { directTransfers, startTransfersSync, toTransfers, useTransfersStore } from "@/stores/transfersStore.ts";
import { SOURCES_KEYS, sourcesHealthOptions, sourcesListOptions } from "@/api/Sources/index.ts";
import { LIBRARY_KEY, libraryListOptions, libraryUnsortedOptions } from "@/api/Library/index.ts";
import { homeBlocksDataKey, homeBuilderOptions, homeTonightOptions } from "@/api/Home/index.ts";
import { countText, nextText } from "@/components/pages/Library/utils/words.ts";
import { onTab, shelfProgress, sortShelf } from "@/components/pages/Library/utils/shelf.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { EMPTY_SIDEBAR_DATA } from "@/components/ui/sidebar/utils/utils.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useEffect, useMemo, useRef } from "react";

import type { Mode, SourceHealth } from "@/types/common.ts";
import type { SidebarData } from "@/types/nav.ts";

/** Checks answer one by one; the list is read again once they go quiet. */
const CHECKS_SETTLE_MS = 800;

/**
 * What the sidebar's badges and hover cards show: the queue from the engine, the series being watched or read, the files that need a series, and the mode's installed
 * sources with their health. Following and Sync stay empty until their milestones fill them (M09, M11).
 *
 * It is also what keeps the library fresh: it is always mounted, so `enten:library-changed` reaches the page's list from here.
 *
 * Trap: nothing answers while the app is locked, so the sources are read again on unlock.
 *
 * @example
 * ```ts
 * const data = useSidebarData(mode);
 * ```
 */
export default function useSidebarData(mode: Mode): SidebarData {
	// Refs
	const settleRef = useRef<number | undefined>(undefined);

	// Hooks
	const queryClient = useQueryClient();
	const words = useIntl();
	const torrents = useTransfersStore((state) => state.torrents);
	const stats = useTransfersStore((state) => state.stats);
	const direct = useTransfersStore((state) => state.direct);
	const directStats = useTransfersStore((state) => state.directStats);
	const { data: installed } = useQuery({ ...sourcesListOptions(mode), enabled: isTauriRuntime() });
	const { data: series } = useQuery({ ...libraryListOptions(mode), enabled: isTauriRuntime() });
	const { data: loose } = useQuery({ ...libraryUnsortedOptions(mode), enabled: isTauriRuntime() });
	const { data: health } = useQuery({ ...sourcesHealthOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const unsorted = loose?.length ?? 0;

	// Memoized Constants
	const transfers = useMemo(() => [...toTransfers(torrents, stats), ...directTransfers(direct, directStats)], [torrents, stats, direct, directStats]);
	const sources = useMemo((): Array<SourceHealth> => {
		const typical = new Map((health ?? []).map((row) => [row.id, row.medianMs ?? null]));
		return (installed ?? []).map((source) => ({
			id: source.id,
			name: source.name,
			health: source.health,
			resting: !source.enabled,
			latency: typical.get(source.id) ?? null,
		}));
	}, [installed, health]);

	const library = useMemo(
		() =>
			sortShelf(
				(series ?? []).filter((item) => onTab(item, "current")),
				"recent",
				"current",
			).map((item) => ({
				id: String(item.seriesId),
				title: item.title,
				progress: item.totalUnits === null ? nextText(item, words) : countText(item, words.t),
				pct: Math.round((shelfProgress(item) ?? 0) * 100),
			})),
		[series, words],
	);

	// Functions
	function refreshSources(): void {
		for (const queryKey of [SOURCES_KEYS.list, SOURCES_KEYS.health]) void queryClient.invalidateQueries({ queryKey });
	}

	function refreshLibrary(changed: Mode): void {
		void queryClient.invalidateQueries({ queryKey: [LIBRARY_KEY, changed] });
		void queryClient.invalidateQueries({ queryKey: homeTonightOptions(changed).queryKey });
		// Home asks again for what it shows. Closed, its sections are only marked, and ask when it opens.
		for (const queryKey of [homeBlocksDataKey(changed), homeBuilderOptions(changed).queryKey])
			void queryClient.invalidateQueries({ queryKey, refetchType: "none" });
	}

	// Memoized Functions
	useTauriEvent("enten:source-health", () => {
		window.clearTimeout(settleRef.current);
		settleRef.current = window.setTimeout(refreshSources, CHECKS_SETTLE_MS);
	});
	useTauriEvent<{ mode: Mode }>("enten:library-changed", ({ mode: changed }) => refreshLibrary(changed));
	useTauriEvent<{ locked: boolean }>("enten:lock-changed", ({ locked }) => {
		if (locked) return;
		refreshSources();
		refreshLibrary(mode);
	});

	// Effects
	useEffect(startTransfersSync, []);
	useEffect(() => (): void => window.clearTimeout(settleRef.current), []);

	return useMemo(() => ({ ...EMPTY_SIDEBAR_DATA, transfers, sources, library, unsorted }), [transfers, sources, library, unsorted]);
}
