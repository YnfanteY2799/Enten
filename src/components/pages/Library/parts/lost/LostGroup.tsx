import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { lostKind } from "../../utils/lost.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import LostRow from "./LostRow.tsx";
import { memo, type ReactNode } from "react";

import type { LostFile } from "@/api/Library/index.ts";
import type { LostSeries } from "../../utils/lost.ts";

type LostGroupProps = {
	series: LostSeries;
	/** The files that are not marked. */
	left: ReadonlySet<number>;
	busy: boolean;
	onMark: (files: ReadonlyArray<LostFile>, on: boolean) => void;
	/** *Get back* started what it could: the rest needs another release. */
	finds: boolean;
	/** Opens *Get missing* for the ones no torrent has. */
	onFind: (seriesId: number) => Promise<void>;
};

/**
 * A series in the list of lost files, with a press for all of them.
 *
 * @example
 * ```tsx
 * <LostGroup series={series} left={left} busy={busy} onMark={mark} finds={false} onFind={find} />
 * ```
 */
function LostGroup({ series: { item, files }, left, busy, onMark, finds, onFind }: LostGroupProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { title, seriesId } = item;
	const all = files.every(({ file }) => !left.has(file.id));
	const bytes = files.reduce((sum, { file }) => sum + file.bytes, 0);

	return (
		<section
			aria-label={title}
			data-lost-series={seriesId}
			className="border-b border-border/60 py-4 [contain-intrinsic-size:auto_16rem] [content-visibility:auto] last:border-0"
		>
			<div className="flex items-center gap-3 px-1">
				<ShelfPicture item={item} className="h-15 w-10 shrink-0 rounded-[7px]" />
				<div className="min-w-0 flex-1">
					<h3 className="truncate text-[15px] font-semibold">{title}</h3>
					<p className="text-[13px] text-muted-foreground tabular-nums">
						{t("library.lost.count", { count: files.length, kind: lostKind(files) })} · {formatSizeBytes(bytes)}
					</p>
				</div>
				{finds ? (
					<Button type="button" data-find disabled={busy} onClick={(): void => void onFind(seriesId)} className="h-9 shrink-0 rounded-full px-4 text-[13px]">
						{t("library.lost.find")}
					</Button>
				) : (
					files.length > 1 && (
						<button
							type="button"
							data-mark-all
							disabled={busy}
							onClick={(): void => onMark(files, !all)}
							aria-label={t(all ? "library.lost.none.label" : "library.lost.all.label", { name: title })}
							className={`${FOCUS_RING} shrink-0 rounded-sm px-1 text-[13px] font-medium underline decoration-foreground/40 underline-offset-4 hover:decoration-primary`}
						>
							{t(all ? "library.lost.none" : "library.lost.all")}
						</button>
					)
				)}
			</div>
			<ul className="m-0 mt-2 list-none p-0">
				{files.map((lost) => {
					const marked = !left.has(lost.file.id);
					return <LostRow lost={lost} marked={marked} disabled={busy} key={lost.file.id} onToggle={(): void => onMark([lost], !marked)} />;
				})}
			</ul>
		</section>
	);
}

// Memoized: a press marks a file of one series, and a folder that went away can have hundreds.
export default memo(LostGroup);
