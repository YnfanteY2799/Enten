import { NoteIcon } from "@phosphor-icons/react";
import { drawnProgress, spineColors } from "../../utils/shelf.ts";
import ShelfProgress from "../ShelfProgress.tsx";
import ShelfPicture from "../ShelfPicture.tsx";
import NativeTitle from "../NativeTitle.tsx";
import { Sea } from "./WaterlineFace.tsx";
import { InkTide } from "./TideFace.tsx";
import CardFacts from "../CardFacts.tsx";
import StackCount from "../stacks/StackCount.tsx";
import InkCover from "./InkCover.tsx";

import type { LibraryCard, LibraryShow } from "@/stores/settingsStore.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/** What stands in front of the name: a small piece of the card style. */
function RowMark({ item, look }: { item: LibraryItem; look: LibraryCard }): ReactNode {
	if (look === "spine") return <span aria-hidden style={{ background: spineColors(item).top }} className="h-14 w-3 shrink-0 rounded-[3px]" />;
	if (look === "ticket") return <ShelfPicture wide item={item} className="h-14 w-25 shrink-0 rounded-[8px]" />;
	if (look === "print")
		return (
			<span className="relative h-15 w-10 shrink-0 overflow-hidden rounded-[8px]">
				<InkCover item={item} />
			</span>
		);
	if ((look === "waterline" || look === "tide") && drawnProgress(item) > 0) {
		const Water = look === "tide" ? InkTide : Sea;
		return (
			<span className="relative isolate h-15 w-10 shrink-0 overflow-hidden rounded-[8px]">
				<ShelfPicture item={item} className="size-full" />
				<Water item={item} level={drawnProgress(item)} />
			</span>
		);
	}
	if (look === "enso") return <ShelfPicture item={item} className="mx-0.5 size-14 shrink-0 rounded-full" />;
	return <ShelfPicture item={item} className="h-15 w-10 shrink-0 rounded-[8px]" />;
}

type RowFaceProps = {
	item: LibraryItem;
	look: LibraryCard;
	show: ReadonlyArray<LibraryShow>;
	/** How many parts of a story it stands for. */
	parts?: number;
};

/**
 * A line of the *List* layout.
 *
 * @example
 * ```tsx
 * <RowFace item={item} look="poster" show={["next"]} />
 * ```
 */
export default function RowFace({ item, look, show, parts }: RowFaceProps): ReactNode {
	// Constants
	const { title, note } = item;

	return (
		<span className="@container flex min-w-0 flex-1 items-center gap-4">
			<RowMark item={item} look={look} />
			<span className="min-w-0 flex-1">
				<span className="flex min-w-0 items-baseline gap-2.5">
					<span title={title} className="truncate text-[14.5px] font-semibold text-foreground">
						{title}
					</span>
					{parts !== undefined && <StackCount count={parts} className="h-5 self-center" />}
					{note !== null && (
						<span title={note} className="shrink-0 self-center text-primary">
							<NoteIcon aria-hidden weight="fill" className="size-4" />
						</span>
					)}
					{show.includes("native") && <NativeTitle item={item} className="min-w-0 shrink-[3]" />}
				</span>
				<CardFacts line item={item} show={show} />
			</span>
			{show.includes("progress") && (
				// The name goes first.
				<span className="hidden w-28 shrink-0 @md:block">
					<ShelfProgress item={item} />
				</span>
			)}
		</span>
	);
}
