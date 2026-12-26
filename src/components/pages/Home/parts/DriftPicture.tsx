import { m, useInView, useReducedMotion } from "motion/react";
import { useRef, type ReactNode } from "react";

/** Off the middle on each side, in percent of the picture, which is a quarter wider than the card. */
const REACH = 9;

/**
 * The picture of a *Drift* card: wider than the card, and panning over it from one side to the other and back, slowly. It lies under the
 * words of a `WideCard`. Under reduced motion it stands in the middle.
 *
 * Trap: it starts from a change of `animate`, never from `initial`. The page Enten opens on skips every `initial` (`PageTransition`), and the
 * picture would stand still at the far end.
 *
 * @example
 * ```tsx
 * <DriftPicture index={0}><Cover wide item={item} className="size-full" /></DriftPicture>
 * ```
 */
export default function DriftPicture({ index, children }: { index: number; children: ReactNode }): ReactNode {
	// Refs
	const hostRef = useRef<HTMLSpanElement>(null);

	// Hooks
	const seen = useInView(hostRef);
	const reduced = Boolean(useReducedMotion());

	// Constants
	const from = index % 2 === 0 ? -REACH : REACH;
	const pans = seen && !reduced;

	return (
		<span ref={hostRef} aria-hidden className="absolute inset-0 -z-10 block">
			<m.span
				initial={false}
				className="absolute inset-x-[-12.5%] inset-y-[-4%] block"
				// As one `transform` that runs back in `reverse`, so the browser runs it without the page's help.
				animate={{ transform: `translateX(${reduced ? 0 : pans ? -from : from}%)` }}
				transition={pans ? { duration: 13 + (index % 3) * 3, ease: "easeInOut", repeat: Number.POSITIVE_INFINITY, repeatType: "reverse" } : { duration: 0 }}
			>
				{children}
			</m.span>
		</span>
	);
}
