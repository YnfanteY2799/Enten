import { COMMAND_ROW_STAGGER_LIMIT, rowEnterTransition, type CommandPaletteAnimation } from "../utils/motion.ts";
import { AnimatePresence, m, type Transition } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/utils/functions/helpers.ts";

import type { CommandItem } from "../utils/utils.ts";
import type { ReactNode, RefObject } from "react";

type GroupedEntry = [string, Array<{ item: CommandItem; index: number }>];

/**
 * Leaving rows. popLayout (small catalogs) lifts them out of flow while they fade.
 * Otherwise they unmount at once: an in-flow fade, or even one lingering commit, holds the old height
 * and the rows below it, so the panel jumps late and the highlight springs in from that old spot.
 */
function Leavers({ pop, children }: { pop: boolean; children: ReactNode }): ReactNode {
	return pop ? <AnimatePresence mode="popLayout">{children}</AnimatePresence> : children;
}

type CommandPaletteListProps = {
	uid: string;
	listRef: RefObject<HTMLDivElement | null>;
	listLabel: string;
	listClassName?: string;
	grouped: Array<GroupedEntry>;
	filtered: Array<CommandItem>;
	activeIndex: number;
	hasIcons: boolean;
	isDrawer: boolean;
	clipList: boolean;
	layoutRows: boolean;
	motionRows: boolean;
	filtering: boolean;
	still: boolean;
	animation: CommandPaletteAnimation;
	reduce: boolean;
	emptyMessage: ReactNode;
	filterLayout: Transition;
	filterEnter: Transition;
	filterExit: Transition;
	highlightEnter: Transition;
	onSelect: (item: CommandItem) => void;
	onActiveChange: (index: number) => void;
};

/**
 * Filtered command listbox with staggered/layout row motion and empty state.
 */
