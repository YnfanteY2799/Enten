import type { ReactNode } from "react";

/**
 * What a cover says about itself, laid over it: its place where the order is yours, and how far you are along its foot. Decorative: the
 * caption says both.
 *
 * @example
 * ```tsx
 * <span className="relative block overflow-hidden"><Cover item={item} /><CardMarks place={1} progress={0.4} /></span>
 * ```
 */
export default function CardMarks({ place, progress }: { place?: number; progress?: number }): ReactNode {
	return (
		<>
			{place !== undefined && (
				<span
					aria-hidden
					className="absolute top-0 left-0 grid h-9 min-w-9 place-items-center rounded-br-[14px] bg-card px-2 font-heading text-[17px] leading-none font-bold text-primary tabular-nums"
				>
					{place}
				</span>
			)}
			{progress !== undefined && progress > 0 && (
				<span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-black/45">
					<span className="block h-full origin-left bg-primary" style={{ transform: `scaleX(${progress})` }} />
				</span>
			)}
		</>
	);
}
