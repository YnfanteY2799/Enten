import { CheckIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { m, useReducedMotion } from "motion/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { unitLabel } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { Unit } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type UnitCheckProps = {
	page: SeriesPageModel;
	unit: Unit;
	tabIndex?: number;
	/** Over artwork it needs a ground of its own. */
	onArt?: boolean;
};

/**
 * The round mark of one episode, chapter or volume: one press says it is watched or read, another takes it back. The count and the shelf
 * follow by themselves.
 *
 * @example
 * ```tsx
 * <UnitCheck page={page} unit={unit} onArt />
 * ```
 */
export default function UnitCheck({ page, unit, tabIndex, onArt = false }: UnitCheckProps): ReactNode {
	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());

	// Constants
	const { mode } = page.detail;
	const watched = unit.state === "watched";
	const text = t(watched ? "series.menu.unwatched" : "series.menu.watched", { mode });

	return (
		<button
			type="button"
			title={text}
			data-unit-check
			tabIndex={tabIndex}
			aria-pressed={watched}
			aria-label={`${t("series.menu.watched", { mode })}: ${unitLabel(unit, t)}`}
			onClick={(): void => page.setWatched(unit, !watched)}
			className={cn(FOCUS_RING, "group/check pointer-events-auto grid size-9 shrink-0 place-items-center rounded-full")}
		>
			<span
				className={cn(
					"grid size-6.5 place-items-center rounded-full border-2 transition-colors",
					watched
						? "border-primary bg-primary text-primary-foreground"
						: onArt
							? "border-white/75 bg-black/45 text-transparent group-hover/check:border-white group-hover/check:bg-black/70 group-hover/check:text-white"
							: "border-foreground/35 text-transparent group-hover/check:border-foreground group-hover/check:text-foreground",
				)}
			>
				<m.span
					key={String(watched)}
					animate={{ scale: 1, rotate: 0 }}
					transition={{ type: "spring", stiffness: 520, damping: 15 }}
					initial={reduce || !watched ? false : { scale: 0.3, rotate: -40 }}
				>
					<CheckIcon aria-hidden weight="bold" className="size-3.5" />
				</m.span>
			</span>
		</button>
	);
}
