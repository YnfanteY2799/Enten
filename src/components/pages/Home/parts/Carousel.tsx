import { useLayoutEffect, useRef, useState, type FocusEvent, type ReactNode } from "react";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useReducedMotion } from "motion/react";

type CarouselProps = {
	/** Names the row for screen readers. */
	label: string;
	/** `<li>` elements that do not shrink. */
	children: ReactNode;
};

/** Share of the row one press of an arrow moves: a card stays in view, so you keep your place. */
const STEP = 0.8;

const ARROW = cn(
	FOCUS_RING,
	"absolute top-1/2 z-10 grid size-10 -translate-y-1/2 place-items-center rounded-full border border-border bg-card text-foreground shadow-[0_10px_24px_-12px_rgb(0_0_0/0.6)] transition-colors hover:bg-muted",
);

/**
 * A row you scroll sideways. Arrows appear on the side that has more, for a mouse without a sideways wheel; the keyboard moves through the
 * cards themselves.
 *
 * @example
 * ```tsx
 * <Carousel label="Continue watching"><li className="w-80 shrink-0">{card}</li></Carousel>
 * ```
 */
export default function Carousel({ label, children }: CarouselProps): ReactNode {
	// Refs
	const rowRef = useRef<HTMLUListElement>(null);

	// State
	const [more, setMore] = useState({ back: false, on: false });

	// Hooks
	const t = useT();
	const reduced = Boolean(useReducedMotion());

	// Functions
	function measure(): void {
		const row = rowRef.current;
		if (!row) return;
		const back = row.scrollLeft > 4;
		const on = row.scrollLeft + row.clientWidth < row.scrollWidth - 4;
		setMore((prev) => (prev.back === back && prev.on === on ? prev : { back, on }));
	}

	function go(direction: -1 | 1): void {
		const row = rowRef.current;
		row?.scrollBy({ left: direction * row.clientWidth * STEP, behavior: reduced ? "auto" : "smooth" });
	}

	/** Tab leaves a card that is half in sight where it is, and the row would cut its focus ring. */
	function onFocus({ target }: FocusEvent<HTMLElement>): void {
		if (target.matches(":focus-visible")) target.closest("li")?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}

	// Effects
	// biome-ignore lint/correctness/useExhaustiveDependencies: other cards can change what fits.
	useLayoutEffect(() => {
		const row = rowRef.current;
		if (!row) return;
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(row);
		return (): void => observer.disconnect();
	}, [children]);

	return (
		<div className="relative">
			{/* Padded and pulled back out, or the row cuts off the cards' shadows and focus rings. In the magazine it ends where the rule over it ends.
			    It does not snap while the keyboard is in it: snapping pulls the card `onFocus` brought in half out again. */}
			<ul
				ref={rowRef}
				aria-label={label}
				onFocus={onFocus}
				onScroll={measure}
				className="-mx-2 -mt-3 -mb-10 flex snap-x scroll-px-2 scrollbar-none list-none gap-4 overflow-x-auto overscroll-x-contain px-2 pt-3 pb-10 *:snap-start in-data-[design=magazine]:mr-0 in-data-[design=magazine]:pr-0.5 has-focus-visible:snap-none"
			>
				{children}
			</ul>
			{more.back && (
				<button type="button" data-looks tabIndex={-1} aria-label={t("home.carousel.back")} onClick={(): void => go(-1)} className={cn(ARROW, "left-1")}>
					<CaretLeftIcon aria-hidden weight="bold" className="size-4" />
				</button>
			)}
			{more.on && (
				<button type="button" data-looks tabIndex={-1} aria-label={t("home.carousel.on")} onClick={(): void => go(1)} className={cn(ARROW, "right-1")}>
					<CaretRightIcon aria-hidden weight="bold" className="size-4" />
				</button>
			)}
		</div>
	);
}
