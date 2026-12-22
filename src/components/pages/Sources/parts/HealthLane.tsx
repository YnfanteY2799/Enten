import { paintHealthLane, LANE_SLOTS, type LaneSlot } from "../utils/healthLane.ts";
import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import useCells from "@/components/ui/dither/useCells.ts";
import { ArrowsClockwiseIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { checkedWhen, latencyText } from "../utils/index.ts";
import HealthDot from "./HealthDot.tsx";
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

import type { HealthCheck } from "@/api/Sources/index.ts";
import type { SourceTone } from "../utils/index.ts";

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
const ROWS = 11;

/** Name, lane, reading, check: the chart's caption lines up under the same four columns. */
export const LANE_GRID =
	"grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_5.25rem_1.75rem] gap-3 max-sm:grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)_3.75rem_1.75rem] max-sm:gap-2";

/** Reading colours, the AA-checked pair from the source rows. */
const READING_TONE: Record<SourceTone, string> = {
	ok: "text-foreground/85",
	slow: "text-amber-800 dark:text-amber-400",
	failing: "text-red-700 dark:text-red-400",
	off: "text-muted-foreground",
};

/**
 * One source in the hero's health chart: its dot and name (opens its sheet), its last 24 checks as a lane of dithered ink, how it answers
 * now, and a button that checks it again. Pointing at a check says when it ran and how it went.
 *
 * Trap: the inks are read from the canvas's own `color` and two hidden marks, so a palette, theme or mode change recolours the lane by itself.
 * The lane is a slider over its checks, so the keyboard reads them too: ←/→ move, and a screen reader hears each one as its value.
 *
 * @example
 * ```tsx
 * <HealthLane name="Nyaa" tone="ok" slots={slots} checks={checks} checking={false} reading="310 ms" label="Nyaa: 310 ms" onOpen={open} onCheck={check} />
 * ```
 */
export default function HealthLane({ name, tone, slots, checks, checking, reading, label, onOpen, onCheck }: HealthLaneProps): ReactNode {
	// Refs
	const failRef = useRef<HTMLSpanElement>(null);
	const paperRef = useRef<HTMLSpanElement>(null);
	const timeRef = useRef<number>(0);

	// State
	/** The slot under the pointer, or picked with the arrow keys. */
	const [hover, setHover] = useState<number | null>(null);

	// Hooks
	const t = useT();
	const { intl } = useIntl();
	const { hostRef, cols, cell } = useCells(2);
	const canvasRef = useDitherCanvas({
		cols,
		rows: ROWS,
		fps: 8,
		paint: (image, { canvas, elapsed, rgb }) => {
			if (!failRef.current || !paperRef.current) return;
			timeRef.current += elapsed;
			paintHealthLane(image, {
				slots,
				checking,
				resting: tone === "off",
				time: timeRef.current,
				ink: rgb(getComputedStyle(canvas).color),
				fail: rgb(getComputedStyle(failRef.current).color),
				paper: rgb(getComputedStyle(paperRef.current).color),
			});
		},
	});

	// Functions
	function onPointer(event: PointerEvent<HTMLDivElement>): void {
		const box = event.currentTarget.getBoundingClientRect();
		const share = (event.clientX - box.left) / Math.max(1, box.width);
		setHover(Math.min(LANE_SLOTS - 1, Math.max(0, Math.floor(share * LANE_SLOTS))));
	}

	/** The lane is a slider over its checks: ←/→ step, Home/End jump to the oldest and the newest, Escape lets go. */
	function onKey(event: KeyboardEvent<HTMLDivElement>): void {
		const at = hover ?? LANE_SLOTS - 1;
		const next: Record<string, number> = {
			ArrowLeft: at - 1,
			ArrowDown: at - 1,
			ArrowRight: at + 1,
			ArrowUp: at + 1,
			PageDown: at - 6,
			PageUp: at + 6,
			Home: 0,
			End: LANE_SLOTS - 1,
		};
		if (event.key === "Escape") {
			event.currentTarget.blur();
			return;
		}
		const to = next[event.key];
		if (to === undefined) return;
		event.preventDefault();
		setHover(Math.min(LANE_SLOTS - 1, Math.max(0, to)));
	}

	/** When a check ran: "2h ago · 14:32", with the day once it is older than a day. */
	function when(at: number): string {
		const day = Date.now() / 1000 - at > 86_400;
		const clock = intl.formatDate(
			at * 1000,
			day ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } : { hour: "2-digit", minute: "2-digit" },
		);
		return `${checkedWhen(at, t)} · ${clock}`;
	}

	function readout(slot: number): { head: string; body: string; failed: boolean } {
		const value = slots[slot] ?? null;
		const check = checks[slot] ?? null;
		if (value === null) return { head: t("sources.lanes.readout.none"), body: t("sources.lanes.readout.noneBody"), failed: false };
		const head = check === null ? t("sources.lanes.readout.check", { n: slot + 1, total: LANE_SLOTS }) : when(check.at);
		if (value === 0) {
			const error = check?.error?.trim();
			return { head, body: error ? t("sources.lanes.readout.failedWhy", { error }) : t("sources.lanes.readout.failed"), failed: true };
		}
		const ms = check?.latencyMs;
		return {
			head,
			body: ms === null || ms === undefined ? t("sources.lanes.readout.answered") : t("sources.lanes.readout.answeredIn", { time: latencyText(ms, t) }),
			failed: false,
		};
	}

	// Constants
	const shown = hover === null ? null : readout(hover);
	const align = hover === null ? "" : hover < 6 ? "left-0" : hover > LANE_SLOTS - 7 ? "right-0" : "-translate-x-1/2";

	return (
		<li className={cn(LANE_GRID, "group grid items-center py-1")}>
			<button type="button" onClick={onOpen} aria-label={label} className="flex min-w-0 items-center gap-2 rounded-md text-left outline-offset-2">
				<HealthDot tone={tone} />
				<span className={cn("truncate text-[14.5px] font-medium hover:text-primary", tone === "off" ? "text-muted-foreground" : "text-foreground")}>
					{name}
				</span>
			</button>

			<div
				ref={hostRef}
				onPointerMove={onPointer}
				onPointerDown={onPointer}
				onPointerLeave={(event): void => {
					if (document.activeElement !== event.currentTarget) setHover(null);
				}}
				onFocus={(): void => setHover((prev) => prev ?? LANE_SLOTS - 1)}
				onBlur={(): void => setHover(null)}
				onKeyDown={onKey}
				tabIndex={0}
				role="slider"
				aria-label={t("sources.lanes.slider", { name, count: LANE_SLOTS })}
				aria-valuemin={1}
				aria-valuemax={LANE_SLOTS}
				aria-valuenow={(hover ?? LANE_SLOTS - 1) + 1}
				aria-valuetext={(({ head, body }): string => `${head}. ${body}`)(readout(hover ?? LANE_SLOTS - 1))}
				className="relative w-full touch-pan-y rounded-[3px] text-primary outline-offset-4 focus-visible:outline-2 focus-visible:outline-primary"
				style={{ height: ROWS * cell }}
			>
				<span ref={failRef} hidden className="text-red-600 dark:text-red-400" />
				<span ref={paperRef} hidden className="text-foreground" />
				{hover !== null && (
					<span
						aria-hidden
						className="absolute -inset-y-1 rounded-[3px] bg-foreground/10"
						style={{ left: `${(hover / LANE_SLOTS) * 100}%`, width: `${100 / LANE_SLOTS}%` }}
					/>
				)}
				<canvas ref={canvasRef} aria-hidden className="absolute top-0 left-0 [image-rendering:pixelated]" style={{ width: cols * cell, height: ROWS * cell }} />
				{shown !== null && hover !== null && (
					<span
						aria-hidden
						className={cn(
							"pointer-events-none absolute bottom-full z-30 mb-2.5 w-max max-w-64 rounded-lg border border-border bg-popover px-3 py-2 text-[13px] leading-snug text-muted-foreground shadow-md",
							align,
						)}
						style={align === "-translate-x-1/2" ? { left: `${((hover + 0.5) / LANE_SLOTS) * 100}%` } : undefined}
					>
						<span className="block tabular-nums">{shown.head}</span>
						<span className={cn("block font-semibold", shown.failed ? "text-red-700 dark:text-red-400" : "text-foreground")}>{shown.body}</span>
					</span>
				)}
			</div>

			<span className={cn("truncate text-right text-[14px] font-medium tabular-nums", READING_TONE[tone])}>{reading}</span>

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
		</li>
	);
}
