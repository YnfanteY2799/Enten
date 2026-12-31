import { onRead, useReaderStore } from "@/stores/readerStore.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useIsPresent } from "motion/react";
import { useEffect } from "react";

async function setFull(on: boolean): Promise<void> {
	try {
		if (isTauriRuntime()) await getCurrentWindow().setFullscreen(on);
		useReaderStore.setState({ fullscreen: on });
	} catch {
		// The window stays as it is.
	}
}

/** Everything as it was before reading. */
function putBack(): void {
	if (useReaderStore.getState().fullscreen) void setFull(false);
	useReaderStore.setState({ sidebar: false });
}

/**
 * The window while one reads: full screen, which lasts over the next chapter, and as it was when the reader is left.
 *
 * @example
 * ```ts
 * const { fullscreen, setFull } = useReadWindow();
 * ```
 */
export default function useReadWindow(): { fullscreen: boolean; setFull: (on: boolean) => void } {
	// Hooks
	const fullscreen = useReaderStore((state) => state.fullscreen);
	const present = useIsPresent();

	// Effects
	useEffect(() => {
		if (!present) putBack();
	}, [present]);

	useEffect(() => {
		return (): void => {
			if (!onRead()) putBack();
		};
	}, []);

	return { fullscreen, setFull: (on) => void setFull(on) };
}
