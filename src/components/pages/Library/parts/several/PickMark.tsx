import { CheckIcon } from "@phosphor-icons/react";
import { useReducedMotion, m } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

/**
 * What *Select* draws on a card (F71): a round that fills with a check, and a wash behind a card that is picked. The card says it to screen readers.
 *
 * @example
 * ```tsx
 * <PickMark on={picked} row={false} />
 * ```
 */
export default function PickMark({ on, row }: { on: boolean; row: boolean }): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());

	return (
		<>
			{on && (
				<span
					aria-hidden
					className={cn("absolute -z-10 bg-primary/14 ring-2 ring-primary", row ? "inset-x-0 inset-y-1 rounded-[14px]" : "-inset-1.5 rounded-[20px]")}
				/>
			)}
			<span
				aria-hidden
				data-pick-mark={on}
				className={cn(
					"pointer-events-none absolute z-10 grid size-7 place-items-center rounded-full border-2 transition-colors",
					row ? "top-1/2 left-2 -translate-y-1/2" : "top-2 left-2 shadow-md",
					on ? "border-primary bg-primary text-primary-foreground" : row ? "border-foreground/35" : "border-white/90 bg-black/45",
				)}
			>
				{on && (
					<m.span initial={reduce ? false : { scale: 0.3 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 560, damping: 18 }}>
						<CheckIcon weight="bold" className="size-4" />
					</m.span>
				)}
			</span>
		</>
	);
}
