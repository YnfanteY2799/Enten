import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { styleOf } from "./look.ts";

import type { PlayerAction, SubtitleStyle } from "@/api/Player/index.ts";

/** The settings are a file, so they are written once the slider rests. */
const RESTS_MS = 400;

/**
 * How the subtitles look: the video follows at once, the settings a moment later.
 *
 * @example
 * ```ts
 * const { look, change } = useLook(act);
 * change({ size: 120 });
 * ```
 */
export default function useLook(act: (action: PlayerAction) => void): { look: SubtitleStyle; change: (next: Partial<SubtitleStyle>) => void } {
	// Refs
	/** Everything that changed here, also what is not drawn yet. */
	const all = useRef<Partial<SubtitleStyle>>({});
	const waiting = useRef<{ next: Partial<SubtitleStyle>; timer: number } | null>(null);

	// Hooks
	const { value, patch } = useSettingsSlice("player.subtitles");

	// State
	const [moved, setMoved] = useState<Partial<SubtitleStyle>>({});

	// Constants
	const look = styleOf({ ...value, ...moved });

	// Functions
	function keep(): void {
		if (!waiting.current) return;
		window.clearTimeout(waiting.current.timer);
		patch(waiting.current.next);
		waiting.current = null;
	}

	function change(next: Partial<SubtitleStyle>): void {
		all.current = { ...all.current, ...next };
		act({ do: "style", style: styleOf({ ...value, ...all.current }) });
		setMoved(all.current);
		if (waiting.current) window.clearTimeout(waiting.current.timer);
		waiting.current = { next: { ...waiting.current?.next, ...next }, timer: window.setTimeout(keep, RESTS_MS) };
	}

	// Memoized Functions
	const last = useEffectEvent(keep);

	// Effects
	// The panel can close before the slider rests.
	useEffect(() => (): void => last(), []);

	return { look, change };
}
