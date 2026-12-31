import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { useReducedMotion } from "motion/react";
import DitherLoader from "./DitherLoader.tsx";

import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

type RefreshIconProps = {
	/** It is asking, checking or scanning now. */
	busy: boolean;
	/** The arrow of a button at rest. */
	icon?: Icon;
	/** The arrow's size. The loader takes the same place, so nothing beside it moves. */
	className?: string;
};

/**
 * The icon of every button that asks for something again: an arrow, and the dithered loader while it is asking. With reduced motion the arrow
 * stays, so the button has to say in words, or by its state, that it is busy.
 *
 * @example
 * ```tsx
 * <RefreshIcon busy={isFetching} className="size-3.5" />
 * ```
 */
export default function RefreshIcon({ busy, icon: Arrow = ArrowClockwiseIcon, className = "size-3.5" }: RefreshIconProps): ReactNode {
	// Hooks
	const reduced = Boolean(useReducedMotion());

	if (!busy || reduced) return <Arrow aria-hidden weight="bold" className={cn("shrink-0", className)} />;
	return (
		<span aria-hidden className={cn("block shrink-0", className)}>
			<DitherLoader />
		</span>
	);
}
