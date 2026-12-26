import { CAROUSEL_CARD, COMPACT_PAPER, ROW_PAPER, SERIES_GRID, shapeOf } from "../utils/looks.ts";
import { cardOf } from "../utils/catalog.ts";
import SeriesMinimal from "./SeriesMinimal.tsx";
import SeriesInfo from "./SeriesInfo.tsx";
import MovingCard from "./MovingCard.tsx";
import SeriesObi from "./SeriesObi.tsx";
import SeriesPhoto from "./SeriesPhoto.tsx";
import SeriesStamp from "./SeriesStamp.tsx";
import Shelf from "./Shelf.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import SeriesMoment from "./SeriesMoment.tsx";
import ReleaseItems from "./ReleaseItems.tsx";
import { itemKey } from "../utils/words.ts";
import SeriesSmall from "./SeriesSmall.tsx";
import SeriesCard from "./SeriesCard.tsx";
import SeriesLine from "./SeriesLine.tsx";
import SeriesRow from "./SeriesRow.tsx";
import Entrance, { Arrive } from "./Entrance.tsx";
import { ownEntrance } from "../utils/entrance.ts";
import Mosaic from "./Mosaic.tsx";
import Deck from "./Deck.tsx";
import Week from "./Week.tsx";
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
 * that offer it in `layoutsFor`. Its items are `Arrive`, or they do not come in with the others. Keep the
 * data as it is: a look never asks for anything.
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
	const kind = block.config.entrance ?? ownEntrance(layout, style);
	/** Another look or another way in is seen coming in. */
	const look = [layout, style, kind].join(" ");

	if (items.every((item) => item.release !== undefined || item.torrentId !== undefined)) {
		return (
			<Entrance key={look} kind={kind}>
				<ReleaseItems mode={mode} layout={layout} style={style} items={items} name={name} />
			</Entrance>
		);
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
			case "obi":
				return <SeriesObi mode={mode} item={item} place={place} />;
			case "stamp":
				return <SeriesStamp mode={mode} type={type} item={item} place={place} />;
			case "photo":
				return <SeriesPhoto mode={mode} item={item} index={index} place={place} />;
			case "drift":
				return <WideCard mode={mode} item={item} place={place} drift={index} />;
			case "tilt":
			case "flip":
			case "book":
			case "shoji":
			case "tide":
			case "foil":
			case "season":
				return <MovingCard mode={mode} type={type} item={item} index={index} place={place} how={style} />;
			default:
				return <SeriesCard mode={mode} type={type} item={item} index={index} />;
		}
	}

	const room = shapeOf(style);
	const shape = room === "spine" ? "poster" : room;

	function body(): ReactNode {
		// A shelf is one thing, however its layout would have laid out the books.
		if (style === "spine" && layout !== "list") return <Shelf mode={mode} items={items} placed={type === "plan_list"} />;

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
							<Arrive key={itemKey(item)} className={CAROUSEL_CARD[shape]}>
								{card(item, index)}
							</Arrive>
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
			case "week":
				return <Week mode={mode} type={type} items={items} />;
			case "deck":
				return <Deck mode={mode} items={items} />;
			case "mosaic":
				return <Mosaic mode={mode} items={items} />;
			default:
				return (
					<ul className={cn(SERIES_GRID[shape], "m-0 list-none p-0")}>
						{items.map((item, index) => (
							<Arrive key={itemKey(item)} className="min-w-0">
								{card(item, index)}
							</Arrive>
						))}
					</ul>
				);
		}
	}

	return (
		<Entrance key={look} kind={kind}>
			{body()}
		</Entrance>
	);
}
