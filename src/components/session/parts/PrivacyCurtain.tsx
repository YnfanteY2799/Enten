import { useSessionStore } from "@/stores/sessionStore.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { EASE_OUT_STRONG } from "@/utils/consts/ease.ts";
import { setResting } from "@/utils/functions/rest.ts";
import { useLocation } from "react-router";
import { createPortal } from "react-dom";
import { useEffect } from "react";

import type { ReactNode } from "react";

/** Long enough for the curtain, or the lock screen that takes its place, to have come in. */
const REST_AFTER_MS = 1500;

/**
 * Opaque cover when the window blurs or hides (`secureScreen`). Never a blur —
 * app-switcher tiles must not leak library covers. Hidden while the lock screen is up.
 *
 * Under it the page stops drawing: nobody can see it, and a download manager is not the window in front for most of the day.
 * Trap: never on the Watch page, as in `GamingRest`.
 *
 * @example
 * ```tsx
 * <PrivacyCurtain />
 * ```
 */
export default function PrivacyCurtain(): ReactNode {
	// Hooks
	const curtain = useSessionStore((state) => state.curtainVisible);
	const locked = useSessionStore((state) => state.locked);
	const reduce = Boolean(useReducedMotion());
	const watching = useLocation().pathname.startsWith("/Watch");
	const show = curtain && !locked;

	// Functions
	// A lock takes the curtain away (`sessionStore`), so its screen comes in on a page that draws.
	function restWhileCovered(): (() => void) | undefined {
		if (!curtain || watching) return;
		const timer = window.setTimeout(() => setResting(true, "curtain"), REST_AFTER_MS);
		return (): void => {
			window.clearTimeout(timer);
			setResting(false, "curtain");
		};
	}

	// Effects
	useEffect(restWhileCovered, [curtain, watching]);

	return createPortal(
		<AnimatePresence>
			{show && (
				<m.div
					aria-hidden
					key="curtain"
					data-privacy-curtain=""
					initial={reduce ? false : { opacity: 0 }}
					className="fixed inset-0 z-390 bg-[#07090e]"
					exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.1, ease: EASE_OUT_STRONG } }}
					animate={{ opacity: 1, transition: { duration: reduce ? 0 : 0.12, ease: EASE_OUT_STRONG } }}
				/>
			)}
		</AnimatePresence>,
		document.body,
	);
}
