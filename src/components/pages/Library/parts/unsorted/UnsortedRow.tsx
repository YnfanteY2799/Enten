import { ArrowRightIcon, CaretDownIcon, CheckSquareIcon, ProhibitIcon, SquareIcon } from "@phosphor-icons/react";
import { bytesOf, calledOf, folderOf, guessOf, unitsOf, type UnsortedGroup } from "../../utils/unsorted.ts";
import { unitsText } from "@/components/session/parts/add/addWords.ts";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import Fold from "@/components/pages/Search/parts/Fold.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { m, useReducedMotion } from "motion/react";
import UnsortedFiles from "./UnsortedFiles.tsx";
import ShelfPicture from "../ShelfPicture.tsx";
import SeriesPicks from "../SeriesPicks.tsx";
import { memo, type ReactNode } from "react";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

type UnsortedRowProps = {
	mode: Mode;
	group: UnsortedGroup;
	ticked: boolean;
	/** Its files and the other series show. */
	open: boolean;
	/** Its pick is being saved. */
	busy: boolean;
	onTick: (group: UnsortedGroup) => void;
	onOpen: (group: UnsortedGroup) => void;
	onPick: (group: UnsortedGroup, series: SeriesCard) => void;
	/** *Not a series*. */
	onLeave: (group: UnsortedGroup) => void;
};

const PILL = `${FOCUS_RING} inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-semibold whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-45`;
const LABEL = "mb-2 text-[13.5px] font-semibold";

/**
 * One name on the page of *Unsorted*: what the files say on the left, what Enten thinks it is on the right, and one press to agree. It opens to its files
 * and to every other series it could be.
 *
 * @example
 * ```tsx
 * <UnsortedRow mode="anime" group={group} ticked={false} open={false} busy={false} onTick={tick} onOpen={open} onPick={pick} onLeave={leave} />
 * ```
 */
