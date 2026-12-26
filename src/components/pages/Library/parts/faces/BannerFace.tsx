import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { nextText, waitingText } from "../../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfProgress from "../ShelfProgress.tsx";
import ShelfPicture from "../ShelfPicture.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** *Wide banner*: key art with the cover on it. Dark edge and white words in both themes, because they lie on artwork. */
export default function BannerFace({ item, compact }: FaceProps): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const { waiting, mode } = item;
	const facts = [nextText(item, words), !compact && waiting > 0 && waitingText(waiting, mode, words.t)].filter(Boolean).join(" · ");

	return (
		<span className="relative isolate flex aspect-video w-full items-end overflow-hidden rounded-[18px] text-white shadow-[0_18px_36px_-26px_rgb(0_0_0/0.7)] ring-1 ring-foreground/10">
			<ShelfPicture wide item={item} className="absolute inset-0 -z-10" />
			<span aria-hidden className="absolute inset-0 -z-10 bg-linear-to-t from-black/90 via-black/35 to-black/5" />
			<span className={cn("flex w-full min-w-0 items-end gap-3.5", compact ? "p-2.5" : "p-4")}>
				{!compact && item.banner && <ShelfPicture item={item} className="aspect-2/3 w-15 shrink-0 rounded-[9px] ring-1 ring-white/30" />}
				<span className="min-w-0 flex-1">
					<span title={item.title} className={cn("block truncate font-semibold", compact ? "text-[12.5px]" : "text-[16px]")}>
						{item.title}
					</span>
					<span className={cn("block truncate text-white/85 tabular-nums", compact ? "text-[11.5px]" : "text-[12.5px]")}>{facts}</span>
					<ShelfProgress item={item} className="mt-2 h-1 rounded-full bg-white/30" barClassName="bg-white" />
				</span>
			</span>
		</span>
	);
}
