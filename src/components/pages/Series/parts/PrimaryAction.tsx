import { BookOpenIcon, CheckCircleIcon, DownloadSimpleIcon, FolderOpenIcon, PlayIcon, SpinnerGapIcon, WaveformIcon } from "@phosphor-icons/react";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import GoOnButton from "@/components/pages/Library/parts/GoOnButton.tsx";
import { unitName } from "@/components/pages/Library/utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { clockText } from "@/components/session/utils/players.ts";
import usePlay from "@/components/session/utils/usePlay.ts";
import useRead from "@/components/session/utils/useRead.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { bookOf, leftAt, targetOf } from "../utils/play.ts";
import useUnitFraction from "../utils/useUnitFraction.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { PILL, PRIMARY } from "./card.ts";
import { Link } from "react-router";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";
import type { Unit } from "@/api/Library/index.ts";

type Size = string | false;

/** There is nothing left, or nothing yet. */
function CaughtUp({ page: { units, done }, size }: { page: SeriesPageModel; size: Size }): ReactNode {
	// Hooks
	const t = useT();

	if (units.length === 0 || done === 0) return null;
	return (
		<span className={cn("inline-flex h-11 items-center gap-2 text-[14.5px] font-semibold", size)}>
			<CheckCircleIcon aria-hidden weight="fill" className="size-5 text-primary" />
			{t(done + units.filter((unit) => unit.skipped).length >= units.length ? "series.primary.finished" : "series.primary.upToDate")}
		</span>
	);
}

/** The next one: watch or read it when it is here, and else get it. One button for all of them, so it keeps the focus. */
function UnitButton({ page, next, unit, size }: { page: SeriesPageModel; next: Unit; unit: string; size: Size }): ReactNode {
	// Hooks
	const t = useT();
	const play = usePlay();
	const read = useRead();
	const starting = usePlayerStore((state) => state.starting);
	const now = usePlayerStore((state) => (next.file ? (state.open.get(next.file.id) ?? null) : null));

	// Constants
	const { finding, getUnit, detail } = page;
	const { file } = next;
	const target = targetOf(detail, file, next);
	if (target && now) {
		return (
			<button type="button" onClick={(): void => play(target)} className={cn(FOCUS_RING, PILL, "tabular-nums", size)}>
				<WaveformIcon aria-hidden weight="bold" className="size-4.5 text-primary" />
				{t(now.state === "paused" ? "series.primary.paused" : "series.primary.playing", { unit })}
				{now.positionS !== null && ` · ${clockText(now.positionS)}`}
			</button>
		);
	}
	if (target) {
		const at = leftAt(next);
		const wait = starting === target.fileId;
		return (
			<button type="button" aria-disabled={wait} onClick={(): void => play(target)} className={cn(FOCUS_RING, PRIMARY, "tabular-nums", size)}>
				{wait ? (
					<SpinnerGapIcon aria-hidden weight="bold" className="size-4.5 motion-safe:animate-spin" />
				) : (
					<PlayIcon aria-hidden weight="fill" className="size-4.5" />
				)}
				{at === null ? t("player.watch", { unit }) : t("player.resume", { unit, at: clockText(at) })}
			</button>
		);
	}
	const book = bookOf(detail, file, next, t);
	if (book) {
		return (
			<button type="button" onClick={(): void => read(book)} className={cn(FOCUS_RING, PRIMARY, "tabular-nums", size)}>
				<BookOpenIcon aria-hidden weight="fill" className="size-4.5" />
				{t("reader.read", { unit })}
			</button>
		);
	}
	if (file && !file.missing) {
		return (
			<button type="button" onClick={(): void => void revealFiles(file.path, t("series.file.gone"))} className={cn(FOCUS_RING, PRIMARY, size)}>
				<FolderOpenIcon aria-hidden weight="bold" className="size-4.5" />
				{t("series.primary.show", { unit })}
			</button>
		);
	}
	const busy = finding === next.id;
	return (
		<button type="button" aria-disabled={busy} onClick={(): void => void getUnit(next)} className={cn(FOCUS_RING, PRIMARY, size)}>
			{busy ? (
				<SpinnerGapIcon aria-hidden weight="bold" className="size-4.5 motion-safe:animate-spin" />
			) : (
				<DownloadSimpleIcon aria-hidden weight="bold" className="size-4.5" />
			)}
			{t(busy ? "series.primary.finding" : "series.primary.get", { unit, mode: detail.mode })}
		</button>
	);
}

/**
 * Where to go on: watch the next episode from where it was left, read the next chapter, see how far its download is, or get it.
 *
 * @example
 * ```tsx
 * <PrimaryAction page={page} />
 * ```
 */
export default function PrimaryAction({ page, compact = false }: { page: SeriesPageModel; compact?: boolean }): ReactNode {
	// Hooks
	const t = useT();
	const fraction = useUnitFraction(page.next?.download ?? null);

	// Constants
	const { next } = page;
	const size = compact && "h-9 px-4 text-[13.5px]";

	if (page.between) return <GoOnButton item={page.between} className={cn(PRIMARY, "max-w-80", size)} />;
	if (!next) {
		return <CaughtUp page={page} size={size} />;
	}

	const unit = unitName(next, t);
	if (next.download) {
		return (
			<Link to={next.download.kind === "torrent" ? `/Downloads?t=${next.download.id}` : "/Downloads"} className={cn(FOCUS_RING, PILL, size)}>
				<DownloadSimpleIcon aria-hidden weight="bold" className="size-4" />
				{t("series.primary.coming", { unit, percent: Math.round(fraction * 100) })}
			</Link>
		);
	}
	return <UnitButton page={page} next={next} unit={unit} size={size} />;
}
