import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { paintAnswerLine, type LaneInk } from "../utils/answerLine.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useRef, type ReactNode } from "react";
import SourceMonogram from "@/components/pages/Sources/parts/SourceMonogram.tsx";
import HealthDot from "@/components/pages/Sources/parts/HealthDot.tsx";
import Chip from "@/components/ui/Chip.tsx";

import type { SourceTone } from "@/components/pages/Sources/utils/index.ts";

type AnswerLaneProps = {
	name: string;
	/** Two letters for the tile. */
	monogram: string;
	/** The chip beside the name (RSS, Torznab…). */
	kind: string | null;
	/** The tile and dot colour, as on the Sources page; `asking` pulses. */
	tone: SourceTone | "asking";
	ink: LaneInk;
	/** The answer time, or the usual time. Ignored while `asking`. */
	ms: number | null;
	/** `performance.now()` when the search or test started: an asking lane grows from it. */
	startedAt: number | null;
	/** Top of the shared time scale. */
	scaleMs: number;
	/** Keep painting every frame: the lane runs, or the scale can still move. */
	live: boolean;
	/** The reading on the right: "0.8 s · 42 rows", "asking…". */
	value: ReactNode;
	/** Asks this one source now. Leave out while a search is running. */
	onTest?: () => void;
};

/** Height of a lane in dither cells of 2px. */
const ROWS = 10;

/**
 * One source's row in the answer chart, laid out like its row on the Sources page: the tile, the name with its kind, and a dot with the
 * reading under it; then a lane of dithered ink that reaches its time on the shared scale.
 *
 * Trap: the scale changes while a search runs. A live lane eases to the new scale on its own loop; a settled one is painted once per render.
 *
 * @example
 * ```tsx
 * <AnswerLane name="Nyaa" monogram="Ny" kind="RSS" tone="ok" ink="answered" ms={820} startedAt={t0} scaleMs={2000} live={false} value="0.8 s · 42 rows" />
 * ```
 */
export default function AnswerLane({ name, monogram, kind, tone, ink, ms, startedAt, scaleMs, live, value, onTest }: AnswerLaneProps): ReactNode {
	// Refs
	const paperRef = useRef<HTMLSpanElement>(null);
	const stateRef = useRef({ time: 0, scale: 0 });

	// Hooks
	const t = useT();
	const { hostRef, cols, cell } = useCells(2);
	const canvasRef = useDitherCanvas({
		cols,
		rows: ROWS,
		fps: 14,
		still: !live,
		paint: (image, { canvas, elapsed, rgb }) => {
			if (!paperRef.current) return;
			const state = stateRef.current;
			state.time += elapsed;
			// A new scale is eased in, so the lanes shrink together instead of jumping.
			state.scale = state.scale === 0 || elapsed === 0 ? scaleMs : state.scale + (scaleMs - state.scale) * Math.min(1, elapsed * 5);
			const at = ink === "asking" ? (startedAt === null ? 0 : performance.now() - startedAt) : (ms ?? 0);
			paintAnswerLine(image, {
				ink,
				time: state.time,
				fraction: Math.min(1, at / state.scale),
				color: rgb(getComputedStyle(canvas).color),
				paper: rgb(getComputedStyle(paperRef.current).color),
			});
		},
	});

	return (
		<li className="flex flex-col gap-2.5">
			<div className="flex items-center gap-3">
				<SourceMonogram label={monogram} tone={tone === "asking" ? "off" : tone} />
				<span className="min-w-0 flex-1">
					<span className="flex min-w-0 items-center gap-2">
						<span className="truncate text-[15px] font-semibold tracking-tight text-foreground">{name}</span>
						{kind && <Chip tone="outline">{kind}</Chip>}
					</span>
					<span className="mt-1 flex min-w-0 items-center gap-2 text-[12.5px] leading-snug text-muted-foreground">
						{tone === "asking" ? <span aria-hidden className="size-2 shrink-0 rounded-full bg-primary motion-safe:animate-pulse" /> : <HealthDot tone={tone} />}
						<span className="truncate tabular-nums">{value}</span>
					</span>
				</span>
				{onTest !== undefined && (
					<button
						type="button"
						aria-disabled={ink === "asking"}
						aria-label={t("search.answers.testLabel", { name })}
						onClick={(): void => {
							if (ink !== "asking") onTest();
						}}
						className={cn(
							"h-8 shrink-0 rounded-full border border-border/80 bg-background/60 px-3.5 text-[12.5px] font-medium transition-colors",
							ink === "asking" ? "cursor-default text-muted-foreground" : "text-foreground hover:border-primary/50 hover:bg-primary/10",
						)}
					>
						{t(ink === "asking" ? "search.answers.testing" : "search.answers.test")}
					</button>
				)}
			</div>
			<div
				ref={hostRef}
				className={cn("relative w-full overflow-hidden", ink === "failed" ? "text-red-600 dark:text-red-400" : "text-primary")}
				style={{ height: ROWS * cell }}
			>
				<span ref={paperRef} hidden className="text-foreground" />
				<canvas ref={canvasRef} aria-hidden className="absolute top-0 left-0 [image-rendering:pixelated]" style={{ width: cols * cell, height: ROWS * cell }} />
			</div>
		</li>
	);
}
