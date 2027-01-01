import { playerAnime4k, type Anime4kPreset, type WatchState } from "@/api/Player/index.ts";
import { saveSlice, useSettingsSlice } from "@/stores/settingsStore.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";

type Anime4k = {
	/** `keep`: also for the next video. */
	setAnime4k: (preset: Anime4kPreset, keep?: boolean) => void;
	/** Only for this video, and only when its key is on in the settings. */
	toggleAnime4k: () => void;
};

/**
 * Anime4K for the video that plays.
 *
 * @example
 * ```ts
 * const { setAnime4k, toggleAnime4k } = useAnime4k(state);
 * ```
 */
export default function useAnime4k(state: WatchState | null): Anime4k {
	// Hooks
	const t = useT();
	const { value: upscale } = useSettingsSlice("player.anime4k");

	// Functions
	function setAnime4k(preset: Anime4kPreset, keep = true): void {
		playerAnime4k(preset).then(
			({ applied, reason }) => {
				if (keep) saveSlice("player.anime4k", { preset });
				if (reason) showToast({ key: "watch", seconds: 7, text: t(`watch.told.${reason}`, { preset: applied }) });
			},
			(cause: unknown) => showToast({ key: "watch", tone: "error", text: ipcMessage(cause, t("undo.failed")) }),
		);
	}

	function toggleAnime4k(): void {
		if (!state || !upscale.toggleKey) return;
		// On with the key: the one picked before, or the lightest.
		setAnime4k(state.anime4k === "off" ? (upscale.preset === "off" ? "fast" : upscale.preset) : "off", false);
	}

	return { setAnime4k, toggleAnime4k };
}
