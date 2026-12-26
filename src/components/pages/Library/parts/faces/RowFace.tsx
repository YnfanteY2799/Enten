import { spineColors } from "../../utils/shelf.ts";
import ShelfProgress from "../ShelfProgress.tsx";
import ShelfPicture from "../ShelfPicture.tsx";
import NativeTitle from "../NativeTitle.tsx";
import CardFacts from "../CardFacts.tsx";

import type { LibraryCard, LibraryShow } from "@/stores/settingsStore.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/** A line of the *List* layout. The card style decides what stands in front of the name. */
export default function RowFace({ item, look, show }: { item: LibraryItem; look: LibraryCard; show: ReadonlyArray<LibraryShow> }): ReactNode {
	// Constants
	const { title } = item;

	return (
		<span className="flex min-w-0 flex-1 items-center gap-4">
			{look === "spine" && <span aria-hidden style={{ background: spineColors(item).top }} className="h-12 w-3 shrink-0 rounded-[3px]" />}
			{look === "banner" && <ShelfPicture wide item={item} className="h-12 w-24 shrink-0 rounded-[9px] ring-1 ring-foreground/10" />}
			{look !== "spine" && look !== "banner" && look !== "minimal" && (
				<ShelfPicture item={item} className="h-14 w-10 shrink-0 rounded-[7px] ring-1 ring-foreground/10" />
			)}
			<span className="min-w-0 flex-1">
				<span className="flex min-w-0 items-baseline gap-2.5">
					<span title={title} className="truncate text-[14.5px] font-semibold text-foreground">
						{title}
					</span>
					{show.includes("native") && <NativeTitle item={item} className="min-w-0 shrink-[3]" />}
				</span>
				<CardFacts line item={item} show={show} />
			</span>
			{show.includes("progress") && (
				<span className="w-28 shrink-0 max-md:hidden">
					<ShelfProgress item={item} className="h-1 rounded-full bg-foreground/12" />
				</span>
			)}
		</span>
	);
}
