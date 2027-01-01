import SeriesPicks from "@/components/pages/Library/parts/SeriesPicks.tsx";
import { CheckSquareIcon, SquareIcon } from "@phosphor-icons/react";
import Fold from "@/components/pages/Search/parts/Fold.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { nameOf, unitsText } from "./addWords.ts";
import { useState, type ReactNode } from "react";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { AddGroup } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type AddGroupCardProps = {
	mode: Mode;
	group: AddGroup;
	/** What it goes to now: the guess, or what the user picked. */
	series: SeriesCard | null;
	ticked: boolean;
	busy: boolean;
	onToggle: () => void;
	onPick: (series: SeriesCard | null) => void;
};

const PILL = cn(
	FOCUS_RING,
	"h-8 shrink-0 rounded-full border border-border px-3.5 text-[13px] font-medium transition-colors hover:bg-foreground/6 disabled:opacity-45",
);

/** It goes in, or it stays out. */
function Tick({ on, busy, label, onToggle }: { on: boolean; busy: boolean; label: string; onToggle: () => void }): ReactNode {
	// Constants
	const Box = on ? CheckSquareIcon : SquareIcon;

	return (
		<button
			type="button"
			disabled={busy}
			onClick={onToggle}
			aria-pressed={on}
			aria-label={label}
			className={cn(FOCUS_RING, "-m-1.5 mt-3.5 grid size-8 shrink-0 place-items-center rounded-lg transition-colors hover:bg-foreground/6")}
		>
			<Box aria-hidden weight={on ? "fill" : "regular"} className={cn("size-5", on ? "text-primary" : "text-muted-foreground")} />
		</button>
	);
}

/** The cover, or a question while nobody knows what it is. */
function GroupCover({ series }: Pick<AddGroupCardProps, "series">): ReactNode {
	return series?.cover ? (
		<img
			alt=""
			decoding="async"
			src={series.cover}
			referrerPolicy="no-referrer"
			className="h-[68px] w-12 shrink-0 rounded-[10px] object-cover outline-1 -outline-offset-1 outline-foreground/10"
		/>
	) : (
		<span
			aria-hidden
			className="grid h-[68px] w-12 shrink-0 place-items-center rounded-[10px] border border-dashed border-foreground/25 text-[18px] text-muted-foreground"
		>
			?
		</span>
	);
}

/**
 * One series of a drop: what it is, what is in it, and another series when Enten is wrong.
 *
 * @example
 * ```tsx
 * <AddGroupCard mode="anime" group={group} series={group.guess} ticked busy={false} onToggle={toggle} onPick={pick} />
 * ```
 */
export default function AddGroupCard({ mode, group, series, ticked, busy, onToggle, onPick }: AddGroupCardProps): ReactNode {
	// State
	const [picking, setPicking] = useState<boolean>(false);

	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { inLibrary, title, files, units, bytes, candidates } = group;
	const name = series?.title ?? title;
	const had = inLibrary ? 0 : units.filter(({ have }) => have).length;
	const names = group.paths.slice(0, files).map(nameOf);
	const facts = [unitsText(units, { t, intl }), t("library.add.files", { count: files }), formatSizeBytes(bytes)].filter(Boolean);
	const others = candidates.filter((one) => !series || seriesKey(one.series) !== seriesKey(series));

	// Functions
	function choose(next: SeriesCard | null): void {
		onPick(next);
		setPicking(false);
	}

	return (
		<li data-add-group={title} className="border-b border-border/60 px-3 py-4 last:border-0">
			<div className="flex items-start gap-3">
				{!inLibrary && <Tick on={ticked} busy={busy} label={t("library.add.tick", { name })} onToggle={onToggle} />}
				<div className={cn("flex min-w-0 flex-1 items-start gap-3.5 transition-opacity", !ticked && !inLibrary && "opacity-55")}>
					<GroupCover series={series} />
					<div className="min-w-0 flex-1">
						<h3 className="text-[15px] leading-snug font-semibold text-pretty">{name}</h3>
						{!series && (
							<p className="mt-0.5 text-[13px] text-pretty text-foreground/85">{t(inLibrary ? "library.add.noSeriesHere" : "library.add.noSeries")}</p>
						)}
						<p className="mt-0.5 text-[13px] text-muted-foreground tabular-nums">{facts.join(" · ")}</p>
						{had > 0 && (
							<p className="mt-0.5 text-[13px] text-foreground/85 tabular-nums">{t("library.add.have", { count: had, all: String(had === units.length) })}</p>
						)}
						<p title={names.slice(0, 20).join("\n")} className="mt-1 flex gap-1.5 text-[12px] leading-relaxed text-muted-foreground">
							<span className="min-w-0 truncate">{names[0]}</span>
							{names.length > 1 && <span className="shrink-0">{t("library.unsorted.more", { count: names.length - 1 })}</span>}
						</p>
					</div>
				</div>
				<button type="button" data-add-pick disabled={busy} aria-expanded={picking} onClick={(): void => setPicking(!picking)} className={PILL}>
					{t(picking ? "library.add.keep" : series ? "library.add.another" : "library.unsorted.pick")}
				</button>
			</div>
			<Fold open={picking}>
				<div className={cn("pt-1 pb-1", !inLibrary && "pl-8")}>
					<SeriesPicks mode={mode} title={title} candidates={others} busy={busy} onPick={choose} />
					{series && !inLibrary && (
						<button
							type="button"
							data-add-without
							onClick={(): void => choose(null)}
							className={cn(
								FOCUS_RING,
								"mt-3 rounded-sm text-[13px] font-medium underline decoration-foreground/40 underline-offset-4 hover:decoration-primary",
							)}
						>
							{t("library.add.without")}
						</button>
					)}
				</div>
			</Fold>
		</li>
	);
}
