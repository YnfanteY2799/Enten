import { isTicked, type TidySeries } from "../../utils/useTidy.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { memo, useState, type ReactNode } from "react";
import TidyRow from "./TidyRow.tsx";

import type { TidyFile } from "@/api/Library/index.ts";

type TidyGroupProps = {
	series: TidySeries;
	/** The lines whose tick is not the one they came with. */
	flipped: ReadonlySet<number>;
	busy: boolean;
	/** The only series there is: all of it shows at once. */
	alone: boolean;
	onTick: (files: ReadonlyArray<TidyFile>, on: boolean) => void;
};

/** As many lines of a series show before its press, so a whole library can be looked over. */
const FIRST = 4;
const LINK = `${FOCUS_RING} shrink-0 rounded-sm px-1 text-[13px] font-medium underline decoration-foreground/40 underline-offset-4 hover:decoration-primary disabled:opacity-45`;

/**
 * A series in the list of *Tidy names*, with a press for all of its lines.
 *
 * @example
 * ```tsx
 * <TidyGroup series={series} flipped={flipped} busy={busy} alone={false} onTick={tick} />
 * ```
 */
function TidyGroup({ series: { seriesId, title, files }, flipped, busy, alone, onTick }: TidyGroupProps): ReactNode {
	// State
	const [open, setOpen] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Constants
	const can = files.filter(({ locked }) => locked === null);
	const ticked = can.filter((file) => isTicked(file, flipped));
	const all = ticked.length === can.length;
	const sum = (some: ReadonlyArray<TidyFile>): number => some.reduce((total, { count }) => total + count, 0);
	const whole = alone || open || files.length <= FIRST + 1;

	return (
		<section
			aria-label={title}
			data-tidy-series={seriesId}
			className="border-b border-border/60 py-4 [contain-intrinsic-size:auto_16rem] [content-visibility:auto] last:border-0"
		>
			<div className="flex items-baseline gap-3 px-3">
				<h3 className="min-w-0 truncate text-[15px] font-semibold">{title}</h3>
				<p className="mr-auto shrink-0 text-[13px] text-muted-foreground tabular-nums">
					{t("library.tidy.ticked", { ticked: sum(ticked), count: sum(files) })}
				</p>
				{can.length > 1 && (
					<button
						type="button"
						data-tick-all
						disabled={busy}
						className={LINK}
						onClick={(): void => onTick(files, !all)}
						aria-label={t(all ? "library.tidy.none.label" : "library.tidy.all.label", { name: title })}
					>
						{t(all ? "library.tidy.none" : "library.tidy.all")}
					</button>
				)}
			</div>
			<ul className="m-0 mt-1.5 list-none p-0">
				{(whole ? files : files.slice(0, FIRST)).map((file) => {
					const on = isTicked(file, flipped);
					return <TidyRow file={file} ticked={on} disabled={busy} key={file.fileId} onToggle={(): void => onTick([file], !on)} />;
				})}
			</ul>
			{!whole && (
				<button type="button" data-tidy-more className={`${LINK} mt-1 ml-10`} onClick={(): void => setOpen(true)}>
					{t("library.tidy.more", { count: files.length - FIRST })}
				</button>
			)}
		</section>
	);
}

// Memoized: a press ticks a line of one series, and a library can have thousands.
export default memo(TidyGroup);
