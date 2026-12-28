import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import useUnitFraction from "../utils/useUnitFraction.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { m, useReducedMotion } from "motion/react";
import { unitLabel } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { Unit } from "@/api/Library/index.ts";

/** More than this and a piece would be thinner than its gap: then it is one bar. */
const MOST_PIECES = 160;
/** The whole of it fills in this long, in milliseconds. */
const SWEEP_MS = 620;

/** One piece: full once watched, half way in the middle of it, and tinted when its file is waiting here. */
function Piece({ unit, lit, delay, near }: { unit: Unit; lit: boolean; delay: number; near: boolean }): ReactNode {
	const { state, progress } = unit;
	const coming = useUnitFraction(unit.download);
	const part = state === "watched" ? 1 : state === "in_progress" ? (progress?.fraction ?? 0) : 0;
	return (
		<span
			className={cn(
				"relative min-w-px flex-1 overflow-hidden rounded-[3px] transition-[scale,background-color] duration-200 motion-reduce:transition-none",
				near && "scale-y-160",
				state === "on_disk" || state === "in_progress" ? "bg-primary/32" : state === "upcoming" ? "bg-foreground/6" : "bg-foreground/14",
			)}
		>
			{state === "downloading" && <span className="absolute inset-0 origin-left bg-primary/45" style={{ transform: `scaleX(${String(coming)})` }} />}
			<span
				style={{ transform: `scaleX(${String(lit ? part : 0)})`, transitionDelay: `${String(delay)}ms` }}
				className="absolute inset-0 origin-left bg-primary transition-transform duration-300 ease-out motion-reduce:transition-none"
			/>
		</span>
	);
}

/**
 * The whole series as one line, a piece for each episode, chapter or volume: what is watched, what waits on the disk, what comes and what is not
 * out. It fills piece by piece. Pointing at a piece names it, and a press picks it.
 *
 * It is a drawing of the list below it, so a screen reader gets the count and not the line.
 *
 * @example
 * ```tsx
 * <ProgressTrack page={page} />
 * ```
 */
export default function ProgressTrack({ page }: { page: SeriesPageModel }): ReactNode {
	const { units, done, total, select, detail } = page;

	// Refs
	const trackRef = useRef<HTMLDivElement>(null);

	// State
	const [lit, setLit] = useState<boolean>(false);
	const [near, setNear] = useState<number | null>(null);
	/** Where the last change began, so only the new pieces wait for each other. */
	const [wave, setWave] = useState<{ from: number; done: number; finished: number }>({ from: 0, done, finished: 0 });

	// Hooks
	const { t } = useIntl();
	const reduce = Boolean(useReducedMotion());

	// Constants
	const known = Math.max(total ?? 0, units.length);
	const pieces = units.length > 1 && units.length <= MOST_PIECES && units.length >= (total ?? 0);
	const step = Math.min(34, SWEEP_MS / Math.max(1, units.length));
	const shown = near === null ? null : (units[near] ?? null);
	if (wave.done !== done) setWave({ from: Math.min(wave.done, done), done, finished: wave.finished + Number(known > 0 && done >= known && wave.done < known) });

	// Effects
	useEffect(() => {
		const frame = window.requestAnimationFrame(() => setLit(true));
		return (): void => window.cancelAnimationFrame(frame);
	}, []);

	// Functions
	function at(event: PointerEvent): number | null {
		const box = trackRef.current?.getBoundingClientRect();
		if (!box || !pieces) return null;
		return Math.min(units.length - 1, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * units.length)));
	}

	if (known === 0) return null;
	return (
		<div aria-hidden="true" data-progress-track className="relative">
			{shown && near !== null && (
				<span
					style={{ left: `${String(Math.min(94, Math.max(6, ((near + 0.5) / units.length) * 100)))}%` }}
					className="pointer-events-none absolute bottom-full z-10 mb-1 -translate-x-1/2 rounded-full bg-foreground px-3 py-1 text-[12.5px] font-semibold whitespace-nowrap text-background transition-[left] duration-150 ease-out motion-reduce:transition-none"
				>
					{unitLabel(shown, t)} · {t(`series.state.${shown.state}`, { mode: detail.mode })}
				</span>
			)}
			<div
				ref={trackRef}
				onPointerLeave={(): void => setNear(null)}
				onPointerMove={(event): void => setNear(at(event))}
				onPointerUp={(event): void => {
					const unit = units[at(event) ?? -1];
					if (unit && event.button === 0) select(unit, true);
				}}
				className={cn("relative flex h-6 items-center gap-[3px]", pieces && "cursor-pointer", units.length > 60 && "gap-px")}
			>
				{pieces ? (
					units.map((unit, index) => (
						<span key={unit.id} className="flex h-2.5 min-w-px flex-1">
							<Piece unit={unit} lit={lit} near={near === index} delay={reduce ? 0 : Math.max(0, index - wave.from) * step} />
						</span>
					))
				) : (
					<span className="h-2.5 flex-1 overflow-hidden rounded-full bg-foreground/14">
						<span
							style={{ transform: `scaleX(${String(lit ? Math.min(1, done / known) : 0)})` }}
							className="block size-full origin-left rounded-full bg-primary transition-transform duration-700 ease-out motion-reduce:transition-none"
						/>
					</span>
				)}
				{wave.finished > 0 && !reduce && (
					<span key={wave.finished} className="pointer-events-none absolute inset-x-0 inset-y-1.5 overflow-hidden rounded-[3px]">
						<m.span
							initial={{ x: "-40%" }}
							animate={{ x: "110%" }}
							transition={{ duration: 0.9, delay: 0.35, ease: "easeInOut" }}
							className="block h-full w-1/3 bg-linear-to-r from-transparent via-white/80 to-transparent"
						/>
					</span>
				)}
			</div>
		</div>
	);
}
