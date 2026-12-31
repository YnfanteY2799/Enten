import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { noteText, unitTag } from "../utils/words.ts";

import type { HomeBlockItem, HomeBlockType } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/** The sections whose note is news: a dot marks it. */
const NEWS: ReadonlySet<HomeBlockType> = new Set(["followed_new", "followed_week"]);

/**
 * What stands under a cover: the name, and why it is here.
 *
 * @example
 * ```tsx
 * <CardCaption mode="anime" type="followed_new" item={item} />
 * ```
 */
export default function CardCaption({ mode, type, item }: { mode: Mode; type: HomeBlockType; item: HomeBlockItem }): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	// The queue can have two episodes of one series, side by side.
	const unit = type === "play_queue" && item.unit ? unitTag(item.unit.number, mode, item.unit.kind) : null;
	const note = [unit, noteText(item.note, mode, words)].filter(Boolean).join(" · ");

	return (
		<span className="min-w-0">
			<span title={item.title} className="line-clamp-2 text-[14px] leading-snug font-semibold text-foreground">
				{item.title}
			</span>
			{note && (
				<span className="mt-1 flex items-center gap-1.5 text-[12.5px] text-muted-foreground tabular-nums">
					{NEWS.has(type) && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-primary" />}
					<span className="truncate">{note}</span>
				</span>
			)}
		</span>
	);
}