function UnsortedRow({ mode, group, ticked, open, busy, onTick, onOpen, onPick, onLeave }: UnsortedRowProps): ReactNode {
	// Hooks
	const words = useIntl();
	const reduced = Boolean(useReducedMotion());

	// Constants
	const { t } = words;
	const { files, candidates } = group;
	const name = calledOf(group, t);
	const guess = guessOf(group);
	const first = candidates[0]?.series;
	const facts = [unitsText(unitsOf(group), words), t("library.add.files", { count: files.length }), formatSizeBytes(bytesOf([group]))].filter(Boolean);
	const folders = [...new Set(files.map(({ file }) => folderOf(file.path)))].filter(Boolean);
	const Box = ticked ? CheckSquareIcon : SquareIcon;

	// Functions
	function renderLeave(): ReactNode {
		return (
			<button
				type="button"
				data-leave
				disabled={busy}
				onClick={(): void => onLeave(group)}
				title={t("library.unsorted.left.hint")}
				aria-label={t("library.unsorted.leave.label", { name })}
				className={cn(PILL, "border border-border/70 font-medium hover:bg-foreground/6")}
			>
				<ProhibitIcon aria-hidden weight="bold" className="size-4" />
				{t("library.unsorted.leave")}
			</button>
		);
	}

	return (
		<m.li
			data-unsorted={group.title}
			aria-busy={busy}
			exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
			transition={{ duration: reduced ? 0 : 0.26, ease: MOTION_EASE_OUT }}
			className="@container list-none overflow-clip border-b border-border/60 [contain-intrinsic-size:auto_6.75rem] [content-visibility:auto] [overflow-clip-margin:4px] last:border-0"
		>
			<div className={cn("grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-3 py-4 transition-opacity", busy && "opacity-55")}>
				<button
					type="button"
					data-tick
					disabled={busy}
					aria-pressed={ticked}
					onClick={(): void => onTick(group)}
					aria-label={t("library.unsorted.tick", { name })}
					className={cn(
						FOCUS_RING,
						"grid size-9 shrink-0 place-items-center rounded-lg transition-colors hover:bg-foreground/6 @max-[54rem]:-mt-1.5 @max-[54rem]:self-start",
					)}
				>
					<Box aria-hidden weight={ticked ? "fill" : "regular"} className={cn("size-5.5", ticked ? "text-primary" : "text-muted-foreground")} />
				</button>
				<div className="flex min-w-0 items-center gap-5 @max-[54rem]:flex-col @max-[54rem]:items-stretch @max-[54rem]:gap-3">
					<div className="min-w-0 flex-1">
						<h3 className="line-clamp-2 text-[15.5px] leading-snug font-semibold text-pretty">{name}</h3>
						<p className="mt-0.5 text-[13px] text-muted-foreground tabular-nums">{facts.join(" · ")}</p>
						{folders.length > 0 && (
							<p title={folders.join("\n")} className="mt-0.5 flex gap-1.5 text-[13px] text-muted-foreground">
								<span className="truncate">{t("library.unsorted.in", { folder: folders[0] ?? "" })}</span>
								{folders.length > 1 && <span className="shrink-0">{t("library.unsorted.more", { count: folders.length - 1 })}</span>}
							</p>
						)}
					</div>
					<div className="flex w-[34rem] max-w-[62%] min-w-0 shrink-0 items-center gap-3.5 @max-[54rem]:w-full @max-[54rem]:max-w-none">
						<ArrowRightIcon aria-hidden weight="bold" className="size-4 shrink-0 text-muted-foreground @max-[54rem]:hidden" />
						{first ? (
							<ShelfPicture item={first} className="h-17 w-12 shrink-0 rounded-[10px]" />
						) : (
							<span
								aria-hidden
								className="grid h-17 w-12 shrink-0 place-items-center rounded-[10px] border border-dashed border-foreground/25 text-[18px] text-muted-foreground"
							>
								?
							</span>
						)}
						<div className="min-w-0 flex-1">
							<p className="line-clamp-2 text-[14.5px] leading-snug font-medium">{first?.title ?? t("library.unsorted.guess.none")}</p>
							<p className="mt-0.5 truncate text-[13px] text-muted-foreground tabular-nums">
								{first
									? [t(`library.unsorted.guess.${guess}`), first.year, first.format && t("library.format", { format: first.format })]
											.filter(Boolean)
											.join(" · ")
									: t("library.unsorted.guess.none.hint")}
							</p>
						</div>
						{first && (
							<button
								type="button"
								data-take
								disabled={busy}
								onClick={(): void => onPick(group, first)}
								aria-label={t("library.unsorted.take.label", { name, series: first.title })}
								className={cn(PILL, "bg-primary text-primary-foreground hover:bg-primary/90")}
							>
								{t(busy ? "library.unsorted.saving" : "library.unsorted.take")}
							</button>
						)}
						{/* Without a suggestion it is often no series at all, so it is in sight. */}
						{!first && renderLeave()}
						<button
							type="button"
							data-other
							disabled={busy}
							aria-expanded={open}
							onClick={(): void => onOpen(group)}
							aria-label={t("library.unsorted.other.label", { name })}
							className={cn(PILL, first ? "border border-border/70 hover:bg-foreground/6" : "bg-primary text-primary-foreground hover:bg-primary/90")}
						>
							{t(first ? "library.unsorted.other" : "library.unsorted.pick")}
							<CaretDownIcon
								aria-hidden
								weight="bold"
								className={cn("size-3.5 transition-transform duration-300 motion-reduce:transition-none", open && "rotate-180")}
							/>
						</button>
					</div>
				</div>
			</div>
			<Fold open={open}>
				<div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-8 gap-y-6 pb-6 pl-12 @max-[54rem]:grid-cols-1">
					<section>
						<h4 className={LABEL}>{t("library.unsorted.files")}</h4>
						<UnsortedFiles mode={mode} title={group.title} files={files} />
						{first && <div className="mt-4">{renderLeave()}</div>}
					</section>
					<section>
						<h4 className={LABEL}>{t(candidates.length > 1 ? "library.unsorted.others" : "library.unsorted.search.title")}</h4>
						{/* The first one has its button in the row already. */}
						<SeriesPicks
							mode={mode}
							title={group.title}
							start={first ? undefined : group.title}
							candidates={candidates.slice(1)}
							busy={busy}
							onPick={(series): void => onPick(group, series)}
						/>
					</section>
				</div>
			</Fold>
		</m.li>
	);
}

// Memoized: a tick changes one row, and there can be hundreds.
export default memo(UnsortedRow);
