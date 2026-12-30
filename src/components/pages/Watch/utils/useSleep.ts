import { usePlayerStore } from "@/stores/playerStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useEffect, useEffectEvent } from "react";

import type { Live } from "./useLive.ts";

/** A timer of the browser is late after the computer slept, so the clock is asked. */
const LOOKS_EVERY_MS = 1000;

/**
 * Stops the video by itself when it was asked to: at a time, or after the episode, where nothing starts after it. It goes on counting with the
 * next episode and in the mini-player, and is forgotten when the player closes.
 *
 * @example
 * ```ts
 * useSleep(watch);
 * ```
 */
export default function useSleep({ state, act }: Live): void {
	// Hooks
	const t = useT();
	const sleep = usePlayerStore((store) => store.sleep);

	// Constants
	const until = typeof sleep === "number" ? sleep : null;
	const ended = state?.ended === true;

	// Memoized Functions
	const stop = useEffectEvent((): void => {
		// Over already, and the next one is about to start: it does not.
		usePlayerStore.setState({ sleep: ended ? "episode" : null });
		if (!state || state.paused) return;
		act({ do: "pause" });
		showToast({ key: "watch-sleep", text: t("watch.sleep.over"), seconds: 10 });
	});

	// Effects
	useEffect(() => {
		if (until === null) return;
		const timer = window.setInterval(() => {
			if (Date.now() >= until) stop();
		}, LOOKS_EVERY_MS);
		return (): void => window.clearInterval(timer);
	}, [until]);

	useEffect(
		() => (): void => {
			const goesOn = window.location.hash.startsWith("#/Watch") || usePlayerStore.getState().mini !== null;
			if (!goesOn) usePlayerStore.setState({ sleep: null });
		},
		[],
	);

	useEffect(() => {
		// It did what it was for. Whoever goes on is awake.
		if (ended && sleep === "episode") return (): void => usePlayerStore.setState({ sleep: null });
	}, [ended, sleep]);
}
