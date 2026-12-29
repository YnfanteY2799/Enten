import { extraBytes, markedOf, type DuplicateSeries, type Marks } from "../../utils/duplicates.ts";
import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { memo, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { unitName } from "../../utils/words.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import DuplicateRow from "./DuplicateRow.tsx";

import type { Duplicate } from "@/api/Library/index.ts";

type DuplicateGroupProps = {
	series: DuplicateSeries;
	marks: Marks;
	/** A favorite: nothing of it is marked by itself. */
	spared: boolean;
	busy: boolean;
	onToggle: (unit: Duplicate, fileId: number) => void;
	/** Marks what Enten would have marked, were it not a favorite. */
	onMarkOthers: (units: ReadonlyArray<Duplicate>) => void;
	/** *Keep both*, or offer them again. */
	onKeep: (unit: Duplicate, keep: boolean) => Promise<void>;
};

const LINK = `${FOCUS_RING} rounded-sm text-left text-[13px] font-medium underline decoration-foreground/40 underline-offset-4 hover:decoration-primary disabled:opacity-60`;

/**
 * A series in *Duplicates*: each episode with its files, the best one first.
 *
 * @example
 * ```tsx
 * <DuplicateGroup series={series} marks={marks} spared={false} busy={busy} onToggle={toggle} onMarkOthers={markOthers} onKeep={keep} />
 * ```
 */
function DuplicateGroup({ series: { item, units }, marks, spared, busy, onToggle, onMarkOthers, onKeep }: DuplicateGroupProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { title, seriesId } = item;
	const extra = extraBytes(units);

	return (
		<section
			aria-label={title}
			data-duplicate-series={seriesId}
			className="border-b border-border/60 py-4 [contain-intrinsic-size:auto_20rem] [content-visibility:auto] last:border-0"
		>
			<div className="flex items-center gap-3 px-1">
				<ShelfPicture item={item} className="h-15 w-10 shrink-0 rounded-[7px]" />
				<div className="min-w-0">
					<h3 className="truncate text-[15px] font-semibold">{title}</h3>
					<p className="text-[13px] text-muted-foreground tabular-nums">
						{extra > 0 ? t("library.duplicates.line", { size: formatSizeBytes(extra) }) : t("library.duplicates.allKept")}
					</p>
					{spared && extra > 0 && (
						<p className="text-[13px] text-foreground/80">
							{t("library.duplicates.favorite")}{" "}
							<button
								type="button"
								data-mark-others
								disabled={busy}
								onClick={(): void => onMarkOthers(units)}
								aria-label={t("library.duplicates.markOthers.label", { name: title })}
								className={LINK}
							>
								{t("library.duplicates.markOthers")}
							</button>
						</p>
					)}
				</div>
			</div>
			<ul className="m-0 mt-2 list-none p-0">
				{units.map((unit) => {
					const { unitId, files, keepBoth, within } = unit;
					// The volume is one more.
					const count = files.length + (within === null ? 0 : 1);
					const name = unitName(unit, t);
					const marked = markedOf(unit, marks, spared);
					return (
						<li key={unitId} data-duplicate={unitId} className="flex items-start gap-2 py-1.5 max-sm:flex-col max-sm:gap-0">
							<div className="flex w-26 shrink-0 flex-col items-start gap-0.5 px-1 pt-2 max-sm:w-full max-sm:flex-row max-sm:items-baseline max-sm:gap-3">
								<b className="font-heading text-[15px] tabular-nums">{name}</b>
								{within !== null && (
									<span className="text-[12.5px] text-pretty text-muted-foreground tabular-nums">{t("library.duplicates.within", { volume: within })}</span>
								)}
								<button
									type="button"
									disabled={busy}
									data-keep-both={keepBoth}
									onClick={(): void => void onKeep(unit, !keepBoth)}
									aria-label={t(keepBoth ? "library.duplicates.again.label" : "library.duplicates.keep.label", {
										count,
										unit: name,
										name: title,
									})}
									className={LINK}
								>
									{t(keepBoth ? "library.duplicates.again" : "library.duplicates.keep", { count })}
								</button>
							</div>
							<ul className="m-0 min-w-0 flex-1 list-none p-0 max-sm:w-full">
								{files.map((file) => (
									<DuplicateRow
										file={file}
										unit={name}
										key={file.id}
										disabled={busy || keepBoth}
										marked={marked.has(file.id)}
										onToggle={(): void => onToggle(unit, file.id)}
									/>
								))}
							</ul>
						</li>
					);
				})}
			</ul>
		</section>
	);
}

// Memoized: a press marks a file of one series, and there can be hundreds.
export default memo(DuplicateGroup);
