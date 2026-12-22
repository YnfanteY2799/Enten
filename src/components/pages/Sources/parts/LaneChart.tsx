import { paintHealthLane, LANE_SLOTS, type LaneSlot } from "../utils/healthLane.ts";
import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import useCells from "@/components/ui/dither/useCells.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { checkedWhen, latencyText } from "../utils/index.ts";
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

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
	className?: string;
};

/**
 * A source's last 24 checks as a lane of dithered ink, with a readout of the check under the pointer: when it ran and how it went.
 *
 * Trap: the inks are read from the canvas's own `color` and two hidden marks, so a palette, theme or mode change recolours the lane by itself.
 *
 * @example
 * ```tsx
 * <LaneChart name="Nyaa" tone="ok" slots={slots} checks={checks} checking={false} rows={11} keyboard />
 * ```
 */
export default function LaneChart({ name, tone, slots, checks, checking, rows, keyboard = false, className }: LaneChartProps): ReactNode {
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
		rows,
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

	/** ←/→ step, Page keys jump six, Home/End go to the oldest and the newest, Escape lets go. */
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
			<span ref={paperRef} hidden className="text-foreground" />
			{hover !== null && (
				<span
					aria-hidden
					className="absolute -inset-y-1 rounded-[3px] bg-foreground/10"
					style={{ left: `${(hover / LANE_SLOTS) * 100}%`, width: `${100 / LANE_SLOTS}%` }}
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
