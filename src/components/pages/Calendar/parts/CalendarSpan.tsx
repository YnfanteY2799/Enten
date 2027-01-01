import { weekIn, type SeasonSpan } from "@/components/pages/Home/utils/season.ts";
import { startOfDay } from "@/components/pages/Following/utils/agenda.ts";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { STEP_BUTTON } from "@/components/pages/Home/utils/looks.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { spanText, type CalendarShown } from "../utils/shown.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";

import type { PatchParams } from "@/utils/hooks/useUrlParams.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { ReactNode } from "react";

type CalendarSpanProps = { shown: CalendarShown; span: SeasonSpan; now: number; patch: PatchParams };

function titleOf({ view, from }: CalendarShown, span: SeasonSpan, { t, intl }: Pick<IntlState, "t" | "intl">): string {
	if (view === "season") return t(`home.widget.season.${span.season}`, { year: String(span.year) });
	return view === "month" ? intl.formatDate(from, { month: "long", year: "numeric" }) : spanText(from, startOfDay(from, 6), intl);
}

/** How far that is from now, when it is near enough to have a name. */
function asideOf({ view, step }: CalendarShown, span: SeasonSpan, now: number, { t, intl }: Pick<IntlState, "t" | "intl">): string | null {
	if (view === "season") return step === 0 ? t("home.widget.season.week", { week: weekIn(span, now) }) : null;
	return Math.abs(step) <= 1 ? intl.formatRelativeTime(step, view === "month" ? "month" : "week", { numeric: "auto" }) : null;
}

function StepButton({ by, shown, patch }: Pick<CalendarSpanProps, "shown" | "patch"> & { by: -1 | 1 }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { view, step, reach } = shown;
	const label = t(`calendar.${view === "timeline" ? "week" : view}.${by < 0 ? "back" : "on"}`);
	const next = step + by;

	return (
		<button
			type="button"
			title={label}
			aria-label={label}
			disabled={next < -reach.back || next > reach.ahead}
			onClick={(): void => patch({ step: next === 0 ? null : String(next) })}
			className={STEP_BUTTON}
		>
			{by < 0 ? <CaretLeftIcon aria-hidden weight="bold" className="size-4" /> : <CaretRightIcon aria-hidden weight="bold" className="size-4" />}
		</button>
	);
}

/**
 * Which days or which season is shown, with the way back and forward, and *only what the sources have*.
 *
 * @example
 * ```tsx
 * <CalendarSpan shown={shown} span={seasonAt(now, shown.step)} now={now} patch={patchParams} />
 * ```
 */
export default function CalendarSpan({ shown, span, now, patch }: CalendarSpanProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const aside = asideOf(shown, span, now, { t, intl });

	return (
		<div className="flex min-w-0 items-center gap-1">
			<StepButton by={-1} shown={shown} patch={patch} />
			<div aria-live="polite" className="min-w-0 px-1.5">
				<h2 id="calendar-shown" className="truncate font-heading text-[21px] leading-tight font-bold first-letter:uppercase">
					{titleOf(shown, span, { t, intl })}
				</h2>
				{aside !== null && <p className="truncate text-[13px] text-muted-foreground tabular-nums first-letter:uppercase">{aside}</p>}
			</div>
			<StepButton by={1} shown={shown} patch={patch} />
			{shown.step !== 0 && (
				<Button type="button" variant="ghost" onClick={(): void => patch({ step: null })} className="ml-1 h-8 rounded-full px-3.5 text-[13px]">
					{t("calendar.now")}
				</Button>
			)}
			<div title={t("calendar.sources.hint")} className="ml-auto flex h-10 shrink-0 items-center pl-3">
				<Switch size="sm" checked={shown.onSources} label={t("calendar.sources")} onCheckedChange={(next): void => patch({ has: next ? "1" : null })} />
			</div>
		</div>
	);
}
