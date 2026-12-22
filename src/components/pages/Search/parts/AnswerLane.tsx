import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { paintAnswerLine, type LaneInk } from "../utils/answerLine.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useRef, type ReactNode } from "react";

type AnswerLaneProps = {
	name: string;
	/** Two letters for the tile. */
	monogram: string;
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
const ROWS = 8;

/** Tile colour per ink, like the Sources page tiles: primary when it answered, red when it did not. Square, like the source chips. */
const TILE: Record<LaneInk, string> = {
	asking: "bg-foreground/8 text-foreground",
	answered: "bg-primary text-primary-foreground",
	failed: "bg-red-600 text-white",
	usual: "bg-primary/15 text-foreground",
	none: "bg-foreground/8 text-foreground",
};

/**
 * One source's row in the answer chart: its name and reading over a lane of dithered ink that reaches its time on the shared scale.
 *
 * Trap: the scale changes while a search runs. A live lane eases to the new scale on its own loop; a settled one is painted once per render.
 *
 * @example
 * ```tsx
 * <AnswerLane name="Nyaa (RSS)" monogram="Ny" ink="answered" ms={820} startedAt={t0} scaleMs={2000} live={false} value="0.8 s · 42 rows" />
 * ```
 */
export default function AnswerLane({ name, monogram, ink, ms, startedAt, scaleMs, live, value, onTest }: AnswerLaneProps): ReactNode {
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
		<li className="flex flex-col gap-1.5">
			<div className="flex min-h-7 items-center justify-between gap-3 text-[13px]">
				<span className="flex min-w-0 items-center gap-2">
					<span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-[5px] font-heading text-[10px] font-bold", TILE[ink])}>
						{monogram}
					</span>
					<span className="truncate font-medium text-foreground">{name}</span>
				</span>
				<span className="flex shrink-0 items-center gap-2.5">
					<span className="text-muted-foreground tabular-nums">{value}</span>
					{onTest !== undefined && (
						<button
							type="button"
							aria-disabled={ink === "asking"}
							aria-label={t("search.answers.testLabel", { name })}
							onClick={(): void => {
								if (ink !== "asking") onTest();
							}}
							className={cn(
								"h-7 rounded-lg border border-border/80 bg-background/60 px-2.5 text-[12px] font-medium transition-colors",
								ink === "asking" ? "cursor-default text-muted-foreground" : "text-foreground hover:border-primary/50 hover:bg-primary/10",
							)}
						>
							{t(ink === "asking" ? "search.answers.testing" : "search.answers.test")}
						</button>
					)}
				</span>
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
