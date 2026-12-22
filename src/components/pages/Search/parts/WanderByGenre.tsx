import { seriesByGenreOptions, type GenreShelf, type SeriesCard } from "@/api/Search/index.ts";
import { cn, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";
import Fold from "./Fold.tsx";

import type { Mode } from "@/types/common.ts";

type WanderByGenreProps = {
	mode: Mode;
	/** Searches the sources for a series' name. */
	onPick: (query: string) => void;
};

/** Behind a tile with no art: the series' own colour, else a quiet ink. */
const FALLBACK_TINT = "#6b5a4e";

/** The name a torrent most likely carries: release groups name series in romaji. */
function searchName(series: SeriesCard): string {
	return series.titleRomaji ?? series.title;
}

/** The art behind a tile: the most popular series with a banner, else the first cover. */
function tileArt(shelf: GenreShelf): { image: string | null; tint: string } {
	const withBanner = shelf.series.find((series) => series.banner !== null);
	const lead = withBanner ?? shelf.series[0];
	return { image: withBanner?.banner ?? lead?.cover ?? null, tint: lead?.coverColor ?? FALLBACK_TINT };
}

function GenreTile({ shelf, open, panelId, onToggle }: { shelf: GenreShelf; open: boolean; panelId: string; onToggle: () => void }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { image, tint } = tileArt(shelf);

	return (
		<button
			type="button"
			aria-expanded={open}
			aria-controls={open ? panelId : undefined}
			onClick={onToggle}
			style={{ backgroundColor: tint }}
			className={cn(
				"group/tile relative isolate h-[88px] overflow-hidden rounded-[22px] text-left transition-[box-shadow,transform] duration-300",
				"focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none",
				"motion-safe:hover:-translate-y-0.5",
				open && "ring-2 ring-primary ring-offset-2 ring-offset-background",
			)}
		>
			{image !== null && (
				<img
					src={image}
					alt=""
					loading="lazy"
					decoding="async"
					className="absolute inset-y-0 right-0 -z-10 h-full w-3/4 object-cover object-[60%_30%] transition-transform duration-500 motion-safe:group-hover/tile:scale-105"
				/>
			)}
			{/* The genre's colour runs from the left over the art, so the name always sits on a solid ground. */}
			<span
				aria-hidden
				className="absolute inset-0 -z-10"
				style={{ background: `linear-gradient(90deg, ${tint} 30%, color-mix(in srgb, ${tint} 55%, transparent) 62%, transparent 100%)` }}
			/>
			<span aria-hidden className="absolute inset-0 -z-10 bg-black/25" />
			<span className="absolute bottom-3.5 left-4 font-heading text-[21px] font-bold text-white [text-shadow:0_1px_8px_rgb(0_0_0/0.45)]">
				{t(`search.genre.${shelf.genre}`)}
			</span>
		</button>
	);
}

/**
 * *Wander by genre* on the open Search page (RC-11): eight genre tiles on their most popular series' art. Torrent sources cannot search
 * by genre (Nyaa matches words in release names), so a tile opens that genre's best-known series from AniList, and picking one searches
 * your sources for its name.
 *
 * Why the series are searched by romaji: release groups name them that way ("Sousou no Frieren"), so the words match more rows.
 * Hidden outside the desktop app and while AniList cannot be reached: there is nothing to offer without it.
 *
 * @example
 * ```tsx
 * <WanderByGenre mode="anime" onPick={(name) => runSearch(name)} />
 * ```
 */
export default function WanderByGenre({ mode, onPick }: WanderByGenreProps): ReactNode {
	// State
	const [openGenre, setOpenGenre] = useState<string | null>(null);
	/** The last genre opened: its series stay in the panel while it folds shut. */
	const [shownGenre, setShownGenre] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const panelId = useId();
	const { data: shelves = [], isError } = useQuery({ ...seriesByGenreOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const filled = shelves.filter((shelf) => shelf.series.length > 0);
	const shown = filled.find((shelf) => shelf.genre === shownGenre) ?? null;

	// Functions
	function toggle(genre: string): void {
		setOpenGenre((prev) => (prev === genre ? null : genre));
		if (openGenre !== genre) setShownGenre(genre);
	}

	if (!isTauriRuntime() || isError || filled.length === 0) return null;

	return (
		<section aria-labelledby="wander-by-genre" className="flex flex-col gap-3">
			<h2 id="wander-by-genre" className="flex items-baseline gap-2 font-heading text-[24px] font-semibold text-foreground">
				{t("search.genre.title")}
				<span aria-hidden className="font-heading text-[12px] font-normal tracking-[0.2em] text-primary">
					分野
				</span>
			</h2>
			<div className="grid grid-cols-2 gap-3 md:grid-cols-4">
				{filled.map((shelf) => (
					<GenreTile key={shelf.genre} shelf={shelf} panelId={panelId} open={shelf.genre === openGenre} onToggle={(): void => toggle(shelf.genre)} />
				))}
			</div>
			<Fold open={openGenre !== null && shown !== null}>
				{shown !== null && (
					<div id={panelId} className="pt-2">
						<p className="text-[14px] text-muted-foreground">{t("search.genre.lead", { genre: t(`search.genre.${shown.genre}`) })}</p>
						<ul className="m-0 grid list-none grid-cols-3 gap-4 p-0 pt-3 sm:grid-cols-6">
							{shown.series.map((series) => (
								<li key={series.anilistId} className="min-w-0">
									<button
										type="button"
										onClick={(): void => onPick(searchName(series))}
										title={t("search.genre.find", { title: searchName(series) })}
										className="group/cover flex w-full flex-col gap-2 rounded-xl text-left focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
									>
										<span
											className="block aspect-[2/3] w-full overflow-hidden rounded-xl bg-muted shadow-[0_6px_18px_-10px_rgb(0_0_0/0.5)]"
											style={series.coverColor ? { backgroundColor: series.coverColor } : undefined}
										>
											{series.cover !== null && (
												<img
													src={series.cover}
													alt=""
													loading="lazy"
													decoding="async"
													className="size-full object-cover transition-transform duration-500 motion-safe:group-hover/cover:scale-105"
												/>
											)}
										</span>
										<span className="line-clamp-2 text-[13px] leading-snug text-foreground group-hover/cover:text-primary">{series.title}</span>
									</button>
								</li>
							))}
						</ul>
					</div>
				)}
			</Fold>
		</section>
	);
}
