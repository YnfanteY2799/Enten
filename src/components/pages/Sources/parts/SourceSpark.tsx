import { cn } from "@/utils/functions/helpers.ts";

import type { SourceTone, SparkBar } from "../utils/index.ts";
import type { ReactNode } from "react";

type SourceSparkProps = {
	bars: ReadonlyArray<SparkBar>;
	tone: SourceTone;
};

const BAR_TONE: Record<SourceTone, string> = {
	ok: "bg-emerald-500/80",
	slow: "bg-amber-500/80",
	failing: "bg-red-500/70",
	off: "bg-foreground/25",
};

/**
 * Decorative 24-bar health spark (`aria-hidden`). Real history lands with `sources_health`.
 */
export default function SourceSpark({ bars, tone }: SourceSparkProps): ReactNode {
	return (
		<div aria-hidden className="flex h-8 items-end gap-px max-md:hidden">
			{bars.map((bar) => (
				<span
					key={bar.id}
					className={cn("w-0.75 rounded-[1px]", BAR_TONE[tone], bar.height < 0.12 && tone !== "ok" && "bg-red-500/50")}
					style={{ height: `${Math.round(bar.height * 100)}%` }}
				/>
			))}
		</div>
	);
}
