import { BookOpenIcon, DownloadSimpleIcon, PlayIcon, SpinnerGapIcon, WaveformIcon } from "@phosphor-icons/react";
import { usePlayerStore, type PlayTarget } from "@/stores/playerStore.ts";
import usePlay from "@/components/session/utils/usePlay.ts";
import useRead from "@/components/session/utils/useRead.ts";
import { bookOf, targetOf } from "../utils/play.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { unitLabel } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { Unit } from "@/api/Library/index.ts";
import type { ReactNode } from "react";
import type { ReadTarget } from "@/stores/readerStore.ts";

type UnitActionProps = {
	page: SeriesPageModel;
	unit: Unit;
	tabIndex?: number;
	/** Over artwork: round, and on a ground of its own. */
	onArt?: boolean;
};

const ROUND =
	"pointer-events-auto grid size-9 place-items-center rounded-full shadow-md transition-[background-color,scale] hover:scale-108 motion-reduce:transition-none";
const PILL = "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-semibold transition-colors motion-reduce:transition-none";

const shapeOf = (onArt: boolean): string => cn(FOCUS_RING, onArt ? ROUND : PILL);

type OpenUnitProps = Pick<UnitActionProps, "unit" | "tabIndex"> & { target: PlayTarget | null; book: ReadTarget | null; onArt: boolean };

/** *Watch* or *Read*. */
function OpenUnit({ unit, target, book, tabIndex, onArt }: OpenUnitProps): ReactNode {
	// Hooks
	const t = useT();
	const play = usePlay();
	const read = useRead();
	const on = usePlayerStore((state) => unit.file !== null && state.open.has(unit.file.id));

	// Constants
	const label = unitLabel(unit, t);
	const text = book ? t("reader.read", { unit: label }) : t(on ? "series.primary.playing" : "player.watch", { unit: label });
	const Glyph = book ? BookOpenIcon : on ? WaveformIcon : PlayIcon;

	return (
		<button
			type="button"
			title={text}
			aria-label={text}
			tabIndex={tabIndex}
			onClick={(): void => {
				if (target) play(target);
				else if (book) read(book);
			}}
			className={cn(
				shapeOf(onArt),
				on ? "bg-primary text-primary-foreground" : onArt ? "bg-white/92 text-black hover:bg-white" : "bg-foreground/8 hover:bg-foreground/15",
			)}
		>
			<Glyph aria-hidden weight={on ? "bold" : "fill"} className="size-4" />
			{!onArt && t(book ? "reader.action" : "series.menu.watch")}
		</button>
	);
}

/** *Get*, for one that is not here. */
function GetUnit({ page, unit, tabIndex, onArt }: Omit<UnitActionProps, "onArt"> & { onArt: boolean }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { finding, getUnit } = page;
	const busy = finding === unit.id;
	const text = t(busy ? "series.primary.finding" : "series.get.unit", { unit: unitLabel(unit, t) });

	return (
		<button
			type="button"
			title={text}
			aria-label={text}
			tabIndex={tabIndex}
			aria-disabled={busy}
			onClick={(): void => void getUnit(unit)}
			className={cn(shapeOf(onArt), onArt ? "bg-black/60 text-white hover:bg-white hover:text-black" : "bg-foreground/8 hover:bg-foreground/15")}
		>
			{busy ? (
				<SpinnerGapIcon aria-hidden weight="bold" className="size-4 motion-safe:animate-spin" />
			) : (
				<DownloadSimpleIcon aria-hidden weight="bold" className="size-4" />
			)}
			{!onArt && t("search.row.get")}
		</button>
	);
}

/**
 * What can be done with an episode or chapter at once: *Watch* or *Read* when it is here, *Get* when it is not. Nothing when neither goes.
 *
 * @example
 * ```tsx
 * <UnitAction page={page} unit={unit} onArt />
 * ```
 */
export default function UnitAction({ page, unit, tabIndex, onArt = false }: UnitActionProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { detail, releasesState } = page;
	const target = targetOf(detail, unit.file, unit);
	const book = bookOf(detail, unit.file, unit, t);

	if (target || book) return <OpenUnit unit={unit} target={target} book={book} tabIndex={tabIndex} onArt={onArt} />;
	if (unit.state !== "missing" || releasesState === "off") return null;
	return <GetUnit page={page} unit={unit} tabIndex={tabIndex} onArt={onArt} />;
}
