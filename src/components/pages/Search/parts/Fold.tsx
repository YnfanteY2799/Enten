import { AnimatePresence } from "motion/react";
import { FOLD } from "../utils/motion.ts";
import { cn } from "@/utils/functions/helpers.ts";
import FoldBox from "./FoldBox.tsx";

import type { ReactNode } from "react";

type FoldProps = {
	open: boolean;
	/** When it opens, it is there at once: for a jump to what it holds, which needs the full height. */
	still?: boolean;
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
export default function Fold({ open, still, children, className }: FoldProps): ReactNode {
	return (
		<AnimatePresence initial={false}>
			{open && (
				<FoldBox still={still} leave={FOLD} transition={FOLD} className={cn("flow-root overflow-clip [overflow-clip-margin:16px]", className)}>
					{children}
				</FoldBox>
			)}
		</AnimatePresence>
	);
}
