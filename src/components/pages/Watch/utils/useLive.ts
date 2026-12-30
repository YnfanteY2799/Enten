import { playerDo, playerState, type PlayerAction, type Waits, type WatchEvent, type WatchState } from "@/api/Player/index.ts";
import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useMotionValue, type MotionValue } from "motion/react";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";

/** The video that plays now, and what can be done with it. */
export type Live = {
	/** `null` until the video is there. */
	state: WatchState | null;
	/** A download that cannot begin yet, and why. */
	waits: Waits | null;
	/** In seconds. It moves without drawing the page again. */
	position: MotionValue<number>;
	act: (action: PlayerAction) => void;
	seek: (toS: number) => void;
};

/** After a jump the old place may still be told once or twice. */
const SETTLES_MS = 600;
/** While the seek bar is dragged, the video follows this often. */
const FOLLOWS_MS = 90;

/**
 * Follows the video that plays, for the Watch page and the mini-player. `take` gives it a state from elsewhere, `null` for none, and `ask` looks
 * again. `onClosed`: the video it shows is gone, and why when it says so.
 *
 * @example
 * ```ts
 * const { state, position, act, seek, take } = useLive(() => setProblem("closed"));
 * ```
 */
export default function useLive(onClosed: (why: string | null) => void): Live & { take: (now: WatchState | null) => void; ask: () => Promise<void> } {
	// Refs
	const heldUntil = useRef<number>(0);
	const why = useRef<string | null>(null);
	const next = useRef<{ toS: number; timer: number | null }>({ toS: 0, timer: null });

	// State
	const [state, setState] = useState<WatchState | null>(null);
	const [waits, setWaits] = useState<Waits | null>(null);

	// Hooks
	const t = useT();
	const position = useMotionValue<number>(0);
	const locked = useSessionStore((session) => session.locked);

	// Constants
	const playing = state !== null && !state.paused;

	// Functions
	function take(now: WatchState | null): void {
		setState(now);
		setWaits(null);
		why.current = null;
		if (now && Date.now() >= heldUntil.current) position.set(now.positionS);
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

	async function ask(): Promise<void> {
		const now = await playerState().catch(() => null);
		if (now) take(now);
	}

	const back = useEffectEvent((): void => {
		if (state !== null && isTauriRuntime()) void ask();
	});

	// Dependant Hooks
	useTauriEvent<WatchEvent>("enten:watch", (event) => {
		if (event === null) {
			// The one before it closed, or this one did. Only the second leaves the page without a video.
			if (state !== null) {
				setState(null);
				onClosed(why.current);
			}
			return;
		}
		if ("tracks" in event) {
			if (state !== null) take(event);
			return;
		}
		if ("waits" in event) {
			setWaits(event);
			return;
		}
		if ("arriving" in event) {
			setState((now) => now && { ...now, arriving: event.arriving });
			return;
		}
		if ("failed" in event) {
			why.current = event.failed;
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
		if (!locked) back();
	}, [locked]);

	useEffect(() => {
		usePlayerStore.setState({ playing });
		return (): void => usePlayerStore.setState({ playing: false });
	}, [playing]);

	return { state, waits, position, act, seek, take, ask };
}
