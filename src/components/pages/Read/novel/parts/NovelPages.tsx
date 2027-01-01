import { blockOf, isBefore, isSame, lastIndexOf, spotKey, type NovelGoal } from "../utils/places.ts";
import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { isSelecting, type NovelViewProps } from "../utils/view.ts";
import { useReducedMotion } from "motion/react";
import usePageClick from "../../utils/usePageClick.ts";
import BarsButton from "../../parts/BarsButton.tsx";
import { pointsOf } from "../utils/look.ts";
import { cn } from "@/utils/functions/helpers.ts";
import NovelText from "./NovelText.tsx";

/** The bars never lie over the text. */
const ROOM = { top: 84, bottom: 92 };
const GAP = 72;
/** A column of a book that lies open is at least this wide, in letters. */
const LEAST = 28;
/** At both sides, for the arrows and the tools. */
const SIDES = 88;
const SLIDE_PX = 28;
const SLIDE_MS = 180;
/** The wheel turns one page, however long it rolls. */
const WHEEL_MS = 260;

type NovelPagesProps = NovelViewProps & {
	/** A click at the side turns the page. */
	edges: boolean;
	onTurn: (forward: boolean) => void;
};

/**
 * A novel as pages, one column or two like an open book. The browser breaks the text into columns, and a page is one step along them. Every file of
 * the book begins on a new page.
 *
 * @example
 * ```tsx
 * <NovelPages ref={view} edges onTurn={turn} book={session.text} address={address} texts={texts} look={look} stage={stage} begin={at} marks={marks} end={card} onPlace={setPlace} onMiddle={toggle} onLink={go} onNote={open} onPicture={enlarge} />
 * ```
 */
