import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { CheckIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { CSSProperties, ReactNode } from "react";

type PickedCheckProps = {
	picked: boolean;
	/** The check itself, in pixels. */
	size?: number;
	/** The size of the disc and where it sits. */
	className?: string;
	/** For a disc in another colour than the theme's. */
	style?: CSSProperties;
	/** Laid over the check while it comes in. */
	children?: ReactNode;
};

/**
 * The round check that pops in on the picked card of a Setup step.
 *
 * @example
 * ```tsx
 * <PickedCheck picked={selected} className="absolute top-3 right-3 z-10 size-5" />
 * ```
 */
export default function PickedCheck({ picked, size = 12, className, style, children }: PickedCheckProps): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());

	return (
		<AnimatePresence initial={false}>
			{picked && (
				<m.span
					key="check"
					animate={{ opacity: 1, scale: 1 }}
					initial={reduce ? false : { opacity: 0, scale: 0.25 }}
					exit={reduce ? undefined : { opacity: 0, scale: 0.25 }}
					transition={{ type: "spring", duration: 0.28, bounce: 0 }}
					className={cn("flex items-center justify-center rounded-full bg-primary text-primary-foreground", className)}
					style={style}
				>
					<CheckIcon size={size} weight="bold" aria-hidden />
					{children}
				</m.span>
			)}
		</AnimatePresence>
	);
}
