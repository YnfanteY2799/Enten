import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { drawnAround, pageAt, stripOf } from "../utils/spreads.ts";
import { stripPlaces } from "@/stores/readerStore.ts";
import { isControl } from "../utils/view.ts";
import { useReducedMotion } from "motion/react";
import PageImage from "./PageImage.tsx";

import type { ViewProps } from "../utils/view.ts";

type StripViewProps = ViewProps & {
	/** What its place is remembered by. */
	place: string;
	/** Where it begins. After that it goes by itself, and `goTo` moves it. */
	page: number;
	/** Percent of the window. */
	wide: number;
	/** Between two pages. */
	gap: number;
	/** The page in the middle of the window, or the last one when its end is on the screen. `moved`: someone scrolled there. */
	onPage: (page: number, moved: boolean) => void;
	/** Ctrl and the wheel. */
	onWider: (yes: boolean) => void;
};

/** The first page is not under the bar at the top. */
const TOP = 64;
/** On a narrow window a part of it is too little to read. */
const LEAST_WIDTH = 360;

/**
 * A webtoon: all pages under each other in one strip. Where each of them is, is known before it is drawn, so nothing jumps.
 *
 * Trap: `place` is what counts and not the height, because the height is another one at every width.
 *
 * @example
 * ```tsx
 * <StripView ref={view} place="5" page={0} wide={60} gap={0} address={address} pages={pages} stage={stage} end={card} coming={false} onReady={keep} onPage={setPage} onWider={widen} onMiddle={toggle} onTrouble={check} />
 * ```
 */
export default function StripView(props: StripViewProps): ReactNode {
	// Props
	const { ref, place: name, address, pages, page, stage, wide, gap, end, coming, onReady, onPage, onWider, onMiddle, onTrouble } = props;

	// Refs
	const scroller = useRef<HTMLDivElement>(null);
	/** What is in the middle of the window. `null`: the beginning of `begin`. */
	const place = useRef<{ page: number; into: number } | null>(null);
	const begin = useRef<number>(page);
	const told = useRef<number>(page);
	/** Less than a point that was not moved yet. */
	const rest = useRef<number>(0);

	// State
	const [top, setTop] = useState<number>(0);

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Memoized Constants
	const width = Math.round(Math.max((stage.width * wide) / 100, Math.min(stage.width, LEAST_WIDTH)));
	const strip = useMemo(() => stripOf(pages, width, gap, TOP), [pages, width, gap]);

	// Constants
	const { first, last } = drawnAround(strip, pages, top, stage.height);
	const count = pages.length;

	// Functions
	/** So high that the page is the one in the middle. */
	function heightOf(index: number): number {
		const height = strip.heights[index] ?? 0;
		const at = strip.tops[index] ?? 0;
		if (index === 0) return 0;
		return height >= stage.height / 2 ? at : at - (stage.height - height) / 2;
	}

	/** What is on the screen now. */
	function look({ scrollTop }: HTMLElement, moved: boolean): void {
		const middle = scrollTop + stage.height / 2;
		const index = pageAt(strip, middle);
		place.current = { page: index, into: (middle - (strip.tops[index] ?? 0)) / (strip.heights[index] ?? 1) };
		const now = scrollTop + stage.height >= strip.bottom - 2 ? count - 1 : index;
		stripPlaces.set(name, { ...place.current, told: now });
		if (now === told.current) return;
		told.current = now;
		onPage(now, moved);
	}

	function onScroll(): void {
		const element = scroller.current;
		if (!element) return;
		look(element, true);
		// Not for every point: only when other pages may come in.
		if (Math.abs(element.scrollTop - top) > stage.height / 4) setTop(element.scrollTop);
	}

	// Memoized Functions
	const settle = useEffectEvent((): void => {
		const element = scroller.current;
		if (!element) return;
		const left = stripPlaces.get(name);
		// Read on in the other way since, or begun again: then the place it was left at is an old one.
		const kept = place.current ?? (left?.told === begin.current ? left : null);
		element.scrollTop = kept ? (strip.tops[kept.page] ?? 0) + kept.into * (strip.heights[kept.page] ?? 0) - stage.height / 2 : heightOf(begin.current);
		setTop(element.scrollTop);
		look(element, false);
	});

	const onWheel = useEffectEvent((event: WheelEvent): void => {
		if (!event.ctrlKey) return;
		event.preventDefault();
		onWider(event.deltaY < 0);
	});

	// Effects
	useLayoutEffect(() => {
		// Another width or another window: the same place of the same page.
		void strip;
		void stage.height;
		settle();
	}, [strip, stage.height]);

	useEffect(() => {
		const element = scroller.current;
		element?.addEventListener("wheel", onWheel, { passive: false });
		return (): void => element?.removeEventListener("wheel", onWheel);
	}, []);

	useImperativeHandle(ref, () => ({
		scroll: (forward) => {
			const element = scroller.current;
			if (!element) return false;
			const left = forward ? element.scrollHeight - element.clientHeight - element.scrollTop : element.scrollTop;
			if (left < 8) return false;
			element.scrollBy({ top: (forward ? 0.85 : -0.85) * element.clientHeight, behavior: reduce ? "instant" : "smooth" });
			return true;
		},
		nudge: (down) => scroller.current?.scrollBy({ top: down ? 90 : -90 }),
		goTo: (to) => scroller.current?.scrollTo({ top: to === null ? strip.bottom : heightOf(to), behavior: "instant" }),
		glide: (by) => {
			const element = scroller.current;
			if (!element) return false;
			if (element.scrollHeight - element.clientHeight - element.scrollTop < 1) return false;
			// It only stands at whole points of the screen, so what is less is kept for the next time.
			const least = 1 / window.devicePixelRatio;
			rest.current += by;
			const now = Math.floor(rest.current / least) * least;
			rest.current -= now;
			if (now > 0) element.scrollTop += now;
			return true;
		},
	}));

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: a click only shows the bars; every action has its button and its key.
		// biome-ignore lint/a11y/useKeyWithClickEvents: the bars come with any focus, too.
		<div
			ref={scroller}
			data-read-strip
			onScroll={onScroll}
			onClick={({ target }): void => (isControl(target) ? undefined : onMiddle())}
			className="absolute inset-0 overflow-x-hidden overflow-y-auto select-none"
		>
			<div className="relative mx-auto" style={{ width, height: strip.bottom }}>
				{pages.slice(first, last + 1).map((one, offset) => {
					const index = first + offset;
					return (
						<div key={index} className="absolute left-0" style={{ top: strip.tops[index] }}>
							<PageImage
								page={index}
								coming={coming}
								address={address}
								onReady={onReady}
								broken={one.broken}
								onTrouble={onTrouble}
								size={{ width, height: strip.heights[index] ?? 1 }}
							/>
						</div>
					);
				})}
			</div>
			<div className="grid place-items-center px-6 pt-10 pb-28" style={{ minHeight: stage.height * 0.6 }}>
				{end}
			</div>
		</div>
	);
}
