import { PlayIcon, WaveformIcon } from "@phosphor-icons/react";
import { RightClickMenu } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import usePlay from "@/components/session/utils/usePlay.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { scatter } from "@/components/ui/dither/dither.ts";
import { targetOf } from "../utils/play.ts";
import { unitFacts, unitLabel } from "../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import UnitBadge from "./UnitBadge.tsx";
import UnitMenu from "./UnitMenu.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile, Unit } from "@/api/Library/index.ts";
import type { CSSProperties, ReactNode } from "react";

type EpisodeGridProps = {
	page: SeriesPageModel;
	units: ReadonlyArray<Unit>;
	label: string;
	onShare: (file: LibraryFile) => void;
};

/** A piece of the key art, another one for each episode. AniList has no stills. */
function still(art: string | null, wide: boolean, number: number): CSSProperties | undefined {
	if (!art) return undefined;
	const x = Math.round(scatter(number * 7 + 3) * 100);
	const y = Math.round(20 + scatter(number * 13 + 5) * 60);
	return { backgroundImage: `url("${encodeURI(art)}")`, backgroundPosition: `${String(x)}% ${String(y)}%`, backgroundSize: wide ? "auto 150%" : "130% auto" };
}

/**
 * Episodes as stills, each with its number and where it stands. Choosing one points the release picker at it; the round button on one
 * that is here opens it in the player. One tab stop, then the arrows.
 *
 * @example
 * ```tsx
 * <EpisodeGrid page={page} units={shown} label="Episodes" onShare={setSharing} />
 * ```
 */
export default function EpisodeGrid({ page, units, label, onShare }: EpisodeGridProps): ReactNode {
	// Hooks
	const words = useIntl();
	const play = usePlay();
	const keys = useShelfKeys(units.length);
	const open = usePlayerStore((state) => state.open);

	// Constants
	const { t } = words;
	const { detail, selected, select } = page;
	const { series, mode } = detail;
	const art = series.banner ?? series.cover;

	return (
		<ul
			ref={keys.ref}
			aria-label={label}
			onKeyDown={keys.onKeyDown}
			className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-x-4 gap-y-5 p-0"
		>
			{units.map((unit, index) => {
				const { id, state, number, title, progress } = unit;
				const current = selected?.id === id;
				const name = title ?? unitLabel(unit, t);
				const facts = unitFacts(unit, words);
				const target = targetOf(detail, unit.file, unit);
				const on = target !== null && open.has(target.fileId);
				const Glyph = on ? WaveformIcon : PlayIcon;
				const dim = state === "missing" || state === "upcoming";
				return (
					<RightClickMenu key={id} row={<li className="relative min-w-0" />} items={<UnitMenu page={page} unit={unit} onShare={onShare} />}>
						<button
							type="button"
							data-shelf-link
							aria-pressed={current}
							tabIndex={index === keys.stop ? 0 : -1}
							onFocus={(): void => keys.onStop(index)}
							onClick={(): void => select(unit, true)}
							className="group/ep block w-full rounded-[18px] text-left outline-none"
						>
							<span
								style={{ backgroundColor: series.coverColor ? `color-mix(in oklab, ${series.coverColor} 40%, black)` : undefined }}
								className={cn(
									"relative isolate block aspect-video overflow-hidden rounded-[18px] bg-black ring-1 ring-foreground/10 transition-shadow",
									"group-focus-visible/ep:outline-offset-[var(--enten-focus-offset)] group-focus-visible/ep:outline-[length:var(--enten-focus-width)] group-focus-visible/ep:outline-sidebar-ring group-focus-visible/ep:outline-solid",
									current && "ring-[3px] ring-primary",
								)}
							>
								<span
									aria-hidden
									style={still(art, series.banner !== null, number)}
									className={cn(
										"absolute inset-0 -z-10 transition-[scale,opacity] duration-300 ease-out group-hover/ep:scale-105 group-focus-visible/ep:scale-105 motion-reduce:transition-none",
										dim ? "opacity-45 group-hover/ep:opacity-75" : state === "watched" ? "opacity-70" : "opacity-100",
									)}
								/>
								<span aria-hidden className="absolute inset-0 -z-10 bg-linear-to-t from-black/75 via-black/10 via-60% to-transparent" />
								<span className="absolute top-2 right-2">
									<UnitBadge onArt unit={unit} mode={mode} />
								</span>
								<span aria-hidden className="absolute bottom-1.5 left-3 font-heading text-[25px] leading-none font-bold text-white tabular-nums">
									{number}
								</span>
								{progress && progress.fraction > 0 && !progress.completed && (
									<span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
										<span className="block size-full origin-left bg-primary" style={{ transform: `scaleX(${String(progress.fraction)})` }} />
									</span>
								)}
							</span>
							<span title={name} className="mt-2 block truncate px-0.5 text-[14px] font-semibold">
								{title && <span className="sr-only">{unitLabel(unit, t)}: </span>}
								{name}
							</span>
							{facts && <span className="block truncate px-0.5 text-[12.5px] text-muted-foreground tabular-nums">{facts}</span>}
						</button>
						{target && (
							<span className="pointer-events-none absolute inset-x-0 top-0 block aspect-video">
								<button
									type="button"
									onClick={(): void => play(target)}
									tabIndex={index === keys.stop ? 0 : -1}
									title={t(on ? "series.primary.playing" : "player.watch", { unit: unitLabel(unit, t) })}
									aria-label={t(on ? "series.primary.playing" : "player.watch", { unit: unitLabel(unit, t) })}
									className={cn(
										FOCUS_RING,
										"pointer-events-auto absolute right-2.5 bottom-2.5 grid size-9 place-items-center rounded-full bg-white/90 text-black shadow-md transition-colors hover:bg-white",
										on && "bg-primary text-primary-foreground hover:bg-primary",
									)}
								>
									<Glyph aria-hidden weight={on ? "bold" : "fill"} className="size-4" />
								</button>
							</span>
						)}
					</RightClickMenu>
				);
			})}
		</ul>
	);
}
