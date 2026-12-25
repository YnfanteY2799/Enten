import type { ReactNode } from "react";

/**
 * One key of a keyboard hint, drawn as a small keycap.
 *
 * @example
 * ```tsx
 * <Key>J</Key>
 * ```
 */
export default function Key({ children }: { children: ReactNode }): ReactNode {
	return (
		<kbd className="inline-grid min-w-5 place-items-center rounded-[5px] border border-border bg-card px-1 py-px font-sans text-[10.5px] font-medium text-foreground/80">
			{children}
		</kbd>
	);
}
