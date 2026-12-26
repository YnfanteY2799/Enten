import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { itemPath } from "../utils/words.ts";
import CardCaption from "./CardCaption.tsx";
import SeasonPicture from "./SeasonPicture.tsx";
import ShojiPicture from "./ShojiPicture.tsx";
import FoilPicture from "./FoilPicture.tsx";
import TidePicture from "./TidePicture.tsx";
import TiltPicture from "./TiltPicture.tsx";
import TurnPicture from "./TurnPicture.tsx";
import useTilt from "../utils/useTilt.ts";
import CardMarks from "./CardMarks.tsx";
import { Link } from "react-router";
import Cover from "./Cover.tsx";

import type { HomeBlockItem, HomeBlockType } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type MovingCardProps = {
	mode: Mode;
	index: number;
	place?: number;
	type: HomeBlockType;
	item: HomeBlockItem;
	/** *Drift* is a wide picture: `WideCard` draws it. */
	how: "tilt" | "flip" | "book" | "shoji" | "tide" | "foil" | "season";
};

/**
 * A series on a cover that moves: *Tilt*, *Flip*, *Book* and *Shoji* answer the pointer, *Tide*, *Foil* and *Season* move by themselves. The
 * name and why it is here stand still under it, so nothing is only in what moves.
 *
 * To add one: its picture here, its name in `MOVING_CARDS` and in Rust, its drawing in `CardStyles`, and `home.card.*` in both locales.
 *
 * @example
 * ```tsx
 * <MovingCard mode="anime" type="continue" item={item} index={0} how="tide" />
 * ```
 */
export default function MovingCard({ mode, type, item, index, place, how }: MovingCardProps): ReactNode {
	// Hooks
	const tilt = useTilt();

	// Functions
	function picture(): ReactNode {
		const cover = <Cover item={item} className="aspect-2/3 w-full" />;
		const marks = <CardMarks place={place} progress={item.progress} />;
		switch (how) {
			case "tilt":
				return (
					<TiltPicture tilt={tilt}>
						{cover}
						{marks}
					</TiltPicture>
				);
			case "foil":
				return (
					<FoilPicture index={index}>
						{cover}
						{marks}
					</FoilPicture>
				);
			case "season":
				return (
					<SeasonPicture index={index}>
						{cover}
						{marks}
					</SeasonPicture>
				);
			case "shoji":
				return (
					<ShojiPicture mode={mode} item={item}>
						<Cover item={item} className="size-full" />
						{marks}
					</ShojiPicture>
				);
			case "tide":
				return (
					<TidePicture item={item} index={index}>
						{cover}
						<CardMarks place={place} />
					</TidePicture>
				);
			default:
				return (
					<TurnPicture mode={mode} item={item} how={how}>
						<Cover item={item} className="size-full" />
						{marks}
					</TurnPicture>
				);
		}
	}

	return (
		<Link
			to={itemPath(item)}
			{...(how === "tilt" ? tilt.on : undefined)}
			className={cn(FOCUS_RING, "group/card flex min-w-0 flex-col gap-3 rounded-(--pic,18px)")}
		>
			{picture()}
			<CardCaption mode={mode} type={type} item={item} />
		</Link>
	);
}
