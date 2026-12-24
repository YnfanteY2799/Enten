import { paintRiver, RIVER_LAG_MS, RIVER_WINDOW_MS, riverLevel, riverScale, speedAt } from "../utils/river.ts";
import { useRef, useState, type PointerEvent, type ReactNode, type RefObject } from "react";
import { quietColumn } from "../utils/useHeroStage.ts";
import { paintDrift } from "@/components/ui/dither/drift.ts";
import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { BYTES_PER_MB, cn } from "@/utils/functions/helpers.ts";
import { mbpsValue } from "../utils/index.ts";

import type { ThroughputSample } from "@/stores/transfersStore.ts";
import type { HeroStage } from "../utils/useHeroStage.ts";
import type { RiverWeather } from "./RiverSky.tsx";

type SpeedRiverProps = {
	samples: ReadonlyArray<ThroughputSample>;
	/** The fastest download of the last minute: it sets the scale. */
	peakBps: number;
	downloadBps: number;
	/** `null` until the card has been measured. */
	stage: HeroStage | null;
	plotRef: RefObject<HTMLDivElement | null>;
	/** The sky's light, and what the season drops on the water. */
	weatherRef: RefObject<RiverWeather | null>;
};

/** What the painter keeps between frames. */
type RiverState = { scaleBps: number; flow: number; time: number };

/** Card pixels to a `top` inside the plot, which ends where the deep water starts. */
function plotTop(stage: HeroStage, y: number): string {
	return `calc(100% - ${stage.deep - y}px)`;
}

/**
 * The last minute of speed as a river of ordered-dither ink, across the whole card and down into the controls. The koi swim under it.
 *
 * Trap: the canvas is laid over the nearest positioned ancestor, not over this figure, and sits at `-z-5`: above the koi, below every label.
 * Trap: colours are read on every frame from the legend's marks and the canvas's own `color` (the deep water), so a palette, theme or mode change
 * needs no extra wiring.
 *
 * @example
 * ```tsx
 * <SpeedRiver samples={samples} peakBps={peakBps} downloadBps={downloadBps} stage={stage} plotRef={plotRef} weatherRef={weatherRef} />
 * ```
 */
