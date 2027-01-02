import { paintRiver, RIVER_LAG_MS, riverScale } from "@/components/pages/Downloads/utils/river.ts";
import useThroughput, { type Throughput } from "@/components/pages/Downloads/utils/useThroughput.ts";
import { directTransfers, toTransfers, useTransfersStore } from "@/stores/transfersStore.ts";
import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import { formatSpeed } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useMemo, useRef, type ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import WidgetCard from "./WidgetCard.tsx";

import type { HomeBlock } from "@/api/Home/index.ts";

/** How many are named. The rest is a number. */
const NAMED = 2;

/** The last minute of speed, as on Downloads: a river of ink at the foot of the card. */
function River({ samples, peakBps, downloadBps }: Pick<Throughput, "samples" | "peakBps" | "downloadBps">): ReactNode {
	// Refs
	const uploadRef = useRef<HTMLSpanElement>(null);
	const flowRef = useRef<number>(0);

	// Hooks
	const { hostRef, cols, rows, cell } = useCells(3);
	const scaleBps = riverScale(peakBps);
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 15,
		paint: (image, { canvas, elapsed, rgb }) => {
			if (!uploadRef.current) return;
			flowRef.current += elapsed * (0.7 + 2.3 * Math.min(1, downloadBps / scaleBps));
			const ink = rgb(getComputedStyle(canvas).color);
			paintRiver(image, {
				samples,
				scaleBps,
				light: null,
				download: ink,
				deepWater: ink,
				flow: flowRef.current,
				now: Date.now() - RIVER_LAG_MS,
				upload: rgb(getComputedStyle(uploadRef.current).color),
				stage: { left: 0, right: cols, top: 6, zero: Math.round(rows * 0.72), deep: rows },
			});
		},
	});

	return (
		<div ref={hostRef} aria-hidden className="pointer-events-none relative -mx-5 mt-auto -mb-5 max-h-36 min-h-18 flex-1 overflow-hidden opacity-70">
			<canvas
				ref={canvasRef}
				className="absolute bottom-0 left-0 text-primary [image-rendering:pixelated]"
				style={{ width: cols * cell, height: rows * cell }}
			/>
			<span ref={uploadRef} className="text-emerald-600 dark:text-emerald-500" />
		</div>
	);
}

/**
 * What is coming in right now: the speed, the first two by name, and the last minute as a river.
 *
 * @example
 * ```tsx
 * <WidgetDownloads block={block} />
 * ```
 */
export default function WidgetDownloads({ block }: { block: HomeBlock }): ReactNode {
	// Hooks
	const t = useT();
	const { samples, downloadBps, peakBps } = useThroughput();
	const { torrents, stats, direct, directStats } = useTransfersStore(
		useShallow(({ torrents, stats, direct, directStats }) => ({ torrents, stats, direct, directStats })),
	);

	// Memoized Constants
	const moving = useMemo(
		() => [...toTransfers(torrents, stats), ...directTransfers(direct, directStats)].filter((one) => one.state === "downloading"),
		[torrents, stats, direct, directStats],
	);

	// Constants
	const more = moving.length - NAMED;

	return (
		<WidgetCard block={block} more={{ to: "/Downloads", label: t("home.widget.downloads.open") }} className="gap-3">
			<p className="font-heading text-[clamp(1.9rem,11cqw,3rem)] leading-none font-bold tabular-nums">{formatSpeed(downloadBps)}</p>
			{moving.length === 0 ? (
				<p className="text-[13.5px] text-foreground/75">{t("home.widget.downloads.none")}</p>
			) : (
				<ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px]">
					{moving.slice(0, NAMED).map(({ id, title, pct }) => (
						<li key={`${id} ${title}`} className="flex min-w-0 items-baseline gap-3">
							<span title={title} className="min-w-0 flex-1 truncate font-medium">
								{title}
							</span>
							<span className="shrink-0 text-foreground/75 tabular-nums">{pct}%</span>
						</li>
					))}
					{more > 0 && <li className="text-foreground/75">{t("home.widget.downloads.more", { count: more })}</li>}
				</ul>
			)}
			<River samples={samples} peakBps={peakBps} downloadBps={downloadBps} />
		</WidgetCard>
	);
}
