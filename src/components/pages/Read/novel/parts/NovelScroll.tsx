import { blockOf, isBefore, spotKey, type NovelGoal } from "../utils/places.ts";
import { useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { isSelecting, type NovelViewProps } from "../utils/view.ts";
import { useReducedMotion } from "motion/react";
import { isControl } from "../../utils/view.ts";
import { pointsOf } from "../utils/look.ts";
import { cn } from "@/utils/functions/helpers.ts";
import NovelText from "./NovelText.tsx";

/** Where a paragraph stands that was gone to: below the bar at the top. */
const TOP = 84;
/** The first paragraph that ends below this line is the one at the top. */
const LINE = TOP + 8;
/** Files of the book are here this many windows before they are seen, and stay for as many more. */
const NEAR = 1.5;
const FAR = 5;
/** Letters without the spaces between them, for every size of a letter. A first guess of how high a file of the book gets. */
const DENSE = 1.75;

/** The first child that ends below this height, by halves: they stand under each other. */
function firstBelow(children: HTMLCollection, height: number): number {
	let from = 0;
	let to = children.length - 1;
	while (from < to) {
		const middle = (from + to) >> 1;
		const child = children[middle] as HTMLElement;
		if (child.offsetTop + child.offsetHeight > height) to = middle;
		else from = middle + 1;
	}
	return from;
}

type NovelScrollProps = NovelViewProps & {
	/** What comes after the end. */
	end: ReactNode;
};

/**
 * A novel as one long page. Only the text near the window is in it, and the rest is empty room of about the right height.
 *
 * Trap: what comes in above the window would push the text down. The browser holds it still (`overflow-anchor`), but not when the size of the
 * letters or of the window changes: then the paragraph at the top is put back where it was.
 *
 * @example
 * ```tsx
 * <NovelScroll ref={view} book={session.text} address={address} texts={texts} look={look} stage={stage} begin={at} marks={marks} end={card} onPlace={setPlace} onMiddle={toggle} onLink={go} onNote={open} onPicture={enlarge} />
 * ```
 */
export default function NovelScroll(props: NovelScrollProps): ReactNode {
	// Props
	const { ref, book, address, texts, look, stage, begin, marks, end, onPlace, onMiddle, ...press } = props;
	const { have, want } = texts;

	// Refs
	const scroller = useRef<HTMLDivElement>(null);
	const column = useRef<HTMLDivElement>(null);
	/** Where it goes as soon as that text is here. `into`: how much of the paragraph is above the line. `moved`: someone wanted to go there. */
	const goal = useRef<{ to: NovelGoal; into: number | null; moved: boolean } | null>({ to: begin, into: null, moved: false });
	/** The paragraph at the top, and how much of it is above the line. */
	const top = useRef<{ part: number; block: number; into: number } | null>(null);
	const told = useRef<string>("");
	/** Less than a point that was not moved yet. */
	const rest = useRef<number>(0);

	// State
	/** How high the files were that were here, for as long as nothing changes how they are laid out. */
	const [heights, setHeights] = useState<{ of: string; by: ReadonlyMap<number, number> }>({ of: "", by: new Map() });

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Constants
	const point = pointsOf(look);
	const width = Math.min(look.wide * point, stage.width - 48);
	const layout = `${look.key} ${String(width)} ${String(stage.height)}`;
	const known = heights.of === layout ? heights.by : null;

	// Functions
	/** About so high is a file that is not here. */
	function guess(part: number): number {
		const lines = ((book.parts[part]?.letters ?? 0) * point) / (width * DENSE);
		// Paragraphs do not fill their last lines, and there is room between them.
		return Math.max(stage.height * 0.6, lines * 1.35 * look.height * point);
	}

	function sectionOf(part: number): HTMLElement | null {
		return (column.current?.children[part] as HTMLElement | undefined) ?? null;
	}

	/** Asks for the text around the window. */
	function fetchNear(element: HTMLElement): void {
		const sections = column.current?.children;
		if (!sections || sections.length === 0) return;
		const between = (windows: number): Array<number> => {
			const from = firstBelow(sections, element.scrollTop - windows * stage.height);
			const to = firstBelow(sections, element.scrollTop + (windows + 1) * stage.height);
			return Array.from({ length: to - from + 1 }, (_, at) => from + at);
		};
		want(between(NEAR), between(FAR));
	}

	/** What is on the screen now. */
	function lookAt(element: HTMLElement, moved: boolean): void {
		fetchNear(element);
		const sections = column.current?.children;
		if (!sections || goal.current !== null) return;
		const line = element.scrollTop + LINE;
		const bottom = element.scrollTop + element.clientHeight;
		const part = firstBelow(sections, line);
		const section = sectionOf(part);
		if (!section || !have.has(part) || have.get(part) === "broken" || section.children.length === 0) return;
		const block = firstBelow(section.children, line);
		const child = section.children[block] as HTMLElement;
		top.current = { part, block, into: (line - child.offsetTop) / Math.max(1, child.offsetHeight) };

		const lastPart = firstBelow(sections, bottom - 1);
		const lastSection = have.has(lastPart) ? sectionOf(lastPart) : null;
		const last = lastSection && lastSection.children.length > 0 ? { part: lastPart, block: firstBelow(lastSection.children, bottom - 1) } : { part, block };
		const spot = { part, block };
		const close = have.has(book.end.part) ? (sectionOf(book.end.part)?.children[book.end.block] as HTMLElement | undefined) : undefined;
		const seen = isBefore(book.end, spot) || (close !== undefined && close.offsetTop + close.offsetHeight <= bottom + 1);
		const now = `${spotKey(spot)} ${spotKey(last)} ${String(seen)}`;
		if (now === told.current) return;
		told.current = now;
		onPlace({ spot, last, seen }, moved);
	}

	function onScroll(): void {
		if (scroller.current) lookAt(scroller.current, true);
	}

	/** Goes to where `goal` says, as near as that is known yet. */
	function settle(element: HTMLElement): void {
		if (goal.current === null) return;
		const { to, into } = goal.current;
		const section = sectionOf(to.part);
		if (!section) return;
		const blocks = have.get(to.part);
		if (blocks === undefined) {
			const letters = "letters" in to ? to.letters / Math.max(1, book.parts[to.part]?.letters ?? 1) : 0;
			element.scrollTop = section.offsetTop + letters * section.offsetHeight - TOP;
			return;
		}
		const child = blocks === "broken" ? section : (section.children[blockOf(to, blocks)] as HTMLElement | undefined);
		if (child) element.scrollTop = into === null ? child.offsetTop - TOP : child.offsetTop + into * child.offsetHeight - LINE;
		goal.current = null;
	}

	function goTo(to: NovelGoal): void {
		const element = scroller.current;
		if (!element) return;
		goal.current = { to, into: null, moved: true };
		settle(element);
		lookAt(element, true);
	}

	// Memoized Functions
	const onLayout = useEffectEvent((): void => {
		const element = scroller.current;
		if (!element) return;
		if (top.current) goal.current ??= { to: top.current, into: top.current.into, moved: false };
		const { moved = false } = goal.current ?? {};
		settle(element);
		lookAt(element, moved);
	});
	const onText = useEffectEvent((): void => {
		const element = scroller.current;
		if (!element) return;
		const by = new Map(known);
		for (const part of have.keys()) by.set(part, sectionOf(part)?.offsetHeight ?? 0);
		if (known === null || [...by].some(([part, height]) => known.get(part) !== height)) setHeights({ of: layout, by });
		const { moved = false } = goal.current ?? {};
		settle(element);
		lookAt(element, moved);
	});

	// Effects
	useLayoutEffect(() => {
		// Another size of the letters or of the window: the same words at the top.
		void layout;
		onLayout();
	}, [layout]);

	useLayoutEffect(() => {
		void have;
		onText();
	}, [have]);

	useImperativeHandle(ref, () => ({
		goTo,
		scroll: (forward) => {
			const element = scroller.current;
			if (!element) return false;
			const left = forward ? element.scrollHeight - element.clientHeight - element.scrollTop : element.scrollTop;
			if (left < 8) return false;
			element.scrollBy({ top: (forward ? 0.85 : -0.85) * element.clientHeight, behavior: reduce ? "instant" : "smooth" });
			return true;
		},
		nudge: (down) => scroller.current?.scrollBy({ top: down ? 90 : -90 }),
		glide: (by) => {
			const element = scroller.current;
			if (!element || element.scrollHeight - element.clientHeight - element.scrollTop < 1) return false;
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
			data-novel="scroll"
			onScroll={onScroll}
			onClick={({ target }): void => (isControl(target) || isSelecting() ? undefined : onMiddle())}
			className="absolute inset-0 [scrollbar-width:thin] [scrollbar-color:color-mix(in_srgb,currentColor_30%,transparent)_transparent] overflow-x-hidden overflow-y-auto"
		>
			<div
				ref={column}
				style={{ width, fontSize: point, lineHeight: look.height, paddingTop: TOP }}
				className={cn("relative mx-auto wrap-anywhere select-text", look.serif && "font-heading")}
			>
				{book.parts.map((_, part) => {
					const blocks = have.get(part);
					return (
						<section key={String(part)} data-part={part} style={blocks === undefined ? { height: known?.get(part) ?? guess(part) } : undefined}>
							{blocks !== undefined && (
								<NovelText
									part={part}
									gap={look.gap}
									blocks={blocks}
									address={address}
									tall={stage.height - TOP * 2}
									marked={blocks === "broken" ? "" : blocks.flatMap((_, block) => (marks.has(spotKey({ part, block })) ? [String(block)] : [])).join(" ")}
									{...press}
								/>
							)}
						</section>
					);
				})}
			</div>
			<div className="grid place-items-center px-6 pt-10 pb-28" style={{ minHeight: stage.height * 0.6 }}>
				{end}
			</div>
		</div>
	);
}
