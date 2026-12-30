import { BookOpenIcon, DownloadSimpleIcon, PlayIcon, SpinnerGapIcon, WaveformIcon } from "@phosphor-icons/react";
import usePlay from "@/components/session/utils/usePlay.ts";
import useRead from "@/components/session/utils/useRead.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { bookOf, targetOf } from "../utils/play.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { unitLabel } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { Unit } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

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
	const play = usePlay();
	const read = useRead();
	const on = usePlayerStore((state) => unit.file !== null && state.open.has(unit.file.id));

	// Constants
	const { detail, finding, getUnit, releasesState } = page;
	const label = unitLabel(unit, t);
	const target = targetOf(detail, unit.file, unit);
	const book = bookOf(detail, unit.file, unit, t);
	const shape = cn(FOCUS_RING, onArt ? ROUND : PILL);
	const icon = "size-4";

	if (target || book) {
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
					shape,
					on ? "bg-primary text-primary-foreground" : onArt ? "bg-white/92 text-black hover:bg-white" : "bg-foreground/8 hover:bg-foreground/15",
				)}
			>
				<Glyph aria-hidden weight={on ? "bold" : "fill"} className={icon} />
				{!onArt && t(book ? "reader.action" : "series.menu.watch")}
			</button>
		);
	}
	if (unit.state !== "missing" || releasesState === "off") return null;
	const busy = finding === unit.id;
	const text = t(busy ? "series.primary.finding" : "series.get.unit", { unit: label });
	return (
		<button
			type="button"
			title={text}
			aria-label={text}
			tabIndex={tabIndex}
			aria-disabled={busy}
			onClick={(): void => void getUnit(unit)}
			className={cn(shape, onArt ? "bg-black/60 text-white hover:bg-white hover:text-black" : "bg-foreground/8 hover:bg-foreground/15")}
		>
			{busy ? (
				<SpinnerGapIcon aria-hidden weight="bold" className={cn(icon, "motion-safe:animate-spin")} />
			) : (
				<DownloadSimpleIcon aria-hidden weight="bold" className={icon} />
			)}
			{!onArt && t("search.row.get")}
		</button>
	);
}
