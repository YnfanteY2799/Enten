import { HourglassSimpleIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type PlanToWatchProps = {
	mode: Mode;
	/** `line`: one quiet line in the open hero. `panel`: the column beside the results. */
	variant: "line" | "panel";
	className?: string;
};

/**
 * Plan to Watch / Read on Search (F67). The list is the library's `planning` status in the user's order (`plan_order`).
 *
 * Trap: nothing feeds it yet. The library and its Plan button arrive with M08, so this shows the empty state and never invents covers.
 *
 * @example
 * ```tsx
 * <PlanToWatch mode="anime" variant="line" />
 * ```
 */
export default function PlanToWatch({ mode, variant, className }: PlanToWatchProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const verb = mode === "anime" ? "watch" : "read";

	if (variant === "line")
		return (
			<p className={cn("m-0 flex items-start gap-2 text-[13px] leading-snug text-foreground/75", className)}>
				<HourglassSimpleIcon aria-hidden weight="bold" className="mt-0.5 size-3.5 shrink-0 text-primary" />
				{t(`search.plan.line.${verb}`)}
			</p>
		);

	return (
		<section
			aria-label={t(`search.plan.title.${verb}`)}
			className={cn("rounded-[22px] border border-border/50 bg-card/75 shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:bg-card/65", "px-5 py-5", className)}
		>
			<h2 className="font-heading text-[22px] leading-tight font-semibold text-foreground">{t(`search.plan.title.${verb}`)}</h2>
			<div className="mt-3 flex items-start gap-3">
				<span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-primary/10 text-primary">
					<HourglassSimpleIcon weight="duotone" className="size-5" />
				</span>
				<p className="text-[14px] leading-relaxed text-muted-foreground">{t(`search.plan.empty.${verb}`)}</p>
			</div>
		</section>
	);
}
