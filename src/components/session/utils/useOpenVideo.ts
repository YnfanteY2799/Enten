import { usePlayerStore } from "@/stores/playerStore.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { VIDEO_KINDS } from "@/utils/consts/video.ts";
import { open } from "@tauri-apps/plugin-dialog";
import { showToast } from "@/stores/undoStore.ts";
import { useNavigate } from "react-router";

/**
 * Plays any video of this computer on the Watch page. It does not join the Library.
 *
 * @example
 * ```tsx
 * const video = useOpenVideo();
 * <button type="button" onClick={(): void => void video.pick()}>Open a video…</button>
 * ```
 */
export default function useOpenVideo(): { play: (path: string) => void; pick: () => Promise<void> } {
	// Hooks
	const t = useT();
	const navigate = useNavigate();

	// Functions
	function play(path: string): void {
		usePlayerStore.setState(({ video }) => ({ video: { path, turn: (video?.turn ?? 0) + 1 }, watching: null }));
		void navigate("/Watch");
	}

	async function pick(): Promise<void> {
		try {
			const chosen = await open({ multiple: false, title: t("watch.open.title"), filters: [{ name: t("watch.open.kind"), extensions: [...VIDEO_KINDS] }] });
			if (typeof chosen === "string" && chosen !== "") play(chosen);
		} catch (cause) {
			showToast({ key: "player", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	return { play, pick };
}
