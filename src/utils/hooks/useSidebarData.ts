import { selectQueue, startTransfersSync, useTransfersStore } from "@/stores/transfersStore.ts";
import { SOURCES_KEYS, sourcesHealthOptions, sourcesListOptions } from "@/api/Sources/index.ts";
import { LIBRARY_KEY, libraryListOptions, libraryUnsortedOptions } from "@/api/Library/index.ts";
import { followingOverviewOptions, RULES_KEY, rulesListOptions, type RulesEvent } from "@/api/Rules/index.ts";
import { homeBlocksDataKey, homeBuilderOptions, homeTonightOptions } from "@/api/Home/index.ts";
import { countText, nextText } from "@/components/pages/Library/utils/words.ts";
import { onTab, shelfProgress, sortShelf } from "@/components/pages/Library/utils/shelf.ts";
import { tagOf, whenText } from "@/components/pages/Following/utils/agenda.ts";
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
 * sources with their health, and what is followed with what is new of it. Sync stays empty until its milestone fills it (M11).
 *
 * It is also what keeps the library and the rules fresh: it is always mounted, so `enten:library-changed` and `enten:rules` reach the lists of
 * their pages from here.
 *
 * Trap: nothing answers while the app is locked, so the sources are read again on unlock.
 *
 * Trap: what it returns reaches the whole sidebar, so nothing in it may change with the engine's report of every second. The
 * transfers are here without their numbers; the readout and the flyout read those themselves (`useLiveTransfers`).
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
	const transfers = useTransfersStore(selectQueue);
	const { data: installed } = useQuery({ ...sourcesListOptions(mode), enabled: isTauriRuntime() });
	const { data: series } = useQuery({ ...libraryListOptions(mode), enabled: isTauriRuntime() });
	const { data: loose } = useQuery({ ...libraryUnsortedOptions(mode), enabled: isTauriRuntime() });
	const { data: rules } = useQuery({ ...rulesListOptions(mode), enabled: isTauriRuntime() });
	const { data: overview } = useQuery({ ...followingOverviewOptions(mode), enabled: isTauriRuntime() });
	const { data: health } = useQuery({ ...sourcesHealthOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const unsorted = loose?.length ?? 0;

	// Memoized Constants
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

	const following = useMemo((): SidebarData["following"] => {
		const now = Date.now();
		const fresh = new Set((overview?.fresh ?? []).map(({ decision }) => decision.seriesId));
		const timeOf = (at: number | undefined): number => at ?? Number.POSITIVE_INFINITY;
		return [...(rules ?? [])]
			.sort((a, b) => Number(fresh.has(b.rule.seriesId)) - Number(fresh.has(a.rule.seriesId)) || timeOf(a.next?.at) - timeOf(b.next?.at))
			.map(({ series, rule, next }) => ({
				title: series.title,
				id: String(rule.seriesId),
				isNew: fresh.has(rule.seriesId),
				meta: !rule.enabled
					? words.t("rules.resting")
					: next
						? [tagOf(next, mode), whenText(next, words, now)].filter(Boolean).join(" · ")
						: words.t("following.rules.noDate"),
			}));
	}, [rules, overview, mode, words]);

	// Functions
	function refreshRules(changed: Mode): void {
		void queryClient.invalidateQueries({ queryKey: [RULES_KEY, changed] });
	}

	function refreshSources(): void {
		for (const queryKey of [SOURCES_KEYS.list, SOURCES_KEYS.health]) void queryClient.invalidateQueries({ queryKey });
	}

	function refreshLibrary(changed: Mode): void {
		void queryClient.invalidateQueries({ queryKey: [LIBRARY_KEY, changed] });
		void queryClient.invalidateQueries({ queryKey: homeTonightOptions(changed).queryKey });
		refreshRules(changed);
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
	useTauriEvent<RulesEvent>("enten:rules", ({ mode: changed, state }) => {
		if (state === "done") refreshRules(changed);
	});
	useTauriEvent<{ locked: boolean }>("enten:lock-changed", ({ locked }) => {
		if (locked) return;
		refreshSources();
		refreshLibrary(mode);
	});

	// Effects
	useEffect(startTransfersSync, []);
	useEffect(() => (): void => window.clearTimeout(settleRef.current), []);

	return useMemo(() => ({ ...EMPTY_SIDEBAR_DATA, transfers, following, sources, library, unsorted }), [transfers, following, sources, library, unsorted]);
}