export default function NovelPages(props: NovelPagesProps): ReactNode {
	// Props
	const { ref, book, address, texts, look, stage, begin, marks, edges, onPlace, onMiddle, onTurn, ...press } = props;
	const { have, want } = texts;

	// Refs
	const root = useRef<HTMLDivElement>(null);
	const flow = useRef<HTMLDivElement>(null);
	/** Where it goes as soon as that text is here. */
	const goal = useRef<NovelGoal | "last" | null>(begin);
	/** The paragraph that is kept when the pages become other ones. */
	const top = useRef<number>(0);
	const told = useRef<string>("");
	const moved = useRef<boolean>(false);
	/** Counted, but not drawn yet: until then the page on the screen is none. */
	const due = useRef<number | null>(null);
	const wheel = useRef<number>(0);

	// State
	const [at, setAt] = useState<{ part: number; page: number; count: number }>({ part: begin.part, page: 0, count: 1 });

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Constants
	const point = pointsOf(look);
	const small = stage.width < 700;
	const room = stage.width - (small ? 48 : SIDES * 2);
	const columns = room >= LEAST * point * 2 + GAP ? 2 : 1;
	const width = Math.floor(Math.min(look.wide * point, (room - (columns - 1) * GAP) / columns));
	const height = Math.max(120, stage.height - ROOM.top - ROOM.bottom);
	const step = columns * (width + GAP);
	const blocks = have.get(at.part);
	const layout = `${look.key} ${String(width)} ${String(columns)} ${String(height)}`;

	// Functions
	/** The page on which a block begins, or with `close` ends. */
	function pageOf(child: Element | undefined, close = false): number {
		const host = flow.current;
		if (!host || !child) return 0;
		const rects = child.getClientRects();
		const rect = close ? rects[rects.length - 1] : rects[0];
		if (!rect) return 0;
		const own = host.getBoundingClientRect();
		// While the page comes in it is drawn a little smaller.
		const scale = own.width / Math.max(1, host.offsetWidth);
		return Math.max(0, Math.floor(((rect.left - own.left) / scale + 1) / step));
	}

	function tell({ part, page }: { part: number; page: number }): void {
		const children = flow.current?.children;
		if (!children || children.length === 0 || blocks === "broken" || blocks === undefined) return;
		const pages = [...children].map((child) => pageOf(child));
		const last = Math.max(
			0,
			lastIndexOf(pages, (one) => one <= page),
		);
		// One that began a page before is only the place when no other begins here: the book opens again at this page, and not at that one.
		const first = pages.indexOf(page);
		const block = first === -1 ? last : first;
		top.current = block;
		const spot = { part, block };
		const seen = isBefore(book.end, spot) || (part === book.end.part && (page >= pageOf(children[book.end.block], true) || isSame(spot, book.end)));
		const now = `${spotKey(spot)} ${String(last)} ${String(seen)} ${String(page)}`;
		if (now === told.current) return;
		told.current = now;
		onPlace({ spot, last: { part, block: last }, seen }, moved.current);
	}

	/** Counts the pages, and goes to where `goal` says. */
	function settle(): void {
		const host = flow.current;
		if (!host || blocks === undefined) return;
		const count = Math.max(1, Math.ceil((host.scrollWidth + GAP - 4) / step));
		const to = goal.current ?? { part: at.part, block: top.current };
		goal.current = null;
		const wanted = to === "last" ? count - 1 : blocks === "broken" ? 0 : pageOf(host.children[blockOf(to, blocks)]);
		const next = { part: at.part, page: Math.min(count - 1, wanted), count };
		due.current = next.page;
		if (next.page !== at.page || next.count !== at.count) setAt(next);
		tell(next);
	}

	function openPart(part: number, to: NovelGoal | "last"): void {
		goal.current = to;
		due.current = null;
		if (part === at.part) settle();
		else setAt({ part, page: 0, count: 1 });
	}

	function slide(forward: boolean): void {
		if (reduce) return;
		flow.current?.parentElement?.animate(
			[
				{ transform: `translateX(${String(forward ? SLIDE_PX : -SLIDE_PX)}px)`, opacity: 0.4 },
				{ transform: "none", opacity: 1 },
			],
			{
				duration: SLIDE_MS,
				easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
			},
		);
	}

	function turn(forward: boolean): boolean {
		// The text of that page is still on its way.
		if (blocks === undefined) return true;
		moved.current = true;
		const page = at.page + (forward ? 1 : -1);
		if (page >= 0 && page < at.count) {
			due.current = page;
			setAt({ ...at, page });
		} else {
			const part = at.part + (forward ? 1 : -1);
			if (part < 0 || part >= book.parts.length) return false;
			openPart(part, forward ? { part, block: 0 } : "last");
		}
		slide(forward);
		return true;
	}

	function onClick({ clientX }: MouseEvent): void {
		const box = root.current?.getBoundingClientRect();
		if (!box || isSelecting()) return;
		const { left, width: whole } = box;
		const where = (clientX - left) / whole;
		if (edges && where < 0.25) onTurn(false);
		else if (edges && where > 0.75) onTurn(true);
		else onMiddle();
	}

	// Dependant Hooks
	usePageClick(root, onClick);

	// Memoized Functions
	const onText = useEffectEvent(settle);
	const onPage = useEffectEvent((): void => {
		if (due.current === at.page) tell(at);
	});
	const onWant = useEffectEvent((): void => {
		const near = [at.part, at.part + 1, at.part - 1].filter((part) => part >= 0 && part < book.parts.length);
		want(near, near);
	});

	// Effects
	useEffect(() => {
		void at.part;
		onWant();
	}, [at.part]);

	useLayoutEffect(() => {
		void blocks;
		void layout;
		void at.part;
		onText();
	}, [blocks, layout, at.part]);

	useLayoutEffect(() => {
		void at.page;
		onPage();
	}, [at.page]);

	useImperativeHandle(ref, () => ({
		scroll: turn,
		// There is nothing above or below a page.
		nudge: () => undefined,
		glide: () => false,
		goTo: (to) => {
			moved.current = true;
			openPart(to.part, to);
		},
	}));

	return (
		<>
			<BarsButton onToggle={onMiddle} />
			<div
				data-novel="pages"
				ref={root}
				onWheel={({ deltaY, timeStamp }): void => {
					if (Math.abs(deltaY) < 4 || timeStamp - wheel.current < WHEEL_MS) return;
					wheel.current = timeStamp;
					onTurn(deltaY > 0);
				}}
				className="absolute inset-0 overflow-hidden"
			>
				<div className="absolute overflow-hidden" style={{ top: ROOM.top, height, width: step - GAP, left: Math.max(24, (stage.width - step + GAP) / 2) }}>
					<div
						ref={flow}
						data-page={at.page}
						data-pages={at.count}
						onLoad={(): void => settle()}
						className={cn("relative wrap-anywhere select-text", look.serif && "font-heading")}
						style={{
							height,
							columnGap: GAP,
							columnWidth: width,
							columnFill: "auto",
							fontSize: point,
							lineHeight: look.height,
							width: step - GAP,
							transform: `translateX(${String(-at.page * step)}px)`,
						}}
					>
						{blocks !== undefined && (
							<NovelText
								key={at.part}
								part={at.part}
								gap={look.gap}
								blocks={blocks}
								address={address}
								tall={height - look.height * point}
								marked={
									blocks === "broken" ? "" : blocks.flatMap((_, block) => (marks.has(spotKey({ part: at.part, block })) ? [String(block)] : [])).join(" ")
								}
								{...press}
							/>
						)}
					</div>
				</div>
			</div>
		</>
	);
}
