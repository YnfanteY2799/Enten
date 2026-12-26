import { m, useInView, useReducedMotion, type Transition } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import { useRef, type ReactNode } from "react";

type FoilPictureProps = {
	/** Its place in the section: the light reaches each card a little after the one before. */
	index: number;
	className?: string;
	children: ReactNode;
};

/** Where the band of light waits, and where it goes: off the card on each side. */
const BEFORE = "translateX(-130%) skewX(-16deg)";
const AFTER = "translateX(330%) skewX(-16deg)";

/**
 * The picture of a *Foil* card, as a rare trading card: a sheen in every colour, stronger under the pointer, and a band of light that runs
 * over it now and then. Under reduced motion only the sheen is left.
 *
 * Trap: the band starts from a change of `animate`, never from `initial`, for the reason in `DriftPicture`.
 *
 * @example
 * ```tsx
 * <FoilPicture index={0}><Cover item={item} className="aspect-2/3 w-full" /></FoilPicture>
 * ```
 */
export default function FoilPicture({ index, className, children }: FoilPictureProps): ReactNode {
	// Refs
	const hostRef = useRef<HTMLSpanElement>(null);

	// Hooks
	const seen = useInView(hostRef);
	const reduced = Boolean(useReducedMotion());

	const transition: Transition = seen
		? { duration: 5.7, times: [0, 0.26, 1], ease: "easeInOut", delay: 0.8 + index * 0.22, repeat: Number.POSITIVE_INFINITY }
		: { duration: 0 };

	return (
		<span
			ref={hostRef}
			className={cn(
				"relative isolate block overflow-hidden rounded-(--pic,18px) shadow-[0_14px_30px_-20px_rgb(0_0_0/0.55)] ring-[1.5px] ring-amber-200/60",
				className,
			)}
		>
			{children}
			<span
				aria-hidden
				className="pointer-events-none absolute inset-0 bg-[linear-gradient(118deg,#ff7ac8,#ffd95e_22%,#7dffb8_42%,#62c4ff_62%,#c08bff_82%,#ff7ac8)] opacity-35 mix-blend-soft-light transition-opacity duration-500 group-hover/card:opacity-90"
			/>
			{!reduced && (
				<m.span
					aria-hidden
					initial={false}
					// As one `transform` that waits at its end, so the browser runs it without the page's help. A `repeatDelay` would not let it.
					animate={{ transform: seen ? [BEFORE, AFTER, AFTER] : BEFORE }}
					transition={transition}
					className="pointer-events-none absolute inset-y-0 left-0 w-2/5 bg-[linear-gradient(90deg,transparent,rgb(255_255_255/0.5),transparent)]"
				/>
			)}
		</span>
	);
}
