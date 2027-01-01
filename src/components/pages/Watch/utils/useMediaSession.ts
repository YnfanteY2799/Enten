import { mediaSessionUpdate, type MediaKey } from "@/api/Desktop/index.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useEffect } from "react";

import type { WatchState } from "@/api/Player/index.ts";

type Shown = { title: string; subtitle: string | null; art: string | null };

/**
 * The media keys and the panel of the system (F99), for as long as something plays (`state`). Without it, and while Enten is
 * locked, the panel is away: nothing says what it is.
 *
 * @example
 * ```ts
 * useMediaSession(state, { title, subtitle, art: cover }, onKey);
 * ```
 */
export default function useMediaSession(state: WatchState | null, what: Shown, onKey: (key: MediaKey) => void): void {
	// Hooks
	const incognito = useSessionStore((session) => session.incognito);
	const locked = useSessionStore((session) => session.locked);

	// Constants
	const shown = state && !locked ? { ...what, playing: !state.paused } : null;
	const { title, subtitle, art, playing } = shown ?? {};

	// Dependant Hooks
	useTauriEvent<{ key: MediaKey }>("enten:media-key", ({ key }) => onKey(key), shown !== null);

	// Effects
	useEffect(() => {
		if (!isTauriRuntime()) return;
		if (title === undefined || playing === undefined) {
			void mediaSessionUpdate(null).catch(() => undefined);
			return;
		}
		// The system fetches the picture itself, so only one with an address of its own. For a kept cover the app gives it the file.
		const artUrl = art && /^(https:|(http:\/\/)?enten-cover[.:])/.test(art) ? art : undefined;
		void mediaSessionUpdate({ title, subtitle: subtitle ?? undefined, artUrl, playing, incognito }).catch(() => undefined);
	}, [title, subtitle, art, playing, incognito]);

	useEffect(() => {
		return (): void => {
			if (isTauriRuntime()) void mediaSessionUpdate(null).catch(() => undefined);
		};
	}, []);
}
