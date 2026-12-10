import { cn } from "@/utils/functions/helpers.ts";

import type { SourceTone } from "../utils/index.ts";
import type { ReactNode } from "react";

const DOT_CLASS: Record<SourceTone, string> = {
	ok: "bg-emerald-600",
	slow: "bg-amber-500",
	failing: "bg-red-500",
	off: "bg-foreground/30",
};

/**
 * The little status dot beside a source name.
 *
 * Trap: colour alone says nothing to a screen reader. Put the tone in text beside it (`sr-only` is enough).
 *
 * @example
 * ```tsx
 * <HealthDot tone={sourceTone(source)} />
 * ```
 */
export default function HealthDot({ tone }: { tone: SourceTone }): ReactNode {
	return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", DOT_CLASS[tone])} />;
}
