import { itemPath, noteText, unitTag } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import CompactLine from "./CompactLine.tsx";
import { Link } from "react-router";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * A series as one line of the compact layout: its name, and why it is here. `place` numbers it, where the order is yours.
 *
 * @example
 * ```tsx
 * <SeriesLine mode="anime" item={item} place={1} />
 * ```
 */
export default function SeriesLine({ mode, item, place }: { mode: Mode; item: HomeBlockItem; place?: number }): ReactNode {
	// Hooks
	const words = useIntl();

	return (
		<CompactLine
			place={place}
			title={
				<Link to={itemPath(item)} title={item.title} className={cn(FOCUS_RING, "truncate rounded-sm after:absolute after:inset-0")}>
					{item.title}
				</Link>
			}
		>
			{[item.unit && unitTag(item.unit.number, mode, item.unit.kind), noteText(item.note, mode, words)].filter(Boolean).join(" · ")}
		</CompactLine>
	);
}
