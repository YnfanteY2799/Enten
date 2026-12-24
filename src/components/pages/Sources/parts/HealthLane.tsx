import { ArrowsClockwiseIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import HealthDot from "./HealthDot.tsx";
import LaneChart from "./LaneChart.tsx";

import type { HealthCheck } from "@/api/Sources/index.ts";
import type { LaneSlot } from "../utils/healthLane.ts";
import type { SourceTone } from "../utils/index.ts";
import type { ReactNode } from "react";

type HealthLaneProps = {
	name: string;
	tone: SourceTone;
	slots: ReadonlyArray<LaneSlot>;
	/** The stored check behind each slot, when the backend sent them; `null` where there is none. */
	checks: ReadonlyArray<HealthCheck | null>;
	checking: boolean;
	/** The reading on the right: "310 ms", "no answer", "resting". */
	reading: string;
	/** The row in words for a screen reader: the lane itself is a picture. */
	label: string;
	onOpen: () => void;
	/** Asks this one source now. */
	onCheck: () => void;
};

/** Height of a lane in dither cells of 2px. */
const ROWS = 15;

/** Reading colours, the AA-checked pair from the source rows. */
export const READING_TONE: Record<SourceTone, string> = {
	ok: "text-foreground/85",
	slow: "text-amber-800 dark:text-amber-400",
	failing: "text-red-700 dark:text-red-400",
	off: "text-muted-foreground",
};

/**
 * One source in the hero's health chart: a line with its dot and name (opens its sheet), how it answers now and a button that checks it
 * again, over its last 96 checks as a ribbon of dithered ink the width of the chart.
 *
 * Trap: the lane is a slider over its checks, so the keyboard reads them too: ←/→ move, and a screen reader hears each one as its value.
 *
 * @example
 * ```tsx
 * <HealthLane name="Nyaa" tone="ok" slots={slots} checks={checks} checking={false} reading="310 ms" label="Nyaa: 310 ms" onOpen={open} onCheck={check} />
 * ```
 */
export default function HealthLane({ name, tone, slots, checks, checking, reading, label, onOpen, onCheck }: HealthLaneProps): ReactNode {
	return (
		<li className="group">
			<div className="flex items-center gap-2">
				<button type="button" onClick={onOpen} aria-label={label} className="flex min-w-0 flex-1 items-center gap-2 rounded-md text-left outline-offset-2">
					<HealthDot tone={tone} />
					<span className={cn("truncate text-[14.5px] font-medium hover:text-primary", tone === "off" ? "text-muted-foreground" : "text-foreground")}>
						{name}
					</span>
				</button>
				<span className={cn("shrink-0 truncate text-right text-[14px] font-medium tabular-nums", READING_TONE[tone])}>{reading}</span>
				<CheckButton name={name} checking={checking} onCheck={onCheck} />
			</div>

			<LaneChart keyboard name={name} tone={tone} slots={slots} checks={checks} checking={checking} rows={ROWS} className="mt-1" />
		</li>
	);
}

/** Asks this one source now; shown on hover, on focus and on touch screens. */
function CheckButton({ name, checking, onCheck }: { name: string; checking: boolean; onCheck: () => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<button
			type="button"
			onClick={onCheck}
			disabled={checking}
			aria-label={t("sources.lanes.checkOne", { name })}
			title={t("sources.lanes.checkOne", { name })}
			className="grid size-7 place-items-center rounded-full text-foreground/70 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-foreground/10 hover:text-foreground focus-visible:opacity-100 disabled:opacity-100 [@media(hover:none)]:opacity-100"
		>
			<ArrowsClockwiseIcon aria-hidden weight="bold" className={cn("size-3.5", checking && "motion-safe:animate-spin")} />
		</button>
	);
}
