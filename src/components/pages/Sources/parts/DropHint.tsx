import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

/**
 * Over the whole window while a source file is dragged over it.
 *
 * @example
 * ```tsx
 * <DropHint shown={dragging} />
 * ```
 */
export default function DropHint({ shown }: { shown: boolean }): ReactNode {
	// Hooks
	const t = useT();
	const reduceMotion = useReducedMotion() === true;

	return (
		<AnimatePresence>
			{shown && (
				<m.div
					key="drop"
					aria-hidden
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					exit={{ opacity: 0 }}
					transition={{ duration: reduceMotion ? 0 : 0.15 }}
					className="pointer-events-none fixed inset-3 z-50 grid place-items-center rounded-[28px] border-2 border-dashed border-primary bg-primary/[0.06]"
				>
					<span className="rounded-full bg-card px-5 py-2.5 font-heading text-[18px] font-bold text-primary shadow-lg">{t("sources.file.drop")}</span>
				</m.div>
			)}
		</AnimatePresence>
	);
}
