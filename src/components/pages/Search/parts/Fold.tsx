import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { FOLD } from "../utils/motion.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type FoldProps = {
	open: boolean;
	children: ReactNode;
	className?: string;
};

/**
 * Opens from nothing and closes to nothing on the hero's one fold curve, so everything the search folds away moves as one.
 *
 * Why height and opacity only: a layout animation scales what it moves, which squashes the dither canvases and the text.
 * Trap: put the gap to the next block inside it (a `pb-*` on the child), so the gap folds with it instead of snapping. It is a flow root,
 * so a child's top margin stays inside instead of leaking out past a closed fold.
 *
 * @example
 * ```tsx
 * <Fold open={!compact}>
 *   <div className="pb-6"><Title /></div>
 * </Fold>
 * ```
 */
export default function Fold({ open, children, className }: FoldProps): ReactNode {
	// Hooks
	const reduced = Boolean(useReducedMotion());

	return (
		<AnimatePresence initial={false}>
			{open && (
				<m.div
					exit={{ height: 0, opacity: 0 }}
					initial={{ height: 0, opacity: 0 }}
					animate={{ height: "auto", opacity: 1 }}
					transition={reduced ? { duration: 0 } : FOLD}
					className={cn("flow-root overflow-clip [overflow-clip-margin:16px]", className)}
				>
					{children}
				</m.div>
			)}
		</AnimatePresence>
	);
}
