import useUnitFraction from "../utils/useUnitFraction.ts";
import { cn } from "@/utils/functions/helpers.ts";
import useStill from "../utils/still.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { CSSProperties, ReactNode } from "react";
import type { Unit } from "@/api/Library/index.ts";

/** A picture that is not here is printed in dots. */
const DOTS: CSSProperties = {
	maskImage: "radial-gradient(circle at center, black 34%, transparent 46%)",
	maskSize: "5px 5px",
};

/**
 * The picture of an episode or chapter. What is not on this computer is printed in dots; a download fills it in from the left as it comes. It
 * fills its parent, which has the group `ep` for the pointer.
 *
 * @example
 * ```tsx
 * <span className="group/ep relative isolate aspect-video overflow-hidden"><UnitPicture page={page} unit={unit} /></span>
 * ```
 */
export default function UnitPicture({ page, unit, className }: { page: SeriesPageModel; unit: Unit; className?: string }): ReactNode {
	// Hooks
	const coming = useUnitFraction(unit.download);
	const { picture, hidden } = useStill(page.detail.series, unit, page.shield.hides("picture", page.asSpoiler(unit)));

	// Constants
	const { state, file, skipped } = unit;
	const here = file !== null && !file.missing;
	// Watched and gone is no gap: it stays whole, only quieter.
	const printed = here || state === "watched" ? 1 : state === "downloading" ? coming : 0;

	return (
		<span aria-hidden className={cn("absolute -inset-2 -z-10", hidden && "blur-lg", className)}>
			<span
				style={{ ...picture, ...DOTS }}
				className={cn("absolute inset-0 transition-opacity duration-300", printed < 1 ? "opacity-70 group-hover/ep:opacity-100" : "opacity-0")}
			/>
			<span
				style={{ ...picture, clipPath: `inset(0 ${String(Math.round((1 - printed) * 1000) / 10)}% 0 0)` }}
				className={cn(
					"absolute inset-0 transition-[clip-path,opacity,filter] duration-500 ease-out motion-reduce:transition-none",
					skipped && "opacity-45 group-hover/ep:opacity-100",
					state === "watched" && "opacity-65 saturate-50 group-hover/ep:opacity-100 group-hover/ep:saturate-100",
				)}
			/>
		</span>
	);
}
