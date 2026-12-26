import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { spineColors } from "../../utils/shelf.ts";
import { placeText } from "../../utils/words.ts";
import ShelfProgress from "../ShelfProgress.tsx";
import ShelfPicture from "../ShelfPicture.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** The book of *Original*: a cover with its spine, the name down the spine, and where you are in words. */
export default function BookFace({ item }: FaceProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { title, titleNative, totalUnits } = item;
	const { top, foot } = spineColors(item);

	return (
		<>
			<span className="relative flex aspect-3/4 w-full overflow-hidden rounded-[4px_12px_12px_4px] shadow-[0_16px_30px_-20px_rgb(0_0_0/0.75)] ring-1 ring-foreground/10">
				<span
					aria-hidden
					style={{ background: `linear-gradient(180deg, ${top}, ${foot})` }}
					className="flex w-[11%] min-w-5.5 shrink-0 flex-col items-center justify-between gap-2 overflow-hidden py-2 text-white shadow-[inset_-3px_0_4px_-2px_rgb(0_0_0/0.5)]"
				>
					<span className="min-h-0 flex-1 overflow-hidden font-heading text-[11.5px] leading-none font-bold whitespace-nowrap [writing-mode:vertical-rl]">
						{titleNative ?? title}
					</span>
					{totalUnits !== null && <span className="text-[10.5px] leading-none font-bold tabular-nums">{totalUnits}</span>}
				</span>
				<ShelfPicture item={item} className="min-w-0 flex-1" />
			</span>
			<span className="mt-3 block min-w-0">
				<span title={title} className="line-clamp-2 font-heading text-[16px] leading-snug font-bold text-foreground">
					{title}
				</span>
				<ShelfProgress item={item} className="mt-2.5 h-1 rounded-full bg-foreground/12" />
				<span className="mt-2 block truncate text-[13px] text-muted-foreground tabular-nums">{placeText(item, t)}</span>
			</span>
		</>
	);
}
