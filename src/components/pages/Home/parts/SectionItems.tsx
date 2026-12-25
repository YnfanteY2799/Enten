import { CAROUSEL_CARD, COMPACT_PAPER, ROW_PAPER, SERIES_GRID } from "../utils/looks.ts";
import { cardOf } from "../utils/catalog.ts";
import SeriesMinimal from "./SeriesMinimal.tsx";
import SeriesInfo from "./SeriesInfo.tsx";
import Shelf from "./Shelf.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import SeriesMoment from "./SeriesMoment.tsx";
import ReleaseItems from "./ReleaseItems.tsx";
import { itemKey } from "../utils/words.ts";
import SeriesSmall from "./SeriesSmall.tsx";
import SeriesCard from "./SeriesCard.tsx";
import SeriesLine from "./SeriesLine.tsx";
import SeriesRow from "./SeriesRow.tsx";
import Carousel from "./Carousel.tsx";
import Timeline from "./Timeline.tsx";
import WideCard from "./WideCard.tsx";
import Feature from "./Feature.tsx";
import Ranked from "./Ranked.tsx";

import type { HomeBlock, HomeBlockItem } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

type SectionItemsProps = { block: HomeBlock; items: ReadonlyArray<HomeBlockItem>; name: string };

/**
 * A section's items in the look its type and layout call for. Every section but Spotlight goes through here.
 *
 * To add a layout: a case here (and in `ReleaseItems` when releases have it), its shape in `SectionLoading` and `EmptyShape`, and the sections
 * that offer it in `layoutsFor`. Keep the data as it is: a look never asks for anything.
 *
 * @example
 * ```tsx
 * <SectionItems block={block} items={payload.items} name="Almost finished" />
 * ```
 */
export default function SectionItems({ block, items, name }: SectionItemsProps): ReactNode {
	// Constants
	const { mode, type } = block;
	const { layout } = block.config;
	const style = cardOf(block);

	if (items.every((item) => item.release !== undefined || item.torrentId !== undefined)) {
		return <ReleaseItems mode={mode} layout={layout} style={style} items={items} name={name} />;
	}

	// Functions
	function card(item: HomeBlockItem, index: number): ReactNode {
		const place = type === "plan_list" ? index + 1 : undefined;
		switch (style) {
			case "banner":
				return <WideCard mode={mode} item={item} place={place} />;
			case "info":
				return <SeriesInfo mode={mode} item={item} place={place} />;
			case "minimal":
				return <SeriesMinimal mode={mode} item={item} place={place} />;
			default:
				return <SeriesCard mode={mode} type={type} item={item} index={index} />;
		}
	}

	// A shelf is one thing, however its layout would have laid out the books.
	if (style === "spine" && layout !== "list") return <Shelf mode={mode} items={items} placed={type === "plan_list"} />;
	const shape = style === "spine" ? "poster" : style;

	switch (layout) {
		case "list":
			return (
				<ul className={cn(ROW_PAPER, "m-0 list-none")}>
					{items.map((item, index) => (
						<SeriesRow key={itemKey(item)} mode={mode} type={type} item={item} index={index} style={style} />
					))}
				</ul>
			);
		case "carousel":
			return (
				<Carousel label={name}>
					{items.map((item, index) => (
						<li key={itemKey(item)} className={CAROUSEL_CARD[shape]}>
							{card(item, index)}
						</li>
					))}
				</Carousel>
			);
		case "feature":
			return (
				<Feature items={items} beside={4}>
					{(item, place) => (place === "lead" ? <WideCard lead mode={mode} item={item} /> : <SeriesSmall mode={mode} item={item} />)}
				</Feature>
			);
		case "compact":
			return (
				<ol className={COMPACT_PAPER}>
					{items.map((item, index) => (
						<SeriesLine key={itemKey(item)} mode={mode} item={item} place={type === "plan_list" ? index + 1 : undefined} />
					))}
				</ol>
			);
		case "timeline":
			return (
				<Timeline items={items} newestFirst={type !== "airing_today"}>
					{(item, moment) => <SeriesMoment mode={mode} item={item} moment={moment} />}
				</Timeline>
			);
		case "ranked":
			return <Ranked mode={mode} type={type} items={items} />;
		default:
			return (
				<ul className={cn(SERIES_GRID[shape], "m-0 list-none p-0")}>
					{items.map((item, index) => (
						<li key={itemKey(item)} className="min-w-0">
							{card(item, index)}
						</li>
					))}
				</ul>
			);
	}
}
