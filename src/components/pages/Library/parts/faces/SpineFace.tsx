import ShelfProgress from "../ShelfProgress.tsx";
import { countText, unitName } from "../../utils/words.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { shelfName, spineColors } from "../../utils/shelf.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** *Spine*: the back of a book in the colour of its cover, its name written down it as on a Japanese shelf. */
export default function SpineFace({ item, compact, show }: FaceProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { done, mode, totalUnits } = item;
	const { top, foot } = spineColors(item);
	// Too narrow for "27 watched".
	const count = totalUnits === null && done > 0 ? unitName({ kind: mode === "anime" ? "episode" : "chapter", number: done }, t) : countText(item, t);

	return (
		<span
			style={{ background: `linear-gradient(180deg, ${top}, ${foot})` }}
			className={cn(
				"relative flex w-full flex-col items-center gap-2 overflow-hidden rounded-[6px] px-1 pt-3 pb-3 text-white",
				"shadow-[inset_3px_0_0_rgb(255_255_255/0.14),inset_-3px_0_0_rgb(0_0_0/0.2),0_10px_20px_-14px_rgb(0_0_0/0.7)]",
				compact ? "h-40" : "h-[var(--spine,14.5rem)]",
			)}
		>
			<span
				className={cn(
					"min-h-0 flex-1 overflow-hidden font-heading leading-tight font-bold text-ellipsis whitespace-nowrap [writing-mode:vertical-rl]",
					compact ? "text-[12px]" : "text-[14px]",
				)}
			>
				{shelfName(item)}
			</span>
			{show.includes("count") && <span className="text-[10.5px] leading-none font-semibold text-white/85 tabular-nums">{count}</span>}
			{show.includes("progress") && <ShelfProgress item={item} className="absolute inset-x-0 bottom-0 h-1 bg-white/25" barClassName="bg-white" />}
		</span>
	);
}
