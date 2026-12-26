import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

/**
 * One choice of the filter, with how many series have it.
 *
 * @example
 * ```tsx
 * <FilterChoice on label="Drama" count={5} onClick={toggle} />
 * ```
 */
export default function FilterChoice({ on, label, count, onClick }: { on: boolean; label: string; count: number; onClick: () => void }): ReactNode {
	return (
		<button
			type="button"
			aria-pressed={on}
			onClick={onClick}
			className={cn(
				FOCUS_RING,
				"inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors",
				on ? "bg-foreground text-background" : "bg-foreground/7 text-foreground hover:bg-foreground/12",
			)}
		>
			{label}
			<span className="text-[12px] tabular-nums opacity-75">{count}</span>
		</button>
	);
}
