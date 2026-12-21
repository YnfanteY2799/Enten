import { animate, cancelFrame, frame, m, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { CHILD_WASH, HASHIRA_BAR, HASHIRA_DROP, HASHIRA_WASH, NAV_GOO } from "../utils/chrome.ts";
import { DURATION, EASE_OUT_STRONG, MARKER_LEAD, MARKER_TRAIL } from "../utils/motion.ts";
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { useCollapseMotion } from "../utils/useCollapseMotion.ts";
import { offsetWithin } from "../utils/navTree.ts";
import GooFilter from "./GooFilter.tsx";
import PillCrest from "./PillCrest.tsx";

import type { SceneId } from "../../animated/backgrounds/seasonal/utils/types.ts";

type SidebarMarkerProps = {
	gooId: string;
	/** Active top-level row; the bar and drop sit on it. */
	activeId: string;
	/** Row the pill sits on: the active child while its group is open, else the active row. */
	washId: string;
	/** False on pages outside the nav (Settings): the marker fades out in place. */
	visible: boolean;
	/** Filled with this marker's repaint, for rows that slide without a layout change. */
	repaintRef: RefObject<() => void>;
	itemRefs: RefObject<Map<string, HTMLAnchorElement>>;
	enter: Record<string, unknown>;
	/** Sidebar scene the pill's crest comes from; null while the background is off. */
	scene: SceneId | null;
};

/** Where the marker is: the pill's box and the centre line of the bar and drop. */
type Spot = { bar: number; x: number; y: number; w: number; h: number };

const STILL: Spot = { bar: 0, x: 0, y: 0, w: 0, h: 0 };

/** Left edge of `el` inside `row`, from layout offsets: transforms (the collapse springs) do not move it. */
function leftIn(el: HTMLElement, row: HTMLElement): number {
	let x = 0;
	for (let node: HTMLElement | null = el; node !== null && node !== row; node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null)
		x += node.offsetLeft;
	return x;
}

/**
 * Tell the crest where it may sit on this row: after the text (`data-crest-text`), clear of the chevron
 * (`data-trailing` rows) or an inline badge (`data-crest-end`). Offsets, not rects, so it holds through a collapse.
 */
function placeCrest(wash: HTMLElement, row: HTMLElement): void {
	let text = 0;
	for (const el of row.querySelectorAll<HTMLElement>("[data-crest-text]")) text = Math.max(text, leftIn(el, row) + el.scrollWidth);
	const badge = row.querySelector<HTMLElement>("[data-crest-end]");
	const end = row.dataset.trailing !== undefined ? "2.25rem" : badge ? `${String(row.offsetWidth - leftIn(badge, row) + 4)}px` : "0px";
	wash.style.setProperty("--crest-text", `${String(text)}px`);
	wash.style.setProperty("--crest-end", end);
}

/**
 * The hashira marker: one pill, bar and goo drop for the whole nav, gliding to whichever row is active.
 *
 * It is drawn at the active row's live position plus an offset that eases to zero. So a route change glides
 * (from wherever the marker is now, even mid-glide), while the rows moving under it, a collapse or an opening
 * child group, are followed exactly, with no easing and no lag. The second drop uses a slower offset, which
 * is what gives the goo its trail.
 *
 * Trap: render it after the rows. Its layout effect has to run after the child groups have placed theirs.
 * Goo is applied only to the small ink droplet, never the wash, so the active pill stays light.
 *
 * @example
 * ```tsx
 * <SidebarMarker visible activeId="library" washId="library" itemRefs={rail.itemRefs} repaintRef={repaintRef} gooId={gooId} enter={hashiraEnter} />
 * ```
 */
export default function SidebarMarker(props: SidebarMarkerProps): ReactNode {
	// Props
	const { gooId, activeId, washId, visible, repaintRef, itemRefs, enter, scene } = props;

	// Refs
	const hostRef = useRef<HTMLDivElement>(null);
	const washRef = useRef<HTMLSpanElement>(null);
	const trailRef = useRef<HTMLSpanElement>(null);
	const dropRef = useRef<HTMLSpanElement>(null);
	const barRef = useRef<HTMLSpanElement>(null);
	/** Last painted place, or null while hidden (the next row then starts in place instead of gliding in). */
	const shown = useRef<(Spot & { trail: number }) | null>(null);
	const from = useRef<Spot & { trail: number }>({ ...STILL, trail: 0 });

	// Hooks
	const reduce = Boolean(useReducedMotion());
	const { width, progress } = useCollapseMotion();
	const ink = useTransform(progress, [0.18, 0.42], [0, 1]);
	const lead = useMotionValue<number>(0);
	const lag = useMotionValue<number>(0);

	// Constants
	const filterId = `enten-goo-nav-${gooId}`;

	// Functions
	function follow(): (() => void) | undefined {
		// Not a ref to the nav from the parent: on first mount React attaches that after this effect has run.
		const root = hostRef.current?.parentElement ?? null;

		function measure(): Spot | null {
			const row = itemRefs.current.get(activeId);
			if (!row) return null;
			const pill = itemRefs.current.get(washId) ?? row;
			const at = offsetWithin(pill, root);
			return { ...at, w: pill.offsetWidth, h: pill.offsetHeight, bar: offsetWithin(row, root).y + row.offsetHeight / 2 };
		}

		const target = visible ? measure() : null;
		function place(): void {
			const row = itemRefs.current.get(washId) ?? itemRefs.current.get(activeId);
			if (row && washRef.current) placeCrest(washRef.current, row);
		}
		place();
		if (target === null) {
			shown.current = null;
			return;
		}
		const prev = shown.current;

		function paint(): void {
			const at = measure();
			if (at === null) return;
			const k = lead.get();
			const off = from.current;
			const next = {
				x: at.x + off.x * k,
				y: at.y + off.y * k,
				w: at.w + off.w * k,
				h: at.h + off.h * k,
				bar: at.bar + off.bar * k,
				trail: at.bar + off.trail * lag.get(),
			};
			shown.current = next;
			if (washRef.current) {
				washRef.current.style.transform = `translate(${String(next.x)}px, ${String(next.y)}px)`;
				washRef.current.style.width = `${String(next.w)}px`;
				washRef.current.style.height = `${String(next.h)}px`;
			}
			if (trailRef.current) trailRef.current.style.transform = `translateY(${String(next.trail)}px)`;
			for (const ref of [dropRef, barRef]) if (ref.current) ref.current.style.transform = `translateY(${String(next.bar)}px)`;
		}

		const glide = prev !== null && !reduce;
		from.current = glide
			? { x: prev.x - target.x, y: prev.y - target.y, w: prev.w - target.w, h: prev.h - target.h, bar: prev.bar - target.bar, trail: prev.trail - target.bar }
			: { ...STILL, trail: 0 };
		lead.set(glide ? 1 : 0);
		lag.set(glide ? 1 : 0);
		paint();

		// After motion has written the rows' styles, still inside the same frame.
		function schedule(): void {
			frame.postRender(paint);
		}
		repaintRef.current = schedule;
		const controls = glide ? [animate(lead, 0, MARKER_LEAD), animate(lag, 0, MARKER_TRAIL)] : [];
		const unsubs = [lead.on("change", schedule), lag.on("change", schedule), width.on("change", schedule)];
		const resize = new ResizeObserver((): void => {
			place();
			paint();
		});
		if (root) resize.observe(root);
		return (): void => {
			for (const control of controls) control.stop();
			for (const unsub of unsubs) unsub();
			resize.disconnect();
			cancelFrame(paint);
		};
	}

	// Effects
	useLayoutEffect(follow, [activeId, washId, visible, reduce, width, lead, lag, itemRefs, repaintRef]);

	return (
		<m.div ref={hostRef} data-nav-marker className="pointer-events-none absolute inset-0 z-0" aria-hidden {...enter}>
			{!reduce && <GooFilter id={filterId} blur={3.5} />}
			<m.div
				initial={false}
				className="absolute inset-0"
				animate={{ opacity: visible ? 1 : 0 }}
				transition={reduce ? { duration: 0 } : { duration: DURATION.tooltip, ease: EASE_OUT_STRONG }}
			>
				<span ref={washRef} className={washId === activeId ? HASHIRA_WASH : CHILD_WASH}>
					{scene !== null && <PillCrest scene={scene} rowId={washId} />}
				</span>
				<m.div className="absolute inset-0" style={{ opacity: ink }}>
					<div className={NAV_GOO} style={reduce ? undefined : { filter: `url(#${filterId})` }}>
						{!reduce && <span ref={trailRef} className={HASHIRA_DROP} />}
						<span ref={dropRef} className={HASHIRA_DROP} />
					</div>
					<span ref={barRef} className={HASHIRA_BAR} />
				</m.div>
			</m.div>
		</m.div>
	);
}
