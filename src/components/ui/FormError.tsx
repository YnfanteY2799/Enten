import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type FormErrorProps = {
	/** Nothing renders while this is empty, so callers pass the error state as it is. */
	children: ReactNode;
	className?: string;
};

/**
 * Inline error line, announced to screen readers when it appears.
 *
 * @example
 * ```tsx
 * <FormError>{error}</FormError>
 * ```
 */
export default function FormError({ children, className }: FormErrorProps): ReactNode {
	if (!children) return null;

	return (
		<p role="alert" className={cn("text-[12.5px] text-destructive", className)}>
			{children}
		</p>
	);
}
