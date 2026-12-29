import { playerAnime4k, playerDo, playerStart, playerState, playerStop, type PlayerAction, type WatchEvent, type WatchState } from "@/api/Player/index.ts";
import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useMotionValue, useReducedMotion, type MotionValue } from "motion/react";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";

/** What the page was opened for. `turn`: the same video again is another request. */
export type WatchTarget = { fileId: number; startS?: number } | { path: string; turn: number };

export type Watch = {
	/** `null` until the video is there. */
	state: WatchState | null;
	problem: string | null;
	/** In seconds. It moves without drawing the page again. */
	position: MotionValue<number>;
	act: (action: PlayerAction) => void;
	seek: (toS: number) => void;
	again: () => void;
};

const KNOWN: ReadonlySet<string> = new Set(["file_missing", "file_unsafe", "player_failed", "player_missing", "player_unsupported", "video_kind", "not_found"]);

/** After a jump the old place may still be told once or twice. */
const SETTLES_MS = 600;
/** While the seek bar is dragged, the video follows this often. */
const FOLLOWS_MS = 90;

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
	// Refs
	const heldUntil = useRef<number>(0);
	const next = useRef<{ toS: number; timer: number | null }>({ toS: 0, timer: null });

	// State
	const [state, setState] = useState<WatchState | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	const [tries, setTries] = useState<number>(0);

	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());
	const position = useMotionValue<number>(0);
	const locked = useSessionStore((session) => session.locked);

	// Constants
	const playing = state !== null && !state.paused;
	const key = target === null ? null : "path" in target ? `${target.path}#${String(target.turn)}` : String(target.fileId);

	// Functions
	function take(now: WatchState): void {
		setState(now);
		if (Date.now() >= heldUntil.current) position.set(now.positionS);
	}

	function failed(cause: unknown): void {
		const code = ipcCode(cause);
		setProblem(code && KNOWN.has(code) ? t(`watch.error.${code}`) : ipcMessage(cause, t("watch.error.player_failed")));
	}

	function act(action: PlayerAction): void {
		playerDo(action).catch((cause: unknown) => {
			// It closed a moment ago; the page hears that by itself.
			if (ipcCode(cause) !== "not_playing") showToast({ key: "player", tone: "error", text: ipcMessage(cause, t("watch.error.player_failed")) });
		});
	}

	function seek(toS: number): void {
		const place = Math.min(Math.max(0, toS), state?.durationS ?? toS);
		heldUntil.current = Date.now() + SETTLES_MS;
		position.set(place);
		next.current.toS = place;
		// The last place always arrives, and no more of them than the video can follow.
		next.current.timer ??= window.setTimeout(() => {
			next.current.timer = null;
			act({ do: "seek", toS: next.current.toS });
		}, FOLLOWS_MS);
	}

	const back = useEffectEvent(async (): Promise<void> => {
		if (state === null || !isTauriRuntime()) return;
		const now = await playerState().catch(() => null);
		if (now) take(now);
	});

	const begin = useEffectEvent(async (isStale: () => boolean): Promise<void> => {
		if (target === null) return;
		if (!isTauriRuntime()) return;
		setProblem(null);
		setState(null);
		try {
			const now = await playerStart("path" in target ? { path: target.path } : target);
			if (isStale()) return;
			take(now);
			// What changed before the page knew the video is told only once: the picture's size, for example.
			window.setTimeout(() => void back(), SETTLES_MS);
			if (reduce && now.anime4k !== "off") await playerAnime4k("off");
		} catch (cause) {
			if (!isStale()) failed(cause);
		}
	});

	// Dependant Hooks
	useTauriEvent<WatchEvent>("enten:watch", (event) => {
		if (event === null) {
			// The one before it closed, or this one did. Only the second leaves the page without a video.
			if (state !== null) {
				setState(null);
				setProblem(t("watch.error.closed"));
			}
			return;
		}
		if ("tracks" in event) {
			if (state !== null) take(event);
			return;
		}
		if ("positionS" in event) {
			if (Date.now() >= heldUntil.current) position.set(event.positionS);
			return;
		}
		showToast({
			key: "watch",
			tone: "info",
			seconds: 7,
			text: "anime4k" in event ? t(`watch.told.${event.reason}`, { preset: event.anime4k }) : t(`watch.told.${event.reason}`),
		});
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
		if (!locked) void back();
	}, [locked]);

	useEffect(() => {
		usePlayerStore.setState({ playing });
		return (): void => usePlayerStore.setState({ playing: false });
	}, [playing]);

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
