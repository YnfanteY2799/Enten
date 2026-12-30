import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { playerAnime4k, playerPlace, playerStart, playerState, playerStop } from "@/api/Player/index.ts";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { usePlayerStore, type Playing } from "@/stores/playerStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useReducedMotion } from "motion/react";
import useLive, { type Live } from "./useLive.ts";

/** What the page was opened for. `turn`: the same video again is another request. */
export type WatchTarget = { fileId: number; startS?: number } | { path: string; turn: number } | { torrentId: number; index?: number };

export type Watch = Live & {
	/** Before the page is left: the video goes on in the mini-player, also while it is paused, or it closes, also while it plays. */
	leaves: (how: "mini" | "closed") => void;
	problem: string | null;
	again: () => void;
};

const KNOWN = [
	"file_missing",
	"file_unsafe",
	"file_threat",
	"scan_missing",
	"player_failed",
	"player_missing",
	"player_unsupported",
	"video_kind",
	"not_found",
	"stream_off",
	"download_gone",
	"download_failed",
] as const;

/** What changed before the page knew the video is told only once. */
const LOOKS_AGAIN_MS = 600;

/** The same video, and nobody asked for another place in it. */
function isSame(mini: Playing | null, target: WatchTarget): boolean {
	if (mini === null) return false;
	if ("path" in target) return "path" in mini && mini.path === target.path;
	if ("torrentId" in target) return "torrentId" in mini && mini.torrentId === target.torrentId && mini.index === target.index;
	return "fileId" in mini && mini.fileId === target.fileId && target.startS === undefined;
}

/** What tells one request from another. */
function keyOf(target: WatchTarget): string {
	if ("path" in target) return `${target.path}#${String(target.turn)}`;
	return "torrentId" in target ? `download ${String(target.torrentId)} ${String(target.index ?? "")}` : String(target.fileId);
}

/** The same without what only counts for starting. */
function restOf(target: WatchTarget): Playing {
	if ("path" in target) return { path: target.path };
	return "torrentId" in target ? target : { fileId: target.fileId };
}

function onWatch(): boolean {
	return window.location.hash.startsWith("#/Watch");
}

/**
 * Starts the video of the Watch page, keeps what it shows up to date, and closes it when the page is left.
 *
 * Trap: StrictMode mounts twice, and the next episode is a new page that comes in as the old one goes. So starting waits for the next task, and
 * closing only happens when the address is not Watch any more: `player_start` closes what played before.
 *
 * A video that plays when the page is left goes on in the mini-player (F165), and comes back from there without starting again.
 *
 * @example
 * ```ts
 * const { state, position, act, seek } = useWatch({ fileId: 12 });
 * ```
 */
export default function useWatch(target: WatchTarget | null): Watch {
	// Refs
	const wish = useRef<"mini" | "closed" | null>(null);
	/** What goes on without this page. */
	const kept = useRef<Playing | null>(null);

	// State
	const [problem, setProblem] = useState<string | null>(null);
	const [tries, setTries] = useState<number>(0);

	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());
	const { value: prefs } = useSettingsSlice("player");
	const pip = usePlayerStore((store) => store.pip);
	const { take, ask, ...live } = useLive((why) => setProblem(words(why) ?? t("watch.error.closed")));

	// Constants
	const { state } = live;
	const key = target === null ? null : keyOf(target);

	const playing: Playing | null = target === null ? null : restOf(target);
	const goesOn = state !== null && !state.ended && !state.paused && prefs.miniPlayer && !pip;

	// Functions
	function words(code: string | null): string | null {
		const known = KNOWN.find((one) => one === code);
		return known ? t(`watch.error.${known}`) : null;
	}

	/** What goes on when the page is left now. */
	function rest(): Playing | null {
		if (state === null || wish.current === "closed") return null;
		return goesOn || wish.current === "mini" ? playing : null;
	}

	function failed(cause: unknown): void {
		const code = ipcCode(cause);
		if (code === "cancelled") setProblem(t("watch.error.closed"));
		else setProblem(words(code) ?? ipcMessage(cause, t("watch.error.player_failed")));
	}

	const begin = useEffectEvent(async (isStale: () => boolean): Promise<void> => {
		if (target === null || !isTauriRuntime()) return;
		setProblem(null);
		take(null);
		try {
			const { mini } = usePlayerStore.getState();
			usePlayerStore.setState({ mini: null });
			await playerPlace(null);
			const open = isSame(mini, target) ? await playerState() : null;
			const now = open ?? (await playerStart("path" in target ? { path: target.path } : target));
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
		kept.current = rest();
	});

	useEffect(() => {
		// The page and everything behind it let the video through (`app.css`).
		document.documentElement.dataset.watching = "";
		return (): void => {
			if (onWatch()) return;
			delete document.documentElement.dataset.watching;
			if (!isTauriRuntime()) return;
			usePlayerStore.setState({ pip: false, mini: kept.current });
			// It also puts the window back.
			if (!kept.current) void playerStop().catch(() => undefined);
			void getCurrentWindow()
				.setFullscreen(false)
				.catch(() => undefined);
		};
	}, []);

	return {
		...live,
		problem,
		again: () => setTries((count) => count + 1),
		leaves: (how) => {
			wish.current = how;
			kept.current = rest();
		},
	};
}
