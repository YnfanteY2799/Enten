import { countText, factsText } from "../../utils/words.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import ShelfProgress from "../ShelfProgress.tsx";
import ShelfPicture from "../ShelfPicture.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** The poster of *RC-18*: a printed title under the cover, then the count. */
export default function Rc18Face({ item, compact }: FaceProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const facts = [item.status === "completed" ? t("library.next.finished") : countText(item, t), factsText(item, t)].filter(Boolean).join(" · ");

	return (
		<>
			<span className="relative block overflow-hidden rounded-[12px] shadow-[0_14px_30px_-22px_rgb(0_0_0/0.6)] ring-1 ring-foreground/10">
				<ShelfPicture item={item} className="aspect-2/3 w-full" />
				<ShelfProgress item={item} className="absolute inset-x-0 bottom-0 h-1 bg-black/45" />
			</span>
			{!compact && (
				<span className="mt-2.5 block min-w-0">
					<span title={item.title} className="line-clamp-2 font-heading text-[16px] leading-snug font-bold text-foreground">
						{item.title}
					</span>
					<span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground tabular-nums">{facts}</span>
				</span>
			)}
		</>
	);
}
