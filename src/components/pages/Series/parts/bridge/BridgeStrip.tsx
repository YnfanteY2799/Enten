import { BookOpenIcon, FilmSlateIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import useBridge, { chapterAfter } from "../../utils/useBridge.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { SeriesPageModel } from "../../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

const SMALL = cn(
	FOCUS_RING,
	"inline-flex h-8 shrink-0 items-center rounded-full bg-foreground/8 px-3.5 text-[13px] font-semibold tabular-nums transition-colors hover:bg-foreground/14 aria-disabled:opacity-50",
);

/**
 * Once the anime is over: at which chapter its manga goes on. On the page of the manga: how much of it the anime told (F53). Before that it says
 * nothing: where an anime ends is no news in the middle of it.
 *
 * @example
 * ```tsx
 * <BridgeStrip page={page} />
 * ```
 */
export default function BridgeStrip({ page }: { page: SeriesPageModel }): ReactNode {
	const { mode, counted } = page.detail;

	// Hooks
	const t = useT();
	const [, patchParams] = useUrlParams();
	const { crossing, busy, cross } = useBridge(page);

	if (!crossing) return null;

	// Constants
	const { kind, link, other } = crossing;
	const covered = link?.coveredThrough ?? 0;
	const chapter = link ? chapterAfter(link) : 1;
	const upto = page.units.find((unit) => unit.kind === "chapter" && unit.number === covered);
	const Glyph = mode === "anime" ? BookOpenIcon : FilmSlateIcon;

	// Functions
	function edit(): void {
		patchParams({ bridge: seriesKey(other.series) });
	}

	return (
		<div data-series-bridge={kind} className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[16px] bg-primary/8 px-4 py-2.5">
			<Glyph aria-hidden weight="duotone" className="size-5 shrink-0 text-primary" />
			<p className="min-w-0 flex-1 basis-60 text-[14px] tabular-nums">{t(`series.bridge.${kind}`, { n: kind === "resume" ? chapter : covered })}</p>
			<div className="flex flex-wrap items-center gap-2">
				{kind === "resume" && (
					<button type="button" aria-disabled={busy} onClick={(): void => void cross(crossing, chapter)} className={SMALL}>
						{t("series.bridge.goOn", { n: chapter })}
					</button>
				)}
				{kind === "caughtUp" && (
					<button type="button" aria-disabled={busy} onClick={(): void => void cross(crossing)} className={SMALL}>
						{t("series.bridge.watch")}
					</button>
				)}
				{kind === "behind" && counted === "chapter" && (
					<button type="button" onClick={(): void => (upto ? page.markUpto(upto) : page.setDone(covered))} className={SMALL}>
						{t("series.bridge.count", { n: covered })}
					</button>
				)}
				{kind === "ask" && (
					<button type="button" aria-disabled={busy} onClick={(): void => void cross(crossing)} className={SMALL}>
						{t("series.bridge.open")}
					</button>
				)}
				{kind === "ask" ? (
					<button type="button" onClick={edit} className={SMALL}>
						{t("series.bridge.say")}
					</button>
				) : (
					<button
						type="button"
						onClick={edit}
						title={t("series.bridge.change")}
						aria-label={t("series.bridge.change")}
						className={cn(FOCUS_RING, "grid size-8 shrink-0 place-items-center rounded-full text-foreground/65 hover:bg-foreground/8 hover:text-foreground")}
					>
						<PencilSimpleIcon aria-hidden weight="bold" className="size-4" />
					</button>
				)}
			</div>
		</div>
	);
}
