import { itemPath, itemTime, unitTag } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import StampPicture from "./StampPicture.tsx";
import CardCaption from "./CardCaption.tsx";
import CardMarks from "./CardMarks.tsx";
import { Link } from "react-router";
import Cover from "./Cover.tsx";

import type { HomeBlockItem, HomeBlockType } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * The *Stamp* card style: a series on a postage stamp, its name under it.
 *
 * @example
 * ```tsx
 * <SeriesStamp mode="anime" type="followed_new" item={item} />
 * ```
 */
export default function SeriesStamp({ mode, type, item, place }: { mode: Mode; type: HomeBlockType; item: HomeBlockItem; place?: number }): ReactNode {
	// Constants
	const { note } = item;
	const unit = item.unit?.number ?? (note?.kind === "released" || note?.kind === "airs" ? note.unit : null);

	return (
		<Link to={itemPath(item)} className={cn(FOCUS_RING, "group/card flex min-w-0 flex-col gap-3 rounded-sm")}>
			<StampPicture at={itemTime(item)} value={unit === null ? null : unitTag(unit, mode)}>
				<Cover item={item} className="size-full transition-transform duration-500 ease-out group-hover/card:scale-[1.04] motion-reduce:transition-none" />
				<CardMarks place={place} progress={item.progress} />
			</StampPicture>
			<CardCaption mode={mode} type={type} item={item} />
		</Link>
	);
}
