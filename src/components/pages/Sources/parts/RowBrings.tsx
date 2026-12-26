import { READING_TONE } from "../utils/index.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { RowReading } from "../utils/rowReading.ts";
import type { ReactNode } from "react";

/**
 * What a source brings that the others do not, in one quiet line; amber when that is nothing.
 *
 * @example
 * ```tsx
 * <RowBrings brings={reading.brings} className="mt-1" />
 * ```
 */
export default function RowBrings({ brings, className }: { brings: RowReading["brings"]; className?: string }): ReactNode {
	if (!brings) return null;
	return (
		<span
			data-test="row-brings"
			title={brings.text}
			className={cn("block truncate text-[13px] leading-snug tabular-nums", brings.nothing ? READING_TONE.slow : "text-foreground/65", className)}
		>
			{brings.text}
		</span>
	);
}
