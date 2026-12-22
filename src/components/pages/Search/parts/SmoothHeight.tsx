import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import useAutoHeight from "@/utils/hooks/useAutoHeight.ts";
import { m, useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type SmoothHeightProps = {
	children: ReactNode;
	className?: string;
};

/**
 * Eases its own height to its content's, so the hero grows and shrinks instead of jumping when chips wrap, rows fold or lanes arrive.
 *
 * Why height and not `layout`: a layout animation scales its children while it runs, which squashes the dither canvases and the text.
 * Trap: it clips, with a margin, so focus rings and soft shadows inside still show.
 *
 * @example
 * ```tsx
 * <SmoothHeight>
 *   <SearchQuickFilters ... />
 * </SmoothHeight>
 * ```
 */
export default function SmoothHeight({ children, className }: SmoothHeightProps): ReactNode {
	// Hooks
	const reduced = Boolean(useReducedMotion());
	const { ref, height } = useAutoHeight<HTMLDivElement>([], { includeParentBox: false });

	return (
		<m.div
			initial={false}
			animate={{ height: height === 0 ? "auto" : height }}
			transition={reduced ? { duration: 0 } : { duration: 0.42, ease: MOTION_EASE_SMOOTH }}
			className={cn("overflow-clip [overflow-clip-margin:20px]", className)}
		>
			<div ref={ref}>{children}</div>
		</m.div>
	);
}
