import { diskStatus } from "@/api/Torrents/index.ts";
import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { cn, formatSizeBytes, isTauriRuntime } from "@/utils/functions/helpers.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { useRef, type ReactNode } from "react";
import { paintTide } from "../utils/tide.ts";
import WidgetCard from "./WidgetCard.tsx";

import type { HomeBlock } from "@/api/Home/index.ts";

const REFRESH_MS = 60_000;
const BYTES_PER_GB = 1024 ** 3;

/** The drive as a tank: ink as high as it is full. */
function Tank({ level, low }: { level: number; low: boolean }): ReactNode {
	// Refs
	const timeRef = useRef<number>(0);

	// Hooks
	const { hostRef, cols, rows, cell } = useCells(3);
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 12,
		paint: (image, { canvas, elapsed, rgb }) => {
			timeRef.current += elapsed;
			paintTide(image, { time: timeRef.current, level, ink: rgb(getComputedStyle(canvas).color), phase: 0 });
		},
	});

	return (
		<div
			ref={hostRef}
			aria-hidden
			className="relative h-full min-h-32 w-[clamp(4rem,24cqw,8rem)] shrink-0 overflow-hidden rounded-(--pic,16px) bg-foreground/5 ring-1 ring-foreground/12 ring-inset"
		>
			<canvas
				ref={canvasRef}
				className={cn("absolute bottom-0 left-0 [image-rendering:pixelated]", low ? "text-destructive" : "text-primary")}
				style={{ width: cols * cell, height: rows * cell }}
			/>
		</div>
	);
}

/**
 * The room left on the drive downloads land on, how full it is, and what Enten keeps free.
 *
 * @example
 * ```tsx
 * <WidgetStorage block={block} />
 * ```
 */
export default function WidgetStorage({ block }: { block: HomeBlock }): ReactNode {
	// Hooks
	const t = useT();
	// The same answer Downloads keeps.
	const { data } = useQuery({ queryKey: ["disk-status"], queryFn: diskStatus, enabled: isTauriRuntime(), refetchInterval: REFRESH_MS });

	if (!data) return <WidgetCard block={block}>{null}</WidgetCard>;

	const { freeGb, totalGb, reserveGb } = data;
	const size = (gb: number): string => formatSizeBytes(gb * BYTES_PER_GB);
	const low = freeGb <= reserveGb;
	const used = totalGb > 0 ? Math.min(1, Math.max(0, 1 - freeGb / totalGb)) : 0;
	return (
		<WidgetCard block={block} className="flex-row items-stretch gap-5">
			<div className="flex min-w-0 flex-1 flex-col justify-end">
				<p className="font-heading text-[clamp(1.75rem,11cqw,3rem)] leading-none font-bold tabular-nums">{size(freeGb)}</p>
				<p className="mt-2 text-[13.5px] text-foreground/80 tabular-nums">{t("home.widget.storage.free", { total: size(totalGb) })}</p>
				<p className={cn("mt-1 text-[12.5px] text-pretty tabular-nums", low ? "font-medium text-destructive" : "text-muted-foreground")}>
					{t(low ? "home.widget.storage.low" : "home.widget.storage.kept", { size: size(reserveGb) })}
				</p>
			</div>
			<Tank level={used} low={low} />
		</WidgetCard>
	);
}