export default function SpeedRiver({ samples, peakBps, downloadBps, stage, plotRef, weatherRef }: SpeedRiverProps): ReactNode {
	// Refs
	const networkRef = useRef<HTMLSpanElement>(null);
	const sharingRef = useRef<HTMLSpanElement>(null);
	const stateRef = useRef<RiverState>({ scaleBps: 0, flow: 0, time: 40 });

	// State
	/** Where the pointer is, 0 (a minute ago) to 1 (now). */
	const [hover, setHover] = useState<number | null>(null);

	// Constants
	const cell = stage?.cell ?? 1;
	const cols = Math.ceil((stage?.width ?? 0) / cell);
	const rows = Math.ceil((stage?.height ?? 0) / cell);
	const scaleBps = riverScale(peakBps);

	// Hooks
	const t = useT();
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 15,
		paint: (image, { canvas, elapsed, rgb }) => {
			if (!stage || !networkRef.current || !sharingRef.current) return;
			const state = stateRef.current;
			const weather = weatherRef.current;
			const cells = (px: number): number => Math.round(px / cell);
			// A new top of the scale is eased in, so the whole river never jumps at once.
			state.scaleBps = state.scaleBps === 0 || elapsed === 0 ? scaleBps : state.scaleBps + (scaleBps - state.scaleBps) * Math.min(1, elapsed * 4);
			state.flow += elapsed * (0.7 + 2.3 * Math.min(1, downloadBps / scaleBps));
			state.time += elapsed;
			const marks = { left: cells(stage.left), right: cells(stage.right), top: cells(stage.top), zero: cells(stage.zero), deep: cells(stage.deep) };
			const surface = paintRiver(image, {
				samples,
				flow: state.flow,
				scaleBps: state.scaleBps,
				now: Date.now() - RIVER_LAG_MS,
				deepWater: rgb(getComputedStyle(canvas).color),
				upload: rgb(getComputedStyle(sharingRef.current).backgroundColor),
				download: rgb(getComputedStyle(networkRef.current).backgroundColor),
				light: weather === null ? null : { x: cells(weather.light.x), color: rgb(weather.light.color) },
				stage: marks,
			});
			if (weather === null) return;
			const { kind, count, colors } = weather.drift;
			paintDrift(image, { kind, count, surface, stage: marks, time: state.time, colors: colors.map(rgb), quietFrom: quietColumn(stage) });
		},
	});

	// Functions
	function onPointerMove(event: PointerEvent<HTMLDivElement>): void {
		const box = event.currentTarget.getBoundingClientRect();
		setHover(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)));
	}

	return (
		<figure className="m-0 min-w-0" aria-label={t("downloads.hero.chart", { speed: mbpsValue(downloadBps), peak: mbpsValue(peakBps) })}>
			<canvas
				ref={canvasRef}
				aria-hidden
				className="pointer-events-none absolute top-0 left-0 -z-5 text-(--deep-water) [image-rendering:pixelated]"
				style={{ width: cols * cell, height: rows * cell }}
			/>
			<div ref={plotRef} onPointerMove={onPointerMove} onPointerLeave={(): void => setHover(null)} className="relative h-62 touch-pan-y @max-[40rem]:h-52">
				{stage !== null && (
					<div aria-hidden className="pointer-events-none absolute inset-0">
						{peakBps > 0 && (
							<span
								className="absolute left-0 -translate-y-full pb-1 text-[11.5px] leading-none text-foreground/75 tabular-nums"
								style={{ top: plotTop(stage, stage.top) }}
							>
								{t("downloads.controls.mbps", { n: Number((scaleBps / BYTES_PER_MB).toFixed(1)) })}
							</span>
						)}
						{hover !== null && <RiverReadout share={hover} samples={samples} scaleBps={scaleBps} stage={stage} />}
					</div>
				)}
			</div>
			<figcaption className="grid grid-cols-[1fr_auto_1fr] items-center pt-1 text-[12px] text-foreground/75">
				<span>{t("downloads.hero.ago", { s: RIVER_WINDOW_MS / 1000 })}</span>
				<span className="flex items-center gap-4">
					<span className="flex items-center gap-1.5">
						<span ref={networkRef} aria-hidden className="size-1.5 bg-primary" />
						{t("downloads.hero.network")}
					</span>
					<span className="flex items-center gap-1.5">
						<span ref={sharingRef} aria-hidden className="h-0.75 w-3 bg-emerald-600 dark:bg-emerald-500" />
						{t("downloads.hero.sharingLabel")}
					</span>
				</span>
				<span className="text-right">{t("downloads.hero.now")}</span>
			</figcaption>
		</figure>
	);
}

type RiverReadoutProps = { share: number; samples: ReadonlyArray<ThroughputSample>; scaleBps: number; stage: HeroStage };

/** Crosshair and both speeds at the moment under the pointer. */
function RiverReadout({ share, samples, scaleBps, stage }: RiverReadoutProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const ago = (1 - share) * RIVER_WINDOW_MS;
	const at = Date.now() - RIVER_LAG_MS - ago;
	const down = speedAt(samples, at, "downloadBps");
	const up = speedAt(samples, at, "uploadBps");
	const seconds = Math.round(ago / 1000);

	return (
		<div className="absolute inset-y-0" style={{ left: `${share * 100}%` }}>
			<div className="absolute top-0 w-px bg-foreground/40" style={{ bottom: stage.deep - stage.zero }} />
			<div
				className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 border-2 border-card bg-primary"
				style={{ top: plotTop(stage, riverLevel(down, scaleBps, stage.top, stage.zero)) }}
			/>
			<div
				className={cn(
					"absolute top-1 w-max rounded-lg border border-border bg-popover px-2.5 py-1.5 text-[11.5px] text-muted-foreground shadow-md",
					share > 0.5 ? "right-3" : "left-3",
				)}
			>
				<p className="tabular-nums">{seconds === 0 ? t("downloads.hero.now") : t("downloads.hero.ago", { s: seconds })}</p>
				<p className="flex items-center gap-1.5">
					<span className="h-0.5 w-2.5 bg-primary" />
					<b className="font-semibold text-foreground tabular-nums">{t("downloads.controls.mbps", { n: mbpsValue(down) })}</b> {t("downloads.hero.network")}
				</p>
				<p className="flex items-center gap-1.5">
					<span className="h-0.5 w-2.5 bg-emerald-600 dark:bg-emerald-500" />
					<b className="font-semibold text-foreground tabular-nums">{t("downloads.controls.mbps", { n: mbpsValue(up) })}</b> {t("downloads.hero.sharingLabel")}
				</p>
			</div>
		</div>
	);
}
