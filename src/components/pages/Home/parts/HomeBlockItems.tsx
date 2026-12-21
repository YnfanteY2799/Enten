import HomeItemCard from "./HomeItemCard.tsx";

import type { HomeBlockItem, HomeLayout } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

type HomeBlockItemsProps = { items: ReadonlyArray<HomeBlockItem>; layout: HomeLayout };

const LAYOUT_CLASS: Record<HomeLayout, string> = {
	list: "flex flex-col gap-2",
	hero: "grid gap-3 sm:grid-cols-2 lg:grid-cols-2",
	grid: "grid gap-3 sm:grid-cols-2 lg:grid-cols-3",
	carousel: "flex gap-3 overflow-x-auto pb-1 *:w-38 *:shrink-0 sm:*:w-44",
};

function homeItemKey(item: HomeBlockItem): string {
	if (item.infohash) return item.infohash;
	if (item.magnet) return item.magnet;
	if (item.seriesId !== undefined) return `series:${item.seriesId}`;
	if (item.sourceId) return `source:${item.sourceId}`;
	return `${item.title}\0${item.subtitle ?? ""}\0${item.poster ?? ""}`;
}

/**
 * The cards of a Home block in its layout.
 *
 * @example
 * ```tsx
 * <HomeBlockItems items={payload.items} layout="grid" />
 * ```
 */
export default function HomeBlockItems({ items, layout }: HomeBlockItemsProps): ReactNode {
	return (
		<div className={LAYOUT_CLASS[layout]}>
			{items.map((item) => (
				<HomeItemCard key={homeItemKey(item)} item={item} layout={layout} />
			))}
		</div>
	);
}
