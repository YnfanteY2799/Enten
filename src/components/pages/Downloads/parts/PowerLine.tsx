import usePowerRule, { type PowerTone } from "../utils/usePowerRule.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

const DOT: Record<PowerTone, string> = {
	full: "bg-emerald-600 dark:bg-emerald-500",
	slow: "bg-sky-600 dark:bg-sky-400",
	paused: "bg-amber-600 dark:bg-amber-400",
};

/**
 * What decides the speed right now, as one sentence with a dot in its colour ({@link usePowerRule}).
 *
 * @example
 * ```tsx
 * <PowerLine />
 * ```
 */
export default function PowerLine(): ReactNode {
	// Hooks
	const { tone, sentence } = usePowerRule();

	return (
		<span role="status" className="inline-flex items-center gap-2 text-[13px] font-medium">
			<span aria-hidden className={cn("size-1.5 rounded-full", DOT[tone])} />
			{sentence}
		</span>
	);
}
