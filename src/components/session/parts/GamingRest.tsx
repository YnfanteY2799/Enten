import usePowerStatus from "@/components/pages/Downloads/utils/usePowerStatus.ts";
import { refreshSettings } from "@/stores/settingsStore.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { focusManager } from "@tanstack/react-query";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { setResting } from "@/utils/functions/rest.ts";
import { useLocation } from "react-router";
import { useEffect } from "react";

import type { ReactNode } from "react";

/** Long enough for what is moving to end, such as the curtain that covers the page when the window loses the focus. */
const REST_AFTER_MS = 10_000;

const SIGNS_OF_USE = ["pointermove", "pointerdown", "wheel", "keydown", "focus"] as const;

/**
 * While Gaming mode is on and nobody uses Enten, the page stops drawing and asking: the game gets the graphics card. The last picture
 * stays, so a window on the second screen still shows the page. The pointer over it, a key or the focus wakes it at once.
 *
 * Trap: never on the Watch page. A video on the second screen is Enten in use, though the focus is in the game.
 *
 * @example
 * ```tsx
 * <GamingRest />
 * ```
 */
export default function GamingRest(): ReactNode {
	// Hooks
	const watching = useLocation().pathname.startsWith("/Watch");
	const gaming = usePowerStatus()?.gaming === true;

	// Memoized Functions
	// The tray changes Gaming mode too.
	useTauriEvent("enten:power", () => void refreshSettings());

	// Functions
	function restWhenUnused(): (() => void) | undefined {
		if (!gaming || watching) return;
		let timer = 0;

		function rest(): void {
			if (document.hasFocus()) {
				wake();
				return;
			}
			setResting(true);
			focusManager.setFocused(false);
		}

		function wake(): void {
			window.clearTimeout(timer);
			timer = window.setTimeout(rest, REST_AFTER_MS);
			setResting(false);
			focusManager.setFocused(undefined);
		}

		wake();
		// The lock and the curtain come in with a movement, so each one starts the time again.
		const unsubscribe = useSessionStore.subscribe((now, before) => {
			if (now.locked !== before.locked || now.curtainVisible !== before.curtainVisible) wake();
		});
		for (const sign of SIGNS_OF_USE) window.addEventListener(sign, wake, { passive: true });
		return (): void => {
			for (const sign of SIGNS_OF_USE) window.removeEventListener(sign, wake);
			window.clearTimeout(timer);
			unsubscribe();
			setResting(false);
			focusManager.setFocused(undefined);
		};
	}

	// Effects
	useEffect(restWhenUnused, [gaming, watching]);

	return null;
}
