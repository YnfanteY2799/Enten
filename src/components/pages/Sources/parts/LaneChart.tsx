import { laneLevels, paintHealthLane, LANE_SLOTS, type LaneSlot } from "../utils/healthLane.ts";
import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import useCells from "@/components/ui/dither/useCells.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { checkedWhen, failWords, latencyText } from "../utils/index.ts";
import { useReducedMotion } from "motion/react";
import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

import type { HealthCheck } from "@/api/Sources/index.ts";
import type { SourceTone } from "../utils/index.ts";

type LaneChartProps = {
	name: string;
	tone: SourceTone;
	slots: ReadonlyArray<LaneSlot>;
	/** The stored check behind each slot, when the backend sent them; `null` where there is none. */
	checks: ReadonlyArray<HealthCheck | null>;
	checking: boolean;
	/** Height in dither cells of 2px. */
	rows: number;
	/**
	 * A keyboard stop that reads its checks as a slider. The hero's lanes are; the list's rows are not, so the page keeps one stop per
	 * source and the row says the same in words.
	 */
	keyboard?: boolean;
	/** The readout's second line for a slot, in place of the check's own: the hero's round lane says how many answered. */
	describe?: (slot: number) => string | null;
	className?: string;
};

/** Checks the Page keys jump: half a day at the default hourly check. */
const PAGE = 12;

/** Seconds a lane takes to bend to new checks (and to rise the first time). */
const SETTLE = 0.7;

/**
 * A source's stored checks (96) as a ribbon of dithered ink (`paintHealthLane`), with a mark and a readout on the check under the pointer: when
 * it ran and how it went. New checks bend the ribbon into place rather than jump.
 *
 * Trap: the inks are read from the canvas's own `color` and three hidden marks, so a palette, theme or mode change recolours the lane by itself.
 *
 * @example
 * ```tsx
 * <LaneChart name="Nyaa" tone="ok" slots={slots} checks={checks} checking={false} rows={11} keyboard />
 * ```
 */
