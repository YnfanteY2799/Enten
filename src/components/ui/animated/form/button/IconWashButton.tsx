import useHoverCapable from "@/utils/hooks/useHoverCapable.ts";
import { m, useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { ComponentProps, ReactNode } from "react";

/**
 * Icon-only circular control — hover wash + scale, same chrome as the dialog ✕.
 *
 * @example
 * ```tsx
 * <IconWashButton aria-label="Close" onClick={onClose}>
 *   <XIcon />
 * </IconWashButton>
 * ```
 */
export default function IconWashButton({ className, children, ...rest }: ComponentProps<typeof m.button>): ReactNode {
	// Hooks
	const canHover = useHoverCapable();
	const reduceMotion = Boolean(useReducedMotion());

	return (
		<m.button
			type="button"
			animate={{ opacity: 1, scale: 1 }}
			exit={reduceMotion ? undefined : { opacity: 0 }}
			transition={{ duration: reduceMotion ? 0 : 0.1 }}
			whileTap={reduceMotion ? undefined : { scale: 0.95 }}
			initial={reduceMotion ? false : { opacity: 0, scale: 0.92 }}
			whileHover={reduceMotion || !canHover ? undefined : { scale: 1.1 }}
			className={cn(
				"group inline-flex size-8 items-center justify-center rounded-full p-0 text-muted-foreground/60 transition-colors hover:cursor-pointer hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
				className,
			)}
			{...rest}
		>
			{children}
		</m.button>
	);
}
