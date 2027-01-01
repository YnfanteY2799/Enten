import { chapterBeside, delayText, speedAfter } from "./words.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useRef } from "react";

import type { Live } from "./useLive.ts";

type Steps = {
	speed: (faster: boolean) => void;
	/** Moves the subtitles in time. */
	later: (yes: boolean) => void;
	chapter: (forward: boolean) => void;
	/** A, then B, then none. */
	loop: () => void;
	/** Off, or back to the ones that were on last. */
	subtitles: () => void;
	/** The whole picture, or the whole window. */
	fill: () => void;
};

/**
 * What one key changes by one step while a video plays. `say` tells what it is then.
 *
 * @example
 * ```ts
 * const steps = useSteps(watch, say);
 * steps.speed(true);
 * ```
 */
export default function useSteps({ state, position, act, seek }: Live, say: (text: string) => void): Steps {
	// Refs
	const lastSubs = useRef<number | null>(null);

	// Hooks
	const { t, locale } = useIntl();
	const { value: subsPrefs } = useSettingsSlice("player.subtitles");

	// Functions
	function changeSpeed(faster: boolean): void {
		if (!state || state.sound.untouched) return;
		const rate = speedAfter(state.speed, faster);
		act({ do: "speed", rate });
		say(t("watch.speed.now", { rate }));
	}

	function moveSubtitles(later: boolean): void {
		if (!state?.tracks.some(({ kind, selected }) => kind === "subs" && selected)) return;
		const ms = state.delays.subs + (later ? subsPrefs.stepMs : -subsPrefs.stepMs);
		act({ do: "delay", of: "subs", ms });
		say(t("watch.delay.subs.now", { by: delayText(ms, locale) }));
	}

	function goToChapter(forward: boolean): void {
		const there = state && chapterBeside(state.chapters, position.get(), forward);
		if (!there) return;
		seek(there.startS);
		if (there.title) say(there.title);
	}

	function loopNext(): void {
		if (!state) return;
		const now = position.get();
		const { fromS, toS } = state.loop;
		if (fromS === null) act({ do: "loop", fromS: now, toS: null });
		else if (toS !== null) act({ do: "loop", fromS: null, toS: null });
		else if (Math.abs(now - fromS) < 0.5) showToast({ key: "watch-value", tone: "error", text: t("watch.loop.short") });
		// Gone back meanwhile: then this is A.
		else act({ do: "loop", fromS: Math.min(fromS, now), toS: Math.max(fromS, now) });
	}

	function subtitles(): void {
		const subs = state?.tracks.filter(({ kind }) => kind === "subs") ?? [];
		const now = subs.find(({ selected }) => selected);
		if (now) lastSubs.current = now.id;
		const back = subs.find(({ id }) => id === lastSubs.current) ?? subs[0];
		if (now || back) act({ do: "subs", track: now ? null : (back?.id ?? null) });
	}

	function toggleFill(): void {
		if (!state) return;
		const { cleaned: _, ...picture } = state.picture;
		act({ do: "picture", picture: { ...picture, fill: !picture.fill } });
		say(t(picture.fill ? "watch.picture.whole.now" : "watch.picture.fill.now"));
	}

	return { speed: changeSpeed, later: moveSubtitles, chapter: goToChapter, loop: loopNext, subtitles, fill: toggleFill };
}
