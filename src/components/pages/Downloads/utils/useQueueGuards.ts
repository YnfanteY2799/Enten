import { diskStatus, type DiskStatus } from "@/api/Torrents/index.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useState } from "react";

type VpnGuardEvent = { up: boolean; iface: string; holding: boolean };

export type QueueGuards = { vpn: VpnGuardEvent | null; disk: DiskStatus | null };

const DISK_KEY = ["disk-status"];
const DISK_REFRESH_MS = 30_000;

/**
 * Last word from the VPN and disk guards; `null` until each one speaks.
 *
 * Trap: `enten:disk-guard` only fires while the disk is low or something waits for room, so free space is also asked for.
 *
 * @example
 * ```ts
 * const { vpn, disk } = useQueueGuards();
 * ```
 */
export default function useQueueGuards(): QueueGuards {
	// State
	const [vpn, setVpn] = useState<VpnGuardEvent | null>(null);

	// Hooks
	const queryClient = useQueryClient();
	const { data: disk } = useQuery({ queryKey: DISK_KEY, queryFn: diskStatus, enabled: isTauriRuntime(), refetchInterval: DISK_REFRESH_MS });

	// Memoized Functions
	useTauriEvent<VpnGuardEvent>("enten:vpn-guard", setVpn);
	useTauriEvent<DiskStatus>("enten:disk-guard", (next) => queryClient.setQueryData(DISK_KEY, next));

	return { vpn, disk: disk ?? null };
}
