import { CheckCircleIcon, DownloadSimpleIcon, HourglassMediumIcon, type Icon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { UnitState } from "@/api/Rules/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

const LOOKS: Record<Exclude<UnitState, "expected">, { icon: Icon; tone: string }> = {
	ready: { icon: CheckCircleIcon, tone: "text-primary" },
	downloading: { icon: DownloadSimpleIcon, tone: "text-primary" },
	waiting: { icon: HourglassMediumIcon, tone: "text-foreground/75" },
};

/**
 * How far along an episode or chapter is: here, on its way, or out and not taken yet. Nothing while it is still to come.
 *
 * @example
 * ```tsx
 * <StateMark mode="anime" state="ready" />
 * ```
 */
export default function StateMark({ mode, state, className }: { mode: Mode; state: UnitState; className?: string }): ReactNode {
	// Hooks
	const t = useT();

	if (state === "expected") return null;
	const { icon: Glyph, tone } = LOOKS[state];
	return (
		<span
			data-state={state}
			title={t(`following.state.${state}.hint`, { mode })}
			className={cn("inline-flex min-w-0 items-center gap-1 font-medium", tone, className)}
		>
			<Glyph aria-hidden weight="bold" className="size-3.5 shrink-0" />
			<span className="truncate">{t(`following.state.${state}`)}</span>
		</span>
	);
}
