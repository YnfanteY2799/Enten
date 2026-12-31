import { trackersSetMain, trackersStatusOptions, type TrackersStatus } from "@/api/Trackers/index.ts";
import { adoptSlice, saveSlice, useSettingsSlice } from "@/stores/settingsStore.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";

import type { MainTracker } from "@/utils/consts/trackers.ts";

type MainTrackerState = {
	main: MainTracker;
	/** `undefined` until it is known, and in a browser. */
	status: TrackersStatus | undefined;
	/** It could be picked now. */
	can: (tracker: MainTracker) => boolean;
	pick: (tracker: MainTracker, then?: (status: TrackersStatus | null) => void) => void;
	busy: boolean;
	error: unknown;
};

/**
 * Who tells Enten about series, and changing it. Everything a page shows of series is read again after a change.
 *
 * @example
 * ```tsx
 * const { main, can, pick } = useMainTracker();
 * ```
 */
export default function useMainTracker(): MainTrackerState {
	// Hooks
	const client = useQueryClient();
	const { value } = useSettingsSlice("trackers");
	const { data: status } = useQuery({ ...trackersStatusOptions, enabled: isTauriRuntime() });
	const { mutate, isPending, error, variables } = useMutation({
		mutationFn: async (tracker: MainTracker): Promise<TrackersStatus | null> => {
			if (isTauriRuntime()) return trackersSetMain(tracker);
			saveSlice("trackers", { main: tracker });
			return null;
		},
		onSuccess: (next) => {
			if (!next) return;
			adoptSlice("trackers", { main: next.main });
			client.setQueryData(trackersStatusOptions.queryKey, next);
			void client.invalidateQueries();
		},
	});

	return {
		main: isPending ? variables : value.main,
		status,
		can: (tracker) => status?.providers.find(({ id }) => id === tracker)?.why !== "no_client_id",
		pick: (tracker, then) => mutate(tracker, { onSuccess: (next) => then?.(next) }),
		busy: isPending,
		error,
	};
}
