import { nextText, placeText, factsText } from "../utils/words.ts";
import { EyeIcon, StarIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { shelfPath } from "../utils/shelf.ts";
import ShelfPicture from "./ShelfPicture.tsx";
import HeartButton from "./HeartButton.tsx";
import EditButton from "./EditButton.tsx";
import GoOnButton from "./GoOnButton.tsx";
import GoldSeam from "./faces/GoldSeam.tsx";
import { Link } from "react-router";

import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/** How many stand in the alcove. The shelf goes on after them. */
export const IN_ALCOVE = 3;

const NUMERALS = ["一", "二", "三"] as const;

type AlcoveItemProps = { item: LibraryItem; edits: LibraryEdits; place: number; className?: string };

function Cover({ item, className }: { item: LibraryItem; className?: string }): ReactNode {
	return (
		<Link to={shelfPath(item)} tabIndex={-1} aria-hidden className={cn("relative block aspect-2/3 shrink-0", className)}>
			<ShelfPicture item={item} className="size-full rounded-(--lib-round) shadow-lg ring-1 ring-foreground/10" />
			<GoldSeam on />
		</Link>
	);
}

/** Its place, as a seal in gold. Screen readers hear it from the list. */
function Numeral({ place, className }: { place: number; className?: string }): ReactNode {
	return (
		<span
			aria-hidden
			lang="ja"
			className={cn("grid place-items-center rounded-[7px] bg-[#e9bf5f] font-heading leading-none font-bold text-[#2f2006]", className)}
		>
			{NUMERALS[place]}
		</span>
	);
}

function Tools({ item, edits }: { item: LibraryItem; edits: LibraryEdits }): ReactNode {
	// Hooks
	const { t } = useIntl();

	// Constants
	const { title, seriesId } = item;

	return (
		<span className="flex items-center">
			<HeartButton on title={title} onChange={(on): void => edits.setFavorite(item, on)} />
			<button
				type="button"
				title={t("library.look.action")}
				onClick={(): void => edits.look(seriesId)}
				aria-label={t("library.look.label", { name: title })}
				className={cn(
					FOCUS_RING,
					"grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/8 hover:text-foreground",
				)}
			>
				<EyeIcon aria-hidden weight="bold" className="size-4" />
			</button>
			<EditButton title={title} onClick={(): void => edits.open(seriesId)} />
		</span>
	);
}

function First({ item, edits, place }: AlcoveItemProps): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const { t, intl } = words;
	const { title, score, addedAt, studio } = item;

	return (
		<li data-play-card={item.seriesId} className="@container relative flex min-h-72 items-center gap-7 overflow-hidden p-6">
			<ShelfPicture
				wide
				item={item}
				className="absolute! inset-y-0 right-0 hidden w-[42%] [mask-image:linear-gradient(90deg,transparent,#000_55%)] @3xl:block dark:opacity-60"
			/>
			<Cover item={item} className="h-60" />
			<div className="relative min-w-0 flex-1 @3xl:max-w-[calc(58%-12rem)]">
				<Numeral place={place} className="size-8.5 text-[21px]" />
				<Link
					to={shelfPath(item)}
					title={title}
					className={cn(FOCUS_RING, "mt-3 line-clamp-2 rounded-md pb-0.5 font-heading text-[26px] leading-tight font-bold hover:underline")}
				>
					{title}
				</Link>
				<p className="mt-1.5 truncate text-[13.5px] text-muted-foreground tabular-nums">{[factsText(item, t), studio].filter(Boolean).join(" · ")}</p>
				<p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] font-medium tabular-nums">
					{score !== null && (
						<span className="inline-flex items-center gap-1">
							<StarIcon aria-hidden weight="fill" className="size-3.5 text-amber-600 dark:text-amber-300" />
							<span className="sr-only">{t("library.facet.you.score")}</span>
							{intl.formatNumber(score)}
						</span>
					)}
					<span>{placeText(item, t)}</span>
				</p>
				<p className="mt-0.5 text-[13px] text-muted-foreground">
					{t("library.alcove.since", { when: intl.formatDate(addedAt, { month: "long", year: "numeric" }) })}
				</p>
				<div className="mt-4 flex flex-wrap items-center gap-2">
					<GoOnButton item={item} className="h-9 text-[13.5px]" />
					<Tools item={item} edits={edits} />
				</div>
			</div>
		</li>
	);
}

function Next({ item, edits, place, className }: AlcoveItemProps): ReactNode {
	// Hooks
	const words = useIntl();

	return (
		<li data-play-card={item.seriesId} className="flex min-h-0 flex-1 items-center gap-4 p-4 not-first:border-t not-first:border-border/60">
			<Cover item={item} className={className} />
			<div className="min-w-0 flex-1">
				<Numeral place={place} className="size-6 rounded-[5px] text-[14px]" />
				<Link
					title={item.title}
					to={shelfPath(item)}
					className={cn(FOCUS_RING, "mt-2 line-clamp-2 rounded-md text-[15px] leading-snug font-semibold hover:underline")}
				>
					{item.title}
				</Link>
				<p className="mt-0.5 truncate text-[13px] text-muted-foreground tabular-nums">{nextText(item, words)}</p>
				<span className="mt-1 -ml-2 block">
					<Tools item={item} edits={edits} />
				</span>
			</div>
		</li>
	);
}

/**
 * The alcove (床の間, where a house shows what it treasures): your first three favorites, in your order, over the shelf with the others (D-86). One
 * takes all of it, and it keeps its height.
 *
 * @example
 * ```tsx
 * <FavoritesAlcove items={shown.slice(0, IN_ALCOVE)} edits={edits} />
 * ```
 */
export default function FavoritesAlcove({ items, edits }: { items: ReadonlyArray<LibraryItem>; edits: LibraryEdits }): ReactNode {
	// Hooks
	const { t } = useIntl();

	// Constants
	const [first, ...others] = items;
	if (!first) return null;

	return (
		<ol
			data-alcove={items.length}
			aria-label={t("library.alcove")}
			className={cn(
				"m-0 mb-7 grid list-none overflow-hidden rounded-[24px] border border-border/70 bg-card p-0",
				others.length > 0 && "lg:grid-cols-[minmax(0,1fr)_minmax(0,23rem)]",
			)}
		>
			<First key={first.seriesId} item={first} edits={edits} place={0} />
			{others.length > 0 && (
				<li className="border-border/60 max-lg:border-t lg:border-l">
					<ol start={2} className="m-0 flex h-full list-none flex-col p-0">
						{others.map((item, index) => (
							<Next key={item.seriesId} item={item} edits={edits} place={index + 1} className={others.length === 1 ? "h-50" : "h-26"} />
						))}
					</ol>
				</li>
			)}
		</ol>
	);
}
