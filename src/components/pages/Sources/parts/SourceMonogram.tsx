import { cn } from "@/utils/functions/helpers.ts";

import type { SourceTone } from "../utils/index.ts";
import type { ReactNode } from "react";

type SourceMonogramProps = {
	label: string;
	tone: SourceTone;
};

const RING: Record<SourceTone, string> = {
	ok: "ring-emerald-500/35",
	slow: "ring-amber-500/40",
	failing: "ring-red-500/40",
	off: "ring-border",
};

/**
 * Two-letter tile beside an installed source name (RC-13).
 */
export default function SourceMonogram({ label, tone }: SourceMonogramProps): ReactNode {
	return (
		<span
			aria-hidden
			className={cn(
				"grid size-10 shrink-0 place-items-center rounded-[12px] bg-foreground/[0.06] font-heading text-[13px] font-bold tracking-wide text-foreground/90 ring-1",
				RING[tone],
			)}
		>
			{label}
		</span>
	);
}
