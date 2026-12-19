import { cn } from "@/utils/functions/helpers.ts";

import type { SourceTone } from "../utils/index.ts";
import type { ReactNode } from "react";

type SourceMonogramProps = {
	label: string;
	tone: SourceTone;
	/** Row default; `lg` for the per-source sheet header. */
	size?: "md" | "lg";
};

/** Filled tile: mode primary when healthy (RC-13 mock); amber / red / muted when not. */
const TILE: Record<SourceTone, string> = {
	ok: "bg-primary text-primary-foreground ring-primary/25",
	slow: "bg-amber-500 text-white ring-amber-500/35",
	failing: "bg-red-500/90 text-white ring-red-500/35",
	off: "bg-foreground/6 text-foreground/90 ring-border",
};

const SIZE: Record<NonNullable<SourceMonogramProps["size"]>, string> = {
	md: "size-10 rounded-[12px] text-[13px]",
	/** Matches sheet title + chips stack (~64px). */
	lg: "size-16 rounded-[16px] text-[18px]",
};

/**
 * Two-letter tile beside an installed source name (RC-13).
 */
export default function SourceMonogram({ label, tone, size = "md" }: SourceMonogramProps): ReactNode {
	return (
		<span
			aria-hidden
			className={cn("grid shrink-0 place-items-center font-heading font-bold tracking-wide ring-1", SIZE[size], TILE[tone])}
		>
			{label}
		</span>
	);
}
