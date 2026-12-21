import { downloadsPauseAll, downloadsPauseAllStatus, downloadsResumeAll, type PauseAllStatus } from "@/api/Torrents/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useEffect, useState } from "react";

/**
 * Whether everything is on hold, and the button that flips it.
 *
 * @example
 * ```ts
 * const { paused, busy, toggle } = usePauseAll();
 * ```
 */
export default function usePauseAll(): { paused: boolean; busy: boolean; toggle: () => Promise<void> } {
	// State
	const [paused, setPaused] = useState<boolean>(false);
	const [busy, setBusy] = useState<boolean>(false);

	// Functions
	async function toggle(): Promise<void> {
		if (busy) return;
		if (!isTauriRuntime()) {
			setPaused((prev) => !prev);
			return;
		}
		setBusy(true);
		try {
			const status = paused ? await downloadsResumeAll() : await downloadsPauseAll();
			setPaused(status.paused);
		} catch {
			// Keep the last known hold; rows still refresh from torrent events.
		} finally {
			setBusy(false);
		}
	}

	useTauriEvent<PauseAllStatus>("enten:pause-all", (status) => setPaused(status.paused));

	// Effects
	useEffect(() => {
		if (!isTauriRuntime()) return;
		let cancelled = false;
		void downloadsPauseAllStatus()
			.then((status) => {
				if (!cancelled) setPaused(status.paused);
			})
			.catch(() => undefined);
		return (): void => {
			cancelled = true;
		};
	}, []);

	return { paused, busy, toggle };
}
