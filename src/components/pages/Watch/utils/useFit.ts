import { playerFitSubtitles, playerState, type WatchState } from "@/api/Player/index.ts";
import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { delayText } from "./words.ts";
import { useState } from "react";

import type { Live } from "./useLive.ts";

const TOAST = "watch-fit";

/** These subtitles of this video. */
function shownIn({ fileId, name, tracks }: WatchState): string {
	const subs = tracks.find(({ kind, selected }) => kind === "subs" && selected);
	return [fileId, name, subs?.id].join("|");
}

/**
 * *Fit to the sound* (F44): Enten listens to the whole video, and the subtitles that are shown go to the voices they belong to. It takes some
 * seconds, and the video goes on meanwhile.
 *
 * @example
 * ```ts
 * const { fit, unfit, busy } = useFit(watch);
 * ```
 */
export default function useFit({ state, act }: Pick<Live, "state" | "act">): { fit: () => Promise<void>; unfit: () => void; busy: boolean } {
	// State
	const [busy, setBusy] = useState<boolean>(false);

	// Hooks
	const { t, locale } = useIntl();

	// Functions
	function why(cause: unknown): string {
		const code = ipcCode(cause);
		if (code === "fit_unsure" || code === "fit_other_cut" || code === "fit_arriving" || code === "subtitle_pictures") return t(`watch.fit.${code}`);
		return ipcMessage(cause, t("undo.failed"));
	}

	async function fit(): Promise<void> {
		if (!state || busy) return;
		setBusy(true);
		try {
			const { ms, stretch } = await playerFitSubtitles();
			const now = await playerState();
			const fitted = now && shownIn(now);
			showToast({
				key: TOAST,
				tone: "done",
				wrap: true,
				text: t(stretch === 1 ? "watch.fit.done" : "watch.fit.done.stretched", { by: delayText(ms, locale) }),
				undo: () => void takeBack(fitted),
			});
		} catch (cause) {
			// It closed meanwhile, and nobody waits for it any more.
			if (ipcCode(cause) !== "not_playing") showToast({ key: TOAST, tone: "error", seconds: 10, wrap: true, text: why(cause) });
		} finally {
			setBusy(false);
		}
	}

	/** By now others can be shown, and those are no business of this. */
	async function takeBack(fitted: string | null): Promise<void> {
		const now = await playerState().catch(() => null);
		if (now && shownIn(now) === fitted) act({ do: "unfit" });
	}

	return { fit, busy, unfit: () => act({ do: "unfit" }) };
}
