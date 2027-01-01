import { useImperativeHandle, useLayoutEffect, useRef, type ReactNode } from "react";
import { SPREAD_GAP, drawnSizes, readyAround } from "../utils/spreads.ts";
import { useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import useZoom from "../utils/useZoom.ts";
import BarsButton from "./BarsButton.tsx";
import PageImage from "./PageImage.tsx";

import type { ReaderPrefs } from "@/stores/settingsStore.ts";
import type { ViewProps } from "../utils/view.ts";

type PagedViewProps = ViewProps & {
	spreads: ReadonlyArray<ReadonlyArray<number>>;
	/** The spread on the screen. One after the last is the end. */
	index: number;
	rtl: boolean;
	fit: ReaderPrefs["fit"];
	edges: boolean;
	onSide: (side: "left" | "right") => void;
};

const SLIDE_MS = 150;
const SLIDE_PX = 28;

/**
 * One page, or two side by side. The ones around it are drawn already and only hidden, so turning is at once.
 *
 * @example
 * ```tsx
 * <PagedView ref={view} address={address} pages={pages} spreads={spreads} index={0} rtl fit="smart" edges stage={stage} end={card} coming={false} onReady={keep} onSide={turn} onMiddle={toggle} onTrouble={check} />
 * ```
 */
export default function PagedView(props: PagedViewProps): ReactNode {
	// Props
	const { ref, address, pages, spreads, index, rtl, fit, edges, stage, end, coming, onReady, onSide, onMiddle, onTrouble } = props;

	// Refs
	const root = useRef<HTMLDivElement>(null);
	const scroller = useRef<HTMLDivElement>(null);
	const before = useRef<number>(index);

	// Hooks
	const reduce = Boolean(useReducedMotion());
	const { zoom, hand } = useZoom({ root, scroller, of: index, edges, onSide, onMiddle });

	// Constants
	const over = index >= spreads.length;
	const ready = readyAround(spreads, Math.min(index, spreads.length - 1), pages);

	// Effects
	useImperativeHandle(ref, () => ({
		scroll: (forward) => {
			const element = scroller.current;
			if (!element || over) return false;
			const left = forward ? element.scrollHeight - element.clientHeight - element.scrollTop : element.scrollTop;
			// Less than this is only rounding.
			if (left < 8) return false;
			element.scrollBy({ top: (forward ? 0.85 : -0.85) * element.clientHeight, behavior: reduce ? "instant" : "smooth" });
			return true;
		},
		nudge: (down) => scroller.current?.scrollBy({ top: down ? 90 : -90 }),
		goTo: () => undefined,
		glide: () => false,
	}));

	useLayoutEffect(() => {
		const element = scroller.current;
		const back = index < before.current;
		const turned = index !== before.current;
		before.current = index;
		if (!element) return;
		// A page that is larger than the window begins where one reads first, and coming back to it, where one stopped.
		element.scrollLeft = rtl === back ? 0 : element.scrollWidth;
		element.scrollTop = back ? element.scrollHeight : 0;
		if (!turned || reduce) return;
		const from = back === rtl ? SLIDE_PX : -SLIDE_PX;
		element.firstElementChild?.animate([{ transform: `translateX(${String(from)}px)` }, { transform: "none" }], {
			duration: SLIDE_MS,
			easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
		});
	}, [index, rtl, reduce]);

	return (
		<>
			<BarsButton onToggle={onMiddle} />
			<div
				ref={root}
				{...hand}
				data-read-paged
				className={cn("absolute inset-0 touch-none overflow-hidden select-none", zoom > 1 && "cursor-grab active:cursor-grabbing")}
			>
				{ready.map((at) => {
					const spread = spreads[at] ?? [];
					const on = at === index;
					const sizes = drawnSizes(spread, pages, fit, stage, on ? zoom : 1);
					return (
						<div
							inert={!on}
							key={spread[0]}
							ref={on ? scroller : undefined}
							data-read-spread={on ? "now" : "ready"}
							className={cn("absolute inset-x-0 top-0 scrollbar-none overflow-auto", !on && "invisible")}
							style={{ height: stage.height }}
						>
							<div style={{ gap: SPREAD_GAP }} className={cn("flex min-h-full w-max min-w-full items-center justify-center", rtl && "flex-row-reverse")}>
								{spread.map((page, place) => (
									<PageImage
										key={page}
										page={page}
										coming={coming}
										address={address}
										onReady={onReady}
										onTrouble={onTrouble}
										broken={pages[page]?.broken ?? false}
										size={sizes[place] ?? { width: 1, height: 1 }}
									/>
								))}
							</div>
						</div>
					);
				})}
				{over && <div className="absolute inset-0 grid place-items-center overflow-auto p-6">{end}</div>}
			</div>
		</>
	);
}
