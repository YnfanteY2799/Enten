import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { saveSlice } from "@/stores/settingsStore.ts";
import { DIALOGUE } from "./words.ts";
import { useRef } from "react";

import type { Dialogue } from "@/api/Player/index.ts";
import type { Live } from "./useLive.ts";

type Sound = {
	setVolume: (percent: number) => void;
	/** `held`: the key repeats. Says how loud it is then. */
	louder: (by: number, held: boolean) => number;
	setDialogue: (level: Dialogue) => void;
	nextDialogue: () => void;
};

/**
 * How loud the video is, and how clear the voices are. Both are kept for the next one. Nothing changes while the sound goes out untouched.
 *
 * @example
 * ```ts
 * const { setVolume, louder } = useSound(watch, say);
 * ```
 */
export default function useSound({ state, act }: Pick<Live, "state" | "act">, say: (text: string) => void): Sound {
	// Refs
	const saveRef = useRef<number | null>(null);
	/** The volume that was asked for last. */
	const asLoud = useRef<{ percent: number; at: number }>({ percent: 0, at: 0 });

	// Hooks
	const t = useT();

	// Functions
	function setVolume(percent: number): void {
		if (!state || state.sound.untouched) return;
		const volume = Math.min(state.loudest, Math.max(0, percent));
		if (state.muted && volume > 0) act({ do: "mute", on: false });
		act({ do: "volume", percent: volume });
		asLoud.current = { percent: volume, at: Date.now() };
		// Once it rests: the settings are a file.
		if (saveRef.current !== null) window.clearTimeout(saveRef.current);
		saveRef.current = window.setTimeout(() => saveSlice("player", { volume: Math.round(volume) }), 600);
	}

	/** Past 100 % only on purpose: a held key stops there. Says how loud it is then. */
	function louder(by: number, held: boolean): number {
		if (!state) return 0;
		// Keys come faster than the video tells how loud it is.
		const { percent, at } = asLoud.current;
		const now = Date.now() - at < 600 ? percent : state.volume;
		const next = now + by;
		const stops = now < 100 || held;
		const volume = Math.min(state.loudest, Math.max(0, next > 100 && now <= 100 && stops ? 100 : next));
		setVolume(volume);
		return volume;
	}

	function setDialogue(level: Dialogue): void {
		act({ do: "dialogue", level });
		saveSlice("player", { dialogue: level });
	}

	function nextDialogue(): void {
		if (!state || state.sound.untouched) return;
		const level = DIALOGUE[(DIALOGUE.indexOf(state.sound.dialogue) + 1) % DIALOGUE.length] ?? "off";
		setDialogue(level);
		say(t("watch.dialogue.now", { level: t(`watch.dialogue.${level}`) }));
	}

	return { setVolume, louder, setDialogue, nextDialogue };
}
