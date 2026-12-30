import { useEffect, useRef, useState, type ReactNode } from "react";
import { clockText } from "@/components/session/utils/players.ts";
import { cn, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { barFramesOptions } from "@/api/Library/index.ts";
import { useQuery } from "@tanstack/react-query";

/** They are made coarse to fine: when one is not there yet, one of these is. */
const COARSE = 8;
/** As near to the edge as the middle comes: the half of the picture, or of the time when it stands alone. */
const HALF = { picture: 104, time: 30 };

type SeekPreviewProps = {
	/** `null`: a video that is not in the Library. It has only the time. */
	fileId: number | null;
	durationS: number;
	/** Where the pictures stop being clear (F46). `null`: nowhere. */
	clearTo: (() => number) | null;
};

/**
 * What is at the pointer on the seek bar (D-93): the time, and a small picture of that moment. It listens to the element it is in.
 *
 * @example
 * ```tsx
 * <SeekPreview fileId={12} durationS={1440} clearTo={null} />
 * ```
 */
export default function SeekPreview({ fileId, durationS, clearTo }: SeekPreviewProps): ReactNode {
	// Refs
	const rootRef = useRef<HTMLDivElement>(null);

	// State
	const [at, setAt] = useState<{ x: number; wide: number } | null>(null);
	const [shown, setShown] = useState<string | null>(null);

	// Hooks
	const { data: frames } = useQuery({ ...barFramesOptions(fileId ?? 0), enabled: fileId !== null && isTauriRuntime() });

	// Constants
	const toS = at ? (at.x / at.wide) * durationS : 0;
	const base = frames?.base ?? null;
	const picture = base !== null && shown?.startsWith(base) ? shown : null;
	const half = picture ? HALF.picture : HALF.time;
	const veiled = at !== null && clearTo !== null && toS > clearTo();
	const step = at && frames ? Math.floor(toS / frames.stepS) : null;

	// Effects
	useEffect(() => {
		const bar = rootRef.current?.parentElement;
		if (!bar) return;
		const move = (event: PointerEvent): void => {
			const box = bar.getBoundingClientRect();
			setAt({ x: Math.min(box.width, Math.max(0, event.clientX - box.left)), wide: box.width });
		};
		const leave = (): void => setAt(null);
		bar.addEventListener("pointermove", move);
		bar.addEventListener("pointerleave", leave);
		return (): void => {
			bar.removeEventListener("pointermove", move);
			bar.removeEventListener("pointerleave", leave);
		};
	}, []);

	useEffect(() => {
		if (base === null || step === null) return;
		let live = true;
		// The one before stays until this one is there.
		const attempt = (every: number): void => {
			const url = `${base}${String(step - (step % every))}`;
			const image = new Image();
			image.onload = (): void => {
				if (live) setShown(url);
			};
			image.onerror = (): void => {
				if (!live) return;
				if (every < COARSE) attempt(every * 2);
				else setShown(null);
			};
			image.src = url;
		};
		attempt(1);
		return (): void => {
			live = false;
		};
	}, [base, step]);

	return (
		<div aria-hidden ref={rootRef} className="pointer-events-none absolute inset-0">
			{at && (
				<div
					data-seek-preview
					style={{ left: Math.min(Math.max(at.x, half), Math.max(half, at.wide - half)) }}
					className="absolute bottom-full z-10 mb-3 flex -translate-x-1/2 flex-col items-center gap-1.5"
				>
					{picture && (
						<span className="block w-52 overflow-hidden rounded-lg bg-black shadow-xl ring-1 ring-white/25">
							<img alt="" src={picture} className={cn("block w-full max-w-none", veiled && "scale-115 blur-md")} />
						</span>
					)}
					<span className="rounded-full bg-black/80 px-2.5 py-0.5 text-[13px] font-semibold text-white tabular-nums">{clockText(toS)}</span>
				</div>
			)}
		</div>
	);
}
