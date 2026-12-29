import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useSettingsSlice } from "@/stores/settingsStore.ts";

import type { Watch } from "./useWatch.ts";

/** Shorter is a press. */
const HOLD_MS = 350;

export type Hold = {
	/** It plays fast now. */
	on: boolean;
	rate: number;
	press: () => void;
	/** `true`: it was only a press. */
	release: () => boolean;
};

/**
 * Hold Space or the picture and it plays fast, let go and it plays as before (F123). The series does not keep that speed.
 *
 * @example
 * ```ts
 * const hold = useHold(watch);
 * onPointerDown={hold.press} onPointerUp={() => { if (hold.release()) toggle(); }}
 * ```
 */
export default function useHold({ state, act }: Watch): Hold {
	// Refs
	const down = useRef<boolean>(false);
	const timer = useRef<number | null>(null);
	/** The speed it goes back to. */
	const before = useRef<number | null>(null);

	// State
	const [on, setOn] = useState<boolean>(false);

	// Hooks
	const { value: prefs } = useSettingsSlice("player");

	// Constants
	const rate = prefs.holdSpeed;

	// Functions
	function start(): void {
		timer.current = null;
		if (!state || state.paused || state.sound.untouched) return;
		before.current = state.speed;
		setOn(true);
		act({ do: "speed", rate, once: true });
	}

	function press(): void {
		if (down.current) return;
		down.current = true;
		timer.current = window.setTimeout(start, HOLD_MS);
	}

	function release(): boolean {
		if (!down.current) return false;
		down.current = false;
		if (timer.current !== null) window.clearTimeout(timer.current);
		timer.current = null;
		if (before.current === null) return true;
		act({ do: "speed", rate: before.current, once: true });
		before.current = null;
		setOn(false);
		return false;
	}

	// Memoized Functions
	const letGo = useEffectEvent((): void => void release());

	// Effects
	useEffect(() => {
		// Another window took the key or the button before it was let go.
		const drop = (): void => letGo();
		window.addEventListener("blur", drop);
		return (): void => window.removeEventListener("blur", drop);
	}, []);

	return { on, rate, press, release };
}
