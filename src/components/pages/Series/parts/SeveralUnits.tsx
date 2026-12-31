import { CheckIcon, CircleIcon, XIcon } from "@phosphor-icons/react";
import { gapsText } from "@/components/pages/Library/utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { Unit } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type SeveralUnitsProps = { page: SeriesPageModel; picked: ReadonlyArray<Unit>; onStop: () => void };

/** Runs of numbers that are named. The rest are only counted. */
const NAMED = 5;
const BUTTON =
	"inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-semibold transition-colors aria-disabled:cursor-default aria-disabled:opacity-45";

/**
 * In the place of the picked episode while several are picked: which ones, and marking all of them at once. It can be undone.
 *
 * @example
 * ```tsx
 * <SeveralUnits page={page} picked={picked} onStop={stop} />
 * ```
 */
export default function SeveralUnits({ page, picked, onStop }: SeveralUnitsProps): ReactNode {
	const { mode } = page.detail;

	// Hooks
	const t = useT();

	// Constants
	const numbers = picked.map(({ number }) => number).sort((a, b) => a - b);
	const kind = picked[0]?.kind ?? "episode";
	const marks = [
		{ watched: true, icon: CheckIcon, some: picked.some(({ state }) => state !== "watched" && state !== "upcoming") },
		{ watched: false, icon: CircleIcon, some: picked.some(({ state }) => state === "watched") },
	];

	return (
		<div className="flex min-h-19 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
			<div role="status" className="min-w-40 flex-1">
				<p className="text-[14.5px] font-semibold tabular-nums">{t("series.several.count", { mode, count: picked.length })}</p>
				<p className="mt-0.5 text-[13px] text-pretty text-muted-foreground tabular-nums">
					{picked.length === 0 ? t("series.several.hint") : gapsText({ gaps: numbers, counted: kind }, t, NAMED)}
				</p>
			</div>
			<div className="flex flex-wrap items-center gap-2">
				{marks.map(({ watched, icon: Glyph, some }) => (
					<button
						type="button"
						key={String(watched)}
						aria-disabled={!some}
						onClick={(): void => {
							if (!some) return;
							page.setSeveral(picked, watched);
							onStop();
						}}
						className={cn(FOCUS_RING, BUTTON, watched ? "bg-primary text-primary-foreground hover:bg-primary/90" : "bg-foreground/8 hover:bg-foreground/15")}
					>
						<Glyph aria-hidden weight="bold" className="size-4" />
						{t(watched ? "series.menu.watched" : "series.menu.unwatched", { mode })}
					</button>
				))}
				<button
					type="button"
					onClick={onStop}
					title={t("library.several.done")}
					aria-label={t("library.several.done")}
					className={cn(FOCUS_RING, "grid size-9 place-items-center rounded-full text-foreground/70 hover:bg-foreground/8 hover:text-foreground")}
				>
					<XIcon aria-hidden weight="bold" className="size-4" />
				</button>
			</div>
		</div>
	);
}
