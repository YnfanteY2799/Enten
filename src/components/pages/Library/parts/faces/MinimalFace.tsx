import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { shelfProgress } from "../../utils/shelf.ts";
import { nextText } from "../../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** *Minimal*: no picture, only the names under a line in the colour of the cover. */
export default function MinimalFace({ item, compact }: FaceProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { intl } = words;

	// Constants
	const { title, titleNative, coverColor } = item;
	const progress = shelfProgress(item);
	const share = progress !== null && progress > 0 ? intl.formatNumber(Math.floor(progress * 100) / 100, { style: "percent" }) : null;

	return (
		<span style={{ borderColor: coverColor ?? "var(--primary)" }} className="flex w-full flex-col gap-1 rounded-xl border-t-2 px-1 pt-2.5">
			<span title={title} className={cn("line-clamp-2 pr-7 font-heading leading-tight font-bold text-foreground", compact ? "text-[13.5px]" : "text-[17px]")}>
				{title}
			</span>
			{titleNative && titleNative !== title && <span className="truncate font-heading text-[12px] text-muted-foreground">{titleNative}</span>}
			<span className="truncate text-[12.5px] text-muted-foreground tabular-nums">{[nextText(item, words), share].filter(Boolean).join(" · ")}</span>
		</span>
	);
}
