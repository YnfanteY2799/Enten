import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { playerPip } from "@/api/Player/index.ts";
import { showToast } from "@/stores/undoStore.ts";
import { useEffect, useState } from "react";

type WindowSize = {
	fullscreen: boolean;
	setFull: (on: boolean) => Promise<void>;
	/** The small window that stays on top. */
	pip: boolean;
	setSmall: (on: boolean) => Promise<void>;
};

/**
 * The window of the player: the full screen, and the small one that stays on top. Only a video that is there can go into the small one.
 *
 * @param onSmall - It went into the small window, or out of it.
 *
 * @example
 * ```ts
 * const { fullscreen, setFull, pip, setSmall } = useWindowSize(state !== null, closePanel);
 * ```
 */
export default function useWindowSize(plays: boolean, onSmall: () => void): WindowSize {
	// State
	const [fullscreen, setFullscreen] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const pip = usePlayerStore((store) => store.pip);

	// Functions
	async function setFull(on: boolean): Promise<void> {
		if (!isTauriRuntime()) return;
		try {
			await getCurrentWindow().setFullscreen(on);
			setFullscreen(on);
		} catch (cause) {
			showToast({ key: "watch", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	async function setSmall(on: boolean): Promise<void> {
		if (!plays && on) return;
		try {
			await playerPip(on);
			usePlayerStore.setState({ pip: on });
			onSmall();
			if (on) setFullscreen(false);
		} catch (cause) {
			showToast({ key: "watch", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	// Effects
	useEffect(() => {
		if (isTauriRuntime())
			void getCurrentWindow()
				.isFullscreen()
				.then(setFullscreen)
				.catch(() => undefined);
	}, []);

	return { fullscreen, setFull, pip, setSmall };
}
