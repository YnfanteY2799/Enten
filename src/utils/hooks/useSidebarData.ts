import { directTransfers, startTransfersSync, toTransfers, useTransfersStore } from "@/stores/transfersStore.ts";
import { SOURCES_KEYS, sourcesHealthOptions, sourcesListOptions } from "@/api/Sources/index.ts";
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
 * What the sidebar's badges and hover cards show: the queue from the engine, and the mode's installed sources with their health.
 * Library, Following and Sync stay empty until their milestones fill them (M08, M09, M11).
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
	const torrents = useTransfersStore((state) => state.torrents);
	const stats = useTransfersStore((state) => state.stats);
	const direct = useTransfersStore((state) => state.direct);
	const directStats = useTransfersStore((state) => state.directStats);
	const { data: installed } = useQuery({ ...sourcesListOptions(mode), enabled: isTauriRuntime() });
	const { data: health } = useQuery({ ...sourcesHealthOptions(mode), enabled: isTauriRuntime() });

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

	// Functions
	function refreshSources(): void {
		for (const queryKey of [SOURCES_KEYS.list, SOURCES_KEYS.health]) void queryClient.invalidateQueries({ queryKey });
	}

	// Memoized Functions
	useTauriEvent("enten:source-health", () => {
		window.clearTimeout(settleRef.current);
		settleRef.current = window.setTimeout(refreshSources, CHECKS_SETTLE_MS);
	});
	useTauriEvent<{ locked: boolean }>("enten:lock-changed", ({ locked }) => {
		if (!locked) refreshSources();
	});

	// Effects
	useEffect(startTransfersSync, []);
	useEffect(() => (): void => window.clearTimeout(settleRef.current), []);

	return useMemo(() => ({ ...EMPTY_SIDEBAR_DATA, transfers, sources }), [transfers, sources]);
}
