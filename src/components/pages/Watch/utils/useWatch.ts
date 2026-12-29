import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { playerAnime4k, playerStart, playerStop } from "@/api/Player/index.ts";
import { useEffect, useEffectEvent, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useReducedMotion } from "motion/react";
import useLive, { type Live } from "./useLive.ts";

/** What the page was opened for. `turn`: the same video again is another request. */
export type WatchTarget = { fileId: number; startS?: number } | { path: string; turn: number };

export type Watch = Live & {
	problem: string | null;
	again: () => void;
};

const KNOWN: ReadonlySet<string> = new Set(["file_missing", "file_unsafe", "player_failed", "player_missing", "player_unsupported", "video_kind", "not_found"]);

/** What changed before the page knew the video is told only once. */
const LOOKS_AGAIN_MS = 600;

function onWatch(): boolean {
	return window.location.hash.startsWith("#/Watch");
}

/**
 * Starts the video of the Watch page, keeps what it shows up to date, and closes it when the page is left.
 *
 * Trap: StrictMode mounts twice, and the next episode is a new page that comes in as the old one goes. So starting waits for the next task, and
 * closing only happens when the address is not Watch any more: `player_start` closes what played before.
 *
 * @example
 * ```ts
 * const { state, position, act, seek } = useWatch({ fileId: 12 });
 * ```
 */
export default function useWatch(target: WatchTarget | null): Watch {
	// State
	const [problem, setProblem] = useState<string | null>(null);
	const [tries, setTries] = useState<number>(0);

	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());
	const { state, position, act, seek, take, ask } = useLive(() => setProblem(t("watch.error.closed")));

	// Constants
	const key = target === null ? null : "path" in target ? `${target.path}#${String(target.turn)}` : String(target.fileId);

	// Functions
	function failed(cause: unknown): void {
		const code = ipcCode(cause);
		setProblem(code && KNOWN.has(code) ? t(`watch.error.${code}`) : ipcMessage(cause, t("watch.error.player_failed")));
	}

	const begin = useEffectEvent(async (isStale: () => boolean): Promise<void> => {
		if (target === null || !isTauriRuntime()) return;
		setProblem(null);
		take(null);
		try {
			const now = await playerStart("path" in target ? { path: target.path } : target);
			if (isStale()) return;
			take(now);
			// The picture's size, for example.
			window.setTimeout(() => {
				if (!isStale()) void ask();
			}, LOOKS_AGAIN_MS);
			if (reduce && now.anime4k !== "off") await playerAnime4k("off");
		} catch (cause) {
			if (!isStale()) failed(cause);
		}
	});

	// Effects
	useEffect(() => {
		if (key === null) return;
		let stale = false;
		// Asked again by hand is another start.
		void tries;
		const timer = window.setTimeout(() => void begin(() => stale), 0);
		return (): void => {
			stale = true;
			window.clearTimeout(timer);
		};
	}, [key, tries]);

	useEffect(() => {
		// The page and everything behind it let the video through (`app.css`).
		document.documentElement.dataset.watching = "";
		return (): void => {
			if (onWatch()) return;
			delete document.documentElement.dataset.watching;
			if (!isTauriRuntime()) return;
			// It also puts the window back.
			usePlayerStore.setState({ pip: false });
			void playerStop().catch(() => undefined);
			void getCurrentWindow()
				.setFullscreen(false)
				.catch(() => undefined);
		};
	}, []);

	return { state, problem, position, act, seek, again: () => setTries((count) => count + 1) };
}
