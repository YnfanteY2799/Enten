import { cn } from "@/utils/functions/helpers.ts";
import { itemKey } from "../utils/words.ts";
import { Arrive } from "./Entrance.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { CSSProperties, ReactNode } from "react";

/** `tall`: one of only two beside the large one, so it has half its height. */
export type Place = "lead" | "tall" | "small";

type FeatureProps = {
	items: ReadonlyArray<HomeBlockItem>;
	/** How many fit beside the large one. The rest goes under both. */
	beside: number;
	children: (item: HomeBlockItem, place: Place) => ReactNode;
};

/**
 * One large and a few small beside it. The large one keeps its height whatever the section holds, and the small ones share it. Of only two,
 * neither is small: they stand side by side.
 *
 * @example
 * ```tsx
 * <Feature items={items} beside={4}>{(item, place) => (place === "lead" ? <WideCard lead item={item} /> : <SeriesSmall item={item} />)}</Feature>
 * ```
 */
export default function Feature({ items, beside, children }: FeatureProps): ReactNode {
	// Constants
	const side = items.slice(1, beside + 1);
	const rest = items.slice(beside + 1);
	const pair = side.length === 1;
	// As wide as two thirds of the height each one gets: what a cover needs.
	const cover = `min(8rem, ${((22 - (side.length - 1) * 0.75) / Math.max(1, side.length)) * (2 / 3)}rem)`;

	return (
		<div className="flex flex-col gap-3">
			<ul
				style={{ "--beside": side.length, "--cover": cover } as CSSProperties}
				className={cn(
					"m-0 grid list-none gap-3 p-0",
					pair ? "@3xl:grid-cols-2" : side.length > 0 && "@3xl:auto-rows-fr @3xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]",
				)}
			>
				{items.slice(0, 1).map((item) => (
					<Arrive key={itemKey(item)} className={cn("h-64 min-w-0", !pair && "@3xl:h-88", !pair && side.length > 0 && "@3xl:row-span-(--beside)")}>
						{children(item, "lead")}
					</Arrive>
				))}
				{side.map((item) => (
					<Arrive key={itemKey(item)} className={cn("min-w-0", pair && "h-64")}>
						{children(item, pair ? "lead" : side.length === 2 ? "tall" : "small")}
					</Arrive>
				))}
			</ul>
			{rest.length > 0 && (
				<ul className="m-0 grid list-none gap-3 p-0 @2xl:grid-cols-[repeat(auto-fit,minmax(18rem,1fr))]">
					{rest.map((item) => (
						<Arrive key={itemKey(item)} className="min-w-0">
							{children(item, "small")}
						</Arrive>
					))}
				</ul>
			)}
		</div>
	);
}
