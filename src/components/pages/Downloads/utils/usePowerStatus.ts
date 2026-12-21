import { powerStatus, type PowerStatus } from "@/api/Network/index.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";

const POWER_KEY = ["power-status"];

/**
 * What the engine's power loop does now: Gaming mode, *Only download while idle*, battery and metered rules. `null` until it answers.
 *
 * Trap: the loop polls every 2 s and only sends `enten:power` when something changes, so the first value comes from `power_status`.
 *
 * @example
 * ```ts
 * const power = usePowerStatus();
 * if (power?.reason === "away") showWaitingForIdle();
 * ```
 */
export default function usePowerStatus(): PowerStatus | null {
	// Hooks
	const queryClient = useQueryClient();
	const { data } = useQuery({ queryKey: POWER_KEY, queryFn: powerStatus, enabled: isTauriRuntime() });

	// Memoized Functions
	useTauriEvent<PowerStatus>("enten:power", (next) => queryClient.setQueryData(POWER_KEY, next));

	return data ?? null;
}
