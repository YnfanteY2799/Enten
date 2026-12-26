import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import ShelfProgress from "../ShelfProgress.tsx";
import ShelfPicture from "../ShelfPicture.tsx";
import { nextText } from "../../utils/words.ts";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** *Poster*: the cover, with its name and what is next under it. *Compact* is the cover alone. */
export default function PosterFace({ item, compact }: FaceProps): ReactNode {
	// Hooks
	const words = useIntl();

	return (
		<>
			<span className="relative block overflow-hidden rounded-[14px] shadow-[0_14px_30px_-22px_rgb(0_0_0/0.6)] ring-1 ring-foreground/10">
				<ShelfPicture item={item} className="aspect-2/3 w-full" />
				<ShelfProgress item={item} className="absolute inset-x-0 bottom-0 h-1 bg-black/45" />
			</span>
			{!compact && (
				<span className="mt-2.5 block min-w-0">
					<span title={item.title} className="line-clamp-2 text-[14px] leading-snug font-semibold text-foreground">
						{item.title}
					</span>
					<span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground tabular-nums">{nextText(item, words)}</span>
				</span>
			)}
		</>
	);
}