export default function CommandPaletteList(props: CommandPaletteListProps): ReactNode {
	const {
		uid,
		listRef,
		listLabel,
		listClassName,
		grouped,
		filtered,
		activeIndex,
		hasIcons,
		isDrawer,
		clipList,
		layoutRows,
		motionRows,
		filtering,
		still,
		animation,
		reduce,
		emptyMessage,
		filterLayout,
		filterEnter,
		filterExit,
		highlightEnter,
		onSelect,
		onActiveChange,
	} = props;

	// Refs
	const contentRef = useRef<HTMLDivElement>(null);

	// State
	const [height, setHeight] = useState<number | "auto">("auto");

	// The shell springs to the list's natural height, so a filter grows or shrinks the panel instead of snapping it.
	useLayoutEffect(() => {
		const node = contentRef.current;
		if (!node) return;
		const observer = new ResizeObserver(([entry]) => setHeight(entry.borderBoxSize[0]?.blockSize ?? entry.contentRect.height));
		observer.observe(node);
		return () => observer.disconnect();
	}, []);

	return (
		<m.div
			initial={false}
			// The height is meant: a scale would squash the rows. Only the panel is laid out again, and nothing stands below it.
			// react-doctor-disable-next-line react-doctor/no-layout-property-animation
			animate={{ height }}
			transition={filterLayout}
			className="min-h-0 overflow-hidden"
		>
			<div ref={contentRef}>
				{/* ponytail: motion 15.0.1 crashes (isCorrecting read of undefined.x) when popLayout + list layout="size" + row layout="position" run together on filter exits. Drop list size layout; keep popLayout + row position. */}
				<m.div
					ref={listRef}
					id={`${uid}-list`}
					role="listbox"
					aria-label={listLabel}
					layoutScroll={layoutRows}
					transition={{ layout: filterLayout }}
					className={cn(
						"relative overflow-x-hidden",
						clipList ? "overflow-y-hidden" : "overflow-y-auto",
						isDrawer ? "max-h-[calc(92dvh-8.5rem)] touch-pan-y" : "max-h-[60vh]",
						filtered.length > 0 && "p-2",
						listClassName,
					)}
				>
					<Leavers pop={layoutRows}>
						{grouped.map(([group, list]) => (
							<m.div
								key={group}
								role="group"
								aria-label={group}
								initial={false}
								exit={{ opacity: 0, transition: filterExit }}
								layout={layoutRows ? "position" : false}
								className="mb-1 last:mb-0"
							>
								<div aria-hidden className="px-2 py-1.5 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
									{group}
								</div>
								<Leavers pop={layoutRows}>
									{list.map(({ item, index }) => {
										const isActive = index === activeIndex;
										const Icon = item.icon;
										const stagger = !filtering && index < COMMAND_ROW_STAGGER_LIMIT;
										const rowClassName = cn(
											"relative isolate flex w-full items-center gap-3 rounded-md px-2 py-2 text-start text-sm",
											item.disabled && "cursor-not-allowed opacity-40",
											isActive ? "text-foreground" : "text-muted-foreground",
										);

										const highlight = isActive ? (
											motionRows ? (
												<m.span
													aria-hidden
													initial={false}
													key="highlight"
													layoutId={`${uid}-highlight`}
													transition={{ layout: highlightEnter }}
													className="pointer-events-none absolute inset-0 z-0 rounded-md bg-foreground/10"
												/>
											) : (
												<span key="highlight" aria-hidden className="pointer-events-none absolute inset-0 z-0 rounded-md bg-foreground/10" />
											)
										) : null;

										const body = (
											<>
												{highlight}
												{item.image ? (
													<img
														src={item.image}
														alt=""
														referrerPolicy="no-referrer"
														className="relative z-10 -my-1 -ml-1 h-9 w-6 shrink-0 rounded-[4px] object-cover"
													/>
												) : Icon ? (
													<Icon aria-hidden className="relative z-10 h-4 w-4" />
												) : hasIcons ? (
													<span aria-hidden className="relative z-10 h-4 w-4" />
												) : null}
												<span className="relative z-10 flex-1 truncate">{item.label}</span>
												{item.badge ? <span className="relative z-10 shrink-0">{item.badge}</span> : null}
												{item.hint ? (
													<kbd className="relative z-10 rounded border border-border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground">
														{item.hint}
													</kbd>
												) : null}
											</>
										);

										return motionRows ? (
											<m.button
												key={item.id}
												type="button"
												role="option"
												data-index={index}
												aria-selected={isActive}
												aria-disabled={item.disabled || undefined}
												id={`${uid}-opt-${index}`}
												onClick={() => onSelect(item)}
												tabIndex={-1}
												className={rowClassName}
												layout={layoutRows ? "position" : false}
												exit={{ opacity: 0, transition: filterExit }}
												animate={{ opacity: 1 }}
												initial={stagger || filtering ? { opacity: 0 } : false}
												transition={{
													layout: filterLayout,
													opacity: filtering ? filterEnter : rowEnterTransition(animation, index, reduce),
												}}
												onMouseEnter={() => {
													if (!item.disabled) onActiveChange(index);
												}}
											>
												{body}
											</m.button>
										) : (
											<button
												key={item.id}
												type="button"
												role="option"
												data-index={index}
												aria-selected={isActive}
												aria-disabled={item.disabled || undefined}
												id={`${uid}-opt-${index}`}
												onClick={() => onSelect(item)}
												tabIndex={-1}
												className={rowClassName}
												onMouseEnter={() => {
													if (!item.disabled) onActiveChange(index);
												}}
											>
												{body}
											</button>
										);
									})}
								</Leavers>
							</m.div>
						))}
					</Leavers>
				</m.div>
				{filtered.length === 0 ? (
					<m.div
						key="empty"
						transition={filterEnter}
						animate={{ opacity: 1, y: 0 }}
						initial={still ? false : { opacity: 0, y: 4 }}
						className="p-8 text-center text-sm text-muted-foreground"
					>
						{emptyMessage}
					</m.div>
				) : null}
			</div>
		</m.div>
	);
}
