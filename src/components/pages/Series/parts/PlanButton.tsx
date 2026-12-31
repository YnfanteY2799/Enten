import { PlusIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

/** On a cover, so it does not follow the theme. */
export const CHIP =
	"absolute z-10 inline-flex items-center gap-1 rounded-full bg-black/65 text-white backdrop-blur-sm transition-[translate,opacity,background-color,color] duration-200 ease-out group-hover/tile:-translate-y-1 motion-reduce:transition-none";

type PlanButtonProps = {
	title: string;
	busy: boolean;
	onPlan: () => void;
	/** In sight without pointing at it. */
	always?: boolean;
};

/**
 * *Plan* on the cover of a series that is not in the library. Goes in an `li` with `group/tile`.
 *
 * @example
 * ```tsx
 * <PlanButton title={series.title} busy={busy === seriesKey(series)} onPlan={(): void => void plan(part)} />
 * ```
 */
export default function PlanButton({ title, busy, onPlan, always = false }: PlanButtonProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const Glyph = busy ? SpinnerGapIcon : PlusIcon;

	return (
		<button
			type="button"
			data-plan
			aria-disabled={busy}
			title={t("series.plan.hint")}
			aria-label={`${t("series.plan")}: ${title}`}
			onClick={(event): void => {
				// The button gives its place to a mark, and the focus goes to the series.
				event.currentTarget.closest("li")?.querySelector<HTMLElement>("[data-shelf-link]")?.focus({ preventScroll: true });
				onPlan();
			}}
			className={cn(
				FOCUS_RING,
				CHIP,
				"top-1.5 right-1.5 hover:bg-primary hover:text-primary-foreground",
				always
					? "h-8 px-2.5 text-[12px] font-semibold"
					: "size-8 justify-center group-hover/tile:opacity-100 focus-visible:opacity-100 aria-disabled:opacity-100 pointer-fine:opacity-0",
			)}
		>
			<Glyph aria-hidden weight="bold" className={cn("size-4", busy && "motion-safe:animate-spin")} />
			{always && t("series.plan")}
		</button>
	);
}
