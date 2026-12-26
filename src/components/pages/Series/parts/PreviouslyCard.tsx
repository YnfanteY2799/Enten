import { ClockCounterClockwiseIcon, XIcon } from "@phosphor-icons/react";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";
import { dateParts, unitLabel } from "../utils/words.ts";
import { CARD, EYEBROW } from "./card.ts";

import type { SeriesDetail } from "@/api/Library/index.ts";

const DAY_MS = 86_400_000;
const CLOSED_KEY = "enten.series.previously";

type PreviouslyCardProps = { detail: SeriesDetail; previously: NonNullable<SeriesDetail["previously"]> };

/** Closed for this stop: once you go on and stop again, it may come back. */
function closedKey({ series }: SeriesDetail, at: number): string {
	return `${String(series.seriesId)}:${String(at)}`;
}

function readClosed(): Array<string> {
	try {
		const kept: unknown = JSON.parse(localStorage.getItem(CLOSED_KEY) ?? "[]");
		return Array.isArray(kept) ? kept.filter((one): one is string => typeof one === "string") : [];
	} catch {
		return [];
	}
}

/**
 * *Previously…* (F162): after two weeks away, where you stopped, when, and the last titles you saw. Never anything past that point.
 *
 * @example
 * ```tsx
 * {detail.previously && <PreviouslyCard detail={detail} previously={detail.previously} />}
 * ```
 */
export default function PreviouslyCard({ detail, previously }: PreviouslyCardProps): ReactNode {
	const { unit, at, recent } = previously;

	// State
	const [closed, setClosed] = useState<boolean>(() => readClosed().includes(closedKey(detail, at)));

	// Hooks
	const { t, intl } = useIntl();

	if (closed) return null;

	// Constants
	const titled = recent.filter((one) => one.title);

	// Functions
	function close(): void {
		setClosed(true);
		try {
			localStorage.setItem(CLOSED_KEY, JSON.stringify([closedKey(detail, at), ...readClosed()].slice(0, 100)));
		} catch {
			/* It is only closed until the page opens again. */
		}
	}

	return (
		<section aria-label={t("series.previously")} className={cn(CARD, "p-4")}>
			<div className="flex items-center justify-between gap-3">
				<h2 className={cn(EYEBROW, "flex items-center gap-2")}>
					<ClockCounterClockwiseIcon aria-hidden weight="bold" className="size-3.5 text-primary" />
					{t("series.previously")} · {t("series.previously.away", { count: Math.floor((Date.now() - at) / DAY_MS) })}
				</h2>
				<button
					type="button"
					onClick={close}
					aria-label={t("series.previously.close")}
					className={cn(FOCUS_RING, "grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-foreground/8 hover:text-foreground")}
				>
					<XIcon aria-hidden weight="bold" className="size-3.5" />
				</button>
			</div>
			<p className="mt-1.5 text-[15px] leading-relaxed">
				{t("series.previously.stopped", { mode: detail.mode, unit: unitLabel(unit, t), when: intl.formatDate(at, dateParts(at)) })}
			</p>
			{titled.length > 0 && (
				<ol className="m-0 mt-2 flex list-none flex-col gap-0.5 p-0 text-[14px] text-foreground/80">
					{titled.map((one) => (
						<li key={one.number} className="flex gap-3">
							<span className="w-7 shrink-0 text-right text-muted-foreground tabular-nums">{one.number}</span>
							<span className="min-w-0 truncate">{one.title}</span>
						</li>
					))}
				</ol>
			)}
		</section>
	);
}
