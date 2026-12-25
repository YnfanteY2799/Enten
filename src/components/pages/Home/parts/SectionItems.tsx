import { CARDS, isWide, ROW_PAPER } from "../utils/looks.ts";
import AiringTimeline from "./AiringTimeline.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import ReleaseItems from "./ReleaseItems.tsx";
import { itemKey } from "../utils/words.ts";
import SeriesCard from "./SeriesCard.tsx";
import SeriesRow from "./SeriesRow.tsx";
import Carousel from "./Carousel.tsx";
import WideCard from "./WideCard.tsx";

import type { HomeBlock, HomeBlockItem } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

type SectionItemsProps = { block: HomeBlock; items: ReadonlyArray<HomeBlockItem>; name: string };

/**
 * A section's items in the look its type and layout call for. Every section but Spotlight goes through here.
 *
 * To give a section its own look, add its case here and keep the data as it is: the look never asks for anything.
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
	const wide = isWide(type);

	if (items.every((item) => item.release !== undefined || item.torrentId !== undefined)) {
		return <ReleaseItems mode={mode} layout={layout} items={items} name={name} />;
	}

	if (layout === "list") {
		return type === "airing_today" ? (
			<div className={cn(ROW_PAPER, "py-2.5")}>
				<AiringTimeline mode={mode} items={items} />
			</div>
		) : (
			<ul className={cn(ROW_PAPER, "m-0 list-none")}>
				{items.map((item, index) => (
					<SeriesRow key={itemKey(item)} mode={mode} type={type} item={item} index={index} />
				))}
			</ul>
		);
	}

	if (layout === "carousel") {
		return (
			<Carousel label={name}>
				{items.map((item, index) => (
					<li key={itemKey(item)} className={wide ? "max-w-128 min-w-[min(18rem,82%)] flex-1" : "w-[clamp(9rem,17cqw,12rem)] shrink-0"}>
						{wide ? <WideCard mode={mode} item={item} /> : <SeriesCard mode={mode} type={type} item={item} index={index} />}
					</li>
				))}
			</Carousel>
		);
	}

	return (
		<ul className={cn(wide ? CARDS.wide : CARDS.cover, "m-0 list-none p-0")}>
			{items.map((item, index) => (
				<li key={itemKey(item)} className="min-w-0">
					{wide ? <WideCard mode={mode} item={item} /> : <SeriesCard mode={mode} type={type} item={item} index={index} />}
				</li>
			))}
		</ul>
	);
}
