import { MARK_TONE, runsOf, spanText } from "../../utils/marks.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { Unit, UnitMarker } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type MarkStripProps = {
	units: ReadonlyArray<Unit>;
	/** The others step back. */
	only?: UnitMarker | null;
	/** The number to go on with has a tick over it. */
	next?: number | null;
};

/**
 * The whole series as a line, one colour for each kind and as long as it lasts. Only for the eye: the numbers are said beside it.
 *
 * @example
 * ```tsx
 * <MarkStrip units={units} only="filler" next={27} />
 * ```
 */
export default function MarkStrip({ units, only = null, next = null }: MarkStripProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const at = next === null ? -1 : units.findIndex(({ number }) => number === next);

	return (
		<div aria-hidden className="relative pt-2">
			{at >= 0 && (
				<span
					style={{ left: `${String(((at + 0.5) / units.length) * 100)}%` }}
					className="absolute top-0 h-1.5 w-1 -translate-x-1/2 rounded-full bg-foreground transition-[left] duration-500 ease-out motion-reduce:transition-none"
				/>
			)}
			<div className="flex h-2.5 gap-px overflow-hidden rounded-full">
				{runsOf(units).map((run) => (
					<span
						key={run.units[0]?.id}
						style={{ flexGrow: run.units.length }}
						title={`${run.marker ? t("series.marks.kind", { kind: run.marker }) : t("series.marks.unknown")} · ${spanText(run)}`}
						className={cn(
							"min-w-0.5 basis-0 transition-[flex-grow,background-color,opacity] duration-400 ease-out motion-reduce:transition-none",
							run.marker ? MARK_TONE[run.marker].bar : "bg-foreground/12",
							only !== null && run.marker !== only && "opacity-25",
						)}
					/>
				))}
			</div>
		</div>
	);
}
