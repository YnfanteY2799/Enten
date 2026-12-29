import { mediaSessionUpdate, type MediaKey } from "@/api/Desktop/index.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useEffect } from "react";

type Shown = { title: string; subtitle?: string; art: string | null; playing: boolean };

/**
 * The media keys and the panel of the system (F99), for as long as something plays. `null` takes the panel away: while Enten is locked nothing
 * says what it is.
 *
 * @example
 * ```ts
 * useMediaSession(state && { title, subtitle, art: cover, playing: !state.paused }, onKey);
 * ```
 */
export default function useMediaSession(shown: Shown | null, onKey: (key: MediaKey) => void): void {
	// Hooks
	const incognito = useSessionStore((state) => state.incognito);
	useTauriEvent<{ key: MediaKey }>("enten:media-key", ({ key }) => onKey(key), shown !== null);

	// Constants
	const { title, subtitle, art, playing } = shown ?? {};

	// Effects
	useEffect(() => {
		if (!isTauriRuntime()) return;
		if (title === undefined || playing === undefined) {
			void mediaSessionUpdate(null).catch(() => undefined);
			return;
		}
		// The system fetches the picture itself, so only one with an address of its own. For a kept cover the app gives it the file.
		const artUrl = art && /^(https:|(http:\/\/)?enten-cover[.:])/.test(art) ? art : undefined;
		void mediaSessionUpdate({ title, subtitle, artUrl, playing, incognito }).catch(() => undefined);
	}, [title, subtitle, art, playing, incognito]);

	useEffect(() => {
		return (): void => {
			if (isTauriRuntime()) void mediaSessionUpdate(null).catch(() => undefined);
		};
	}, []);
}
