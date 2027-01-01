import { m, useMotionValueEvent, useTransform, type MotionValue } from "motion/react";
import { clockText } from "@/components/session/utils/players.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useRef, useState, type ReactNode } from "react";
import { MARK_SHORT } from "../utils/words.ts";
import SeekPreview from "./SeekPreview.tsx";

import type { Part } from "../utils/useCapture.ts";
import type { Chapter, SkipMark, WatchState } from "@/api/Player/index.ts";

type SeekBarProps = {
	position: MotionValue<number>;
	durationS: number;
	/** `null`: it is not in the Library. */
	fileId: number | null;
	marks: ReadonlyArray<SkipMark>;
	chapters: ReadonlyArray<Chapter>;
	/** The part that plays again and again. */
	loop: WatchState["loop"];
	/** The part that is marked for a clip. */
	part: Part;
	/** What is here of a download, both ends 0 to 1. Left out: all of it. */
	arrived?: ReadonlyArray<[number, number]>;
	/** The spoiler shield counts: the pictures past the furthest point that was played are blurred. */
	shielded: boolean;
	onSeek: (toS: number) => void;
};

/**
 * The bar with the opening, the ending and the chapters on it. What moves is drawn without React: it changes four times a second.
 *
 * Why the range input: it brings the keys, the drag and what a screen reader says. It is there, only not to be seen.
 *
 * @example
 * ```tsx
 * <SeekBar position={position} durationS={1440} fileId={12} marks={marks} chapters={chapters} loop={loop} part={part} shielded={false} onSeek={seek} />
 * ```
 */
export default function SeekBar({ position, durationS, fileId, marks, chapters, loop, part: taken, arrived, shielded, onSeek }: SeekBarProps): ReactNode {
	// Refs
	const inputRef = useRef<HTMLInputElement>(null);
	const [startedAt] = useState<number>(() => position.get());
	const furthest = useRef<number>(startedAt);

	// Hooks
	const t = useT();
	const part = useTransform(position, (now) => (durationS > 0 ? Math.min(1, now / durationS) : 0));
	const left = useTransform(part, (one) => `${String(one * 100)}%`);

	useMotionValueEvent(position, "change", (now) => {
		furthest.current = Math.max(furthest.current, now);
		const input = inputRef.current;
		if (!input) return;
		input.value = String(now);
		input.setAttribute("aria-valuetext", spoken(now));
	});

	// Functions
	function spoken(now: number): string {
		return t("watch.seek.at", { at: clockText(now), length: clockText(durationS) });
	}

	return (
		<div data-seek className="group/seek relative mb-3 h-6">
			<div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 overflow-hidden rounded-full bg-white/30">
				{arrived?.map(([from, to]) => (
					<span
						aria-hidden
						data-arrived
						key={from}
						style={{ left: `${String(from * 100)}%`, width: `${String((to - from) * 100)}%` }}
						className="absolute inset-y-0 bg-white/45"
					/>
				))}
				<m.div style={{ scaleX: part }} className="relative h-full origin-left bg-primary" />
			</div>
			{chapters.map(
				({ startS }) =>
					startS > 0 &&
					startS < durationS && (
						<span
							aria-hidden
							key={startS}
							style={{ left: `${String((startS / durationS) * 100)}%` }}
							className="absolute top-1/2 h-1 w-0.5 -translate-1/2 bg-black/70"
						/>
					),
			)}
			{marks.map(({ type, startS, endS, confirmed }) => (
				<div
					key={`${type}-${String(startS)}`}
					style={{ left: `${String((startS / durationS) * 100)}%`, width: `${String(((endS - startS) / durationS) * 100)}%` }}
					className={cn("absolute top-1/2 h-2.5 min-w-1 -translate-y-1/2 rounded-sm bg-amber-300/60", !confirmed && "bg-amber-300/25")}
				>
					<span aria-hidden className="absolute -top-4 left-0 text-[10px] font-bold text-amber-200">
						{MARK_SHORT[type]}
						{!confirmed && "?"}
					</span>
				</div>
			))}
			{loop.fromS !== null && (
				<div
					data-loop
					aria-hidden
					style={{ left: `${String((loop.fromS / durationS) * 100)}%`, width: `${String((((loop.toS ?? loop.fromS) - loop.fromS) / durationS) * 100)}%` }}
					className="absolute top-1/2 h-4 min-w-0.5 -translate-y-1/2 border-x-2 border-white bg-white/25"
				/>
			)}
			{(taken.fromS !== null || taken.toS !== null) && (
				<div
					data-part
					aria-hidden
					style={{
						left: `${String(((taken.fromS ?? taken.toS ?? 0) / durationS) * 100)}%`,
						width: `${String((((taken.toS ?? taken.fromS ?? 0) - (taken.fromS ?? taken.toS ?? 0)) / durationS) * 100)}%`,
					}}
					className="absolute top-1/2 h-4 min-w-0.5 -translate-y-1/2 border-x-2 border-sky-300 bg-sky-300/30"
				/>
			)}
			<m.div
				style={{ left }}
				className="pointer-events-none absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow group-focus-within/seek:ring-2 group-focus-within/seek:ring-white group-focus-within/seek:ring-offset-2 group-focus-within/seek:ring-offset-black"
			/>
			<input
				min={0}
				step={0.1}
				type="range"
				ref={inputRef}
				max={durationS}
				aria-label={t("watch.seek")}
				defaultValue={position.get()}
				onInput={(event): void => onSeek(Number(event.currentTarget.value))}
				onKeyDown={(event): void => {
					// A tenth of a second at a time is of no use: the page moves by ten.
					const by = { ArrowLeft: -10, ArrowRight: 10 }[event.key];
					if (by === undefined) return;
					event.preventDefault();
					onSeek(position.get() + by);
				}}
				className="absolute inset-0 m-0 size-full cursor-pointer opacity-0"
			/>
			<SeekPreview fileId={fileId} durationS={durationS} clearTo={shielded ? (): number => furthest.current : null} />
		</div>
	);
}