export default function LaneChart({ name, tone, slots, checks, checking, rows, keyboard = false, describe, className }: LaneChartProps): ReactNode {
	// Refs
	const failRef = useRef<HTMLSpanElement>(null);
	const slowRef = useRef<HTMLSpanElement>(null);
	const paperRef = useRef<HTMLSpanElement>(null);
	const timeRef = useRef<number>(0);
	/** What the ribbon showed when the checks last changed, and when (in lane seconds): it bends from there. */
	const fromRef = useRef<{ heights: ReadonlyArray<number>; at: number; key: string } | null>(null);

	// State
	/** The slot under the pointer, or picked with the arrow keys. */
	const [hover, setHover] = useState<number | null>(null);

	// Hooks
	const t = useT();
	const { intl } = useIntl();
	const reduced = Boolean(useReducedMotion());
	const { hostRef, cols, cell } = useCells(2);
	const { levels, slow } = useMemo(() => laneLevels(slots, checks), [slots, checks]);
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 15,
		paint: (image, { canvas, elapsed, rgb }) => {
			if (!failRef.current || !paperRef.current || !slowRef.current) return;
			timeRef.current += elapsed;
			paintHealthLane(image, {
				levels: settle(levels),
				slow,
				checking,
				focus: hover,
				resting: tone === "off",
				time: timeRef.current,
				ink: rgb(getComputedStyle(canvas).color),
				slowInk: rgb(getComputedStyle(slowRef.current).color),
				fail: rgb(getComputedStyle(failRef.current).color),
				paper: rgb(getComputedStyle(paperRef.current).color),
			});
		},
	});

	// Functions
	/**
	 * The heights to draw now: on the way from what the lane showed to `target` while it settles. A slot keeps its kind (never checked,
	 * missed, answered) from `target`, so the readout and the dry marks are right from the first frame.
	 */
	function settle(target: ReadonlyArray<LaneSlot>): ReadonlyArray<LaneSlot> {
		const key = target.join(",");
		const now = timeRef.current;
		const from = fromRef.current;
		if (from === null || from.key !== key) {
			// From what was on screen, or from the bed the first time.
			const shown = from === null ? target.map(() => 0) : blend(from.heights, target.map(height), progress(from.at, now));
			fromRef.current = { heights: shown, at: now, key };
		}
		const start = fromRef.current;
		if (reduced || start === null) return target;
		const share = progress(start.at, now);
		if (share >= 1) return target;
		const heights = blend(start.heights, target.map(height), share);
		return target.map((slot, index) => (slot === null || slot === 0 ? slot : Math.max(0.01, heights[index] ?? 0)));
	}

	function onPointer(event: PointerEvent<HTMLDivElement>): void {
		const box = event.currentTarget.getBoundingClientRect();
		const share = (event.clientX - box.left) / Math.max(1, box.width);
		setHover(Math.min(LANE_SLOTS - 1, Math.max(0, Math.floor(share * LANE_SLOTS))));
	}

	/** ←/→ step, Page keys jump `PAGE` checks, Home/End go to the oldest and the newest, Escape lets go. */
	function onKey(event: KeyboardEvent<HTMLDivElement>): void {
		const at = hover ?? LANE_SLOTS - 1;
		const next: Record<string, number> = {
			ArrowLeft: at - 1,
			ArrowDown: at - 1,
			ArrowRight: at + 1,
			ArrowUp: at + 1,
			PageDown: at - PAGE,
			PageUp: at + PAGE,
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
		const described = describe?.(slot);
		if (described) return { head, body: described, failed: value === 0 };
		if (value === 0) {
			const error = failWords(check?.reason, check?.error, t);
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
	// Near either end the readout keeps to the lane's edge instead of hanging over it.
	const align = hover === null ? "" : hover < LANE_SLOTS * 0.18 ? "left-0" : hover >= LANE_SLOTS * 0.82 ? "right-0" : "-translate-x-1/2";
	const slider = keyboard
		? {
				tabIndex: 0,
				role: "slider",
				onKeyDown: onKey,
				onFocus: (): void => setHover((prev) => prev ?? LANE_SLOTS - 1),
				onBlur: (): void => setHover(null),
				"aria-label": t("sources.lanes.slider", { name, count: LANE_SLOTS }),
				"aria-valuemin": 1,
				"aria-valuemax": LANE_SLOTS,
				"aria-valuenow": (hover ?? LANE_SLOTS - 1) + 1,
				"aria-valuetext": (({ head, body }): string => `${head}. ${body}`)(readout(hover ?? LANE_SLOTS - 1)),
			}
		: { "aria-hidden": true };

	return (
		<div
			ref={hostRef}
			{...slider}
			onPointerMove={onPointer}
			onPointerDown={onPointer}
			onPointerLeave={(event): void => {
				if (document.activeElement !== event.currentTarget) setHover(null);
			}}
			className={cn("relative w-full touch-pan-y rounded-[3px] text-primary outline-offset-4 focus-visible:outline-2 focus-visible:outline-primary", className)}
			style={{ height: rows * cell }}
		>
			<span ref={failRef} hidden className="text-red-600 dark:text-red-400" />
			<span ref={slowRef} hidden className="text-amber-600 dark:text-amber-400" />
			<span ref={paperRef} hidden className="text-foreground" />
			{hover !== null && (
				<span
					aria-hidden
					className="absolute -inset-y-1 -translate-x-1/2 rounded-[3px] bg-foreground/6"
					style={{ left: `${((hover + 0.5) / LANE_SLOTS) * 100}%`, width: `max(${100 / LANE_SLOTS}%, 6px)` }}
				/>
			)}
			<canvas ref={canvasRef} aria-hidden className="absolute top-0 left-0 [image-rendering:pixelated]" style={{ width: cols * cell, height: rows * cell }} />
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
	);
}

/** A slot's height for blending: a missed or never-run check lies on the bed. */
function height(slot: LaneSlot): number {
	return slot ?? 0;
}

/** How far a change that began at `at` has come by `now`, eased out. */
function progress(at: number, now: number): number {
	const share = Math.min(1, Math.max(0, (now - at) / SETTLE));
	return 1 - (1 - share) ** 3;
}

function blend(from: ReadonlyArray<number>, to: ReadonlyArray<number>, share: number): Array<number> {
	return to.map((value, index) => (from[index] ?? 0) + (value - (from[index] ?? 0)) * share);
}
