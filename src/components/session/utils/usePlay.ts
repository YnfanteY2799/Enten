import { usePlayerStore, type PlayTarget } from "@/stores/playerStore.ts";
import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { playerOpen } from "@/api/Player/index.ts";
import { showToast } from "@/stores/undoStore.ts";
import { useNavigate } from "react-router";

/** What stops an episode from opening, in the app's own words. */
const KNOWN: ReadonlySet<string> = new Set(["file_missing", "file_unsafe", "player_failed"]);

/**
 * *Watch*: opens a file of the library in the user's player, or on the Watch page when that is Enten itself, and asks which one when none is picked or it is gone.
 *
 * Trap: opening the same file twice starts nothing; the dialog that says what plays comes back instead.
 *
 * @example
 * ```tsx
 * const play = usePlay();
 * <button type="button" onClick={(): void => play(target)}>Watch</button>
 * ```
 */
export default function usePlay(): (target: PlayTarget) => void {
	// Hooks
	const t = useT();
	const navigate = useNavigate();

	// Functions
	async function start(target: PlayTarget): Promise<void> {
		if (usePlayerStore.getState().starting !== null) return;
		usePlayerStore.setState({ starting: target.fileId });
		try {
			const { player } = await playerOpen(target.fileId, target.startS);
			if (player === "enten") {
				usePlayerStore.setState({ watching: target });
				void navigate(`/Watch/${String(target.fileId)}`);
			} else usePlayerStore.setState({ launch: { target, player } });
		} catch (cause) {
			const code = ipcCode(cause);
			if (code === "player_not_set" || code === "player_not_found") usePlayerStore.setState({ picking: { target, lost: code === "player_not_found" } });
			else
				showToast({
					key: "player",
					tone: "error",
					seconds: 8,
					text: code && KNOWN.has(code) ? t(`player.error.${code}`) : ipcMessage(cause, t("player.error.player_failed")),
				});
		} finally {
			usePlayerStore.setState({ starting: null });
		}
	}

	return (target) => void start(target);
}
