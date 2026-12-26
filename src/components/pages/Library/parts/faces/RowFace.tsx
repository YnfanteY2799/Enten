import { countText, factsText, nextText } from "../../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { spineColors } from "../../utils/shelf.ts";
import ShelfProgress from "../ShelfProgress.tsx";
import ShelfPicture from "../ShelfPicture.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ShelfLook } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** A line of the *List* layout. The card style decides what stands in front of the name. */
export default function RowFace({ item, look }: { item: LibraryItem; look: ShelfLook }): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const { title, titleNative } = item;
	const facts = [
		look === "minimal" && titleNative !== title && titleNative,
		nextText(item, words),
		countText(item, words.t),
		look === "info" && factsText(item, words.t),
	];

	return (
		<span className="flex min-w-0 flex-1 items-center gap-4">
			{look === "spine" && <span aria-hidden style={{ background: spineColors(item).top }} className="h-12 w-3 shrink-0 rounded-[3px]" />}
			{look === "banner" && <ShelfPicture wide item={item} className="h-12 w-24 shrink-0 rounded-[9px] ring-1 ring-foreground/10" />}
			{look !== "spine" && look !== "banner" && look !== "minimal" && (
				<ShelfPicture item={item} className="h-14 w-10 shrink-0 rounded-[7px] ring-1 ring-foreground/10" />
			)}
			<span className="min-w-0 flex-1">
				<span title={title} className="block truncate text-[14.5px] font-semibold text-foreground">
					{title}
				</span>
				<span className="block truncate text-[12.5px] text-muted-foreground tabular-nums">{facts.filter(Boolean).join(" · ")}</span>
			</span>
			<span className="w-28 shrink-0 max-md:hidden">
				<ShelfProgress item={item} className="h-1 rounded-full bg-foreground/12" />
			</span>
		</span>
	);
}
