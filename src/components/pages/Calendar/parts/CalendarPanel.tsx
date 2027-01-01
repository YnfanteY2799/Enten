import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

type CalendarPanelProps = { id: string; icon: Icon; title: string; children: ReactNode };

/**
 * The frame of the cards of the Calendar: a small heading with its icon, and what it is about.
 *
 * @example
 * ```tsx
 * <CalendarPanel id="calendar-next" icon={TimerIcon} title="Up next">…</CalendarPanel>
 * ```
 */
export default function CalendarPanel({ id, icon: PanelIcon, title, children }: CalendarPanelProps): ReactNode {
	return (
		<section aria-labelledby={id} className="min-w-0 rounded-3xl border border-border/60 bg-card/70 p-5">
			<h2 id={id} className="flex items-center gap-2 pr-7 text-[12px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
				<PanelIcon aria-hidden weight="bold" className="size-4 shrink-0" />
				{title}
			</h2>
			{children}
		</section>
	);
}
