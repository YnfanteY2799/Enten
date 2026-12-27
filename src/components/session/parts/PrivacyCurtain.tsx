import { useSessionStore } from "@/stores/sessionStore.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { EASE_OUT_STRONG } from "@/utils/consts/ease.ts";
import { createPortal } from "react-dom";

import type { ReactNode } from "react";

/**
 * Opaque cover when the window blurs or hides (`secureScreen`). Never a blur —
 * app-switcher tiles must not leak library covers. Hidden while the lock screen is up.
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
	const show = curtain && !locked;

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
