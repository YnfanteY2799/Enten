import { WIDTH_CLASS, type CommandItem, type CommandPaletteWidth } from "@/components/ui/animated/overlay/palette/utils/utils.ts";
import CommandPaletteDrawerHandle from "@/components/ui/animated/overlay/palette/parts/CommandPaletteDrawerHandle.tsx";
import { m, type DragControls, type PanInfo, type Transition, type TargetAndTransition } from "motion/react";
import CommandPaletteSearch from "@/components/ui/animated/overlay/palette/parts/CommandPaletteSearch.tsx";
import CommandPaletteScrim from "@/components/ui/animated/overlay/palette/parts/CommandPaletteScrim.tsx";
import CommandPaletteList from "@/components/ui/animated/overlay/palette/parts/CommandPaletteList.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { CommandPaletteBackdrop, CommandPaletteAnimation } from "@/components/ui/animated/overlay/palette/utils/motion.ts";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode, RefObject } from "react";

type GroupedEntry = [string, Array<{ item: CommandItem; index: number }>];

type CommandPalettePanelProps = {
	open: boolean;
	uid: string;
	label: string;
	listLabel: string;
	placeholder: string;
	countLabel: (count: number) => string;
	drawerHint: string;
	closeHint: string | false;
	query: string;
	width: CommandPaletteWidth;
	className?: string;
	listClassName?: string;
	header?: ReactNode;
	footer?: ReactNode;
	emptyMessage: ReactNode;
	backdrop: CommandPaletteBackdrop;
	animation: CommandPaletteAnimation;
	isDrawer: boolean;
	reduce: boolean;
	still: boolean;
	clipList: boolean;
	layoutRows: boolean;
	motionRows: boolean;
	filtering: boolean;
	hasIcons: boolean;
	filtered: Array<CommandItem>;
	grouped: Array<GroupedEntry>;
	activeIndex: number;
	inputRef: RefObject<HTMLInputElement | null>;
	listRef: RefObject<HTMLDivElement | null>;
	panelRef: RefObject<HTMLDivElement | null>;
	dragControls: DragControls;
	panelOpen: TargetAndTransition;
	panelClosed: TargetAndTransition;
	panelEnter: Transition;
	panelExit: Transition;
	backdropEnter: Transition;
	backdropExit: Transition;
	filterLayout: Transition;
	filterEnter: Transition;
	filterExit: Transition;
	highlightEnter: Transition;
	onDismiss: () => void;
	onKeyDown: (event: ReactKeyboardEvent) => void;
	onDrawerDragEnd: (event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => void;
	onFinishExit: () => void;
	onStartDrawerDrag: (event: ReactPointerEvent<HTMLDivElement>) => void;
	onQueryChange: (value: string) => void;
	onSelect: (item: CommandItem) => void;
	onActiveChange: (index: number) => void;
};

function panelClassName(isDrawer: boolean, open: boolean, width: CommandPaletteWidth, className: string | undefined): string {
	return cn(
		"flex w-full flex-col overflow-hidden bg-card outline-none",
		isDrawer
			? "max-h-[92dvh] rounded-t-2xl border-t border-border pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-5px_40px_-10px_rgba(0,0,0,0.15)]"
			: cn("rounded-2xl border border-border shadow-2xl", WIDTH_CLASS[width]),
		open ? "pointer-events-auto" : "pointer-events-none",
		className,
	);
}

/**
 * Portaled command dialog / bottom drawer shell (backdrop + panel chrome + list).
 */
export default function CommandPalettePanel(props: CommandPalettePanelProps): ReactNode {
	const {
		open,
		uid,
		label,
		listLabel,
		placeholder,
		countLabel,
		drawerHint,
		closeHint,
		query,
		width,
		className,
		listClassName,
		header,
		footer,
		emptyMessage,
		backdrop,
		animation,
		isDrawer,
		reduce,
		still,
		clipList,
		layoutRows,
		motionRows,
		filtering,
		hasIcons,
		filtered,
		grouped,
		activeIndex,
		inputRef,
		listRef,
		panelRef,
		dragControls,
		panelOpen,
		panelClosed,
		panelEnter,
		panelExit,
		backdropEnter,
		backdropExit,
		filterLayout,
		filterEnter,
		filterExit,
		highlightEnter,
		onDismiss,
		onKeyDown,
		onDrawerDragEnd,
		onFinishExit,
		onStartDrawerDrag,
		onQueryChange,
		onSelect,
		onActiveChange,
	} = props;

	// Constants
	const dragging = isDrawer && !reduce;

	return (
		<div aria-hidden={open ? undefined : true} className={cn("fixed inset-0 z-100", open ? "pointer-events-auto" : "pointer-events-none")}>
			<CommandPaletteScrim open={open} backdrop={backdrop} backdropEnter={backdropEnter} backdropExit={backdropExit} onDismiss={onDismiss} />
			<div className={cn("pointer-events-none absolute inset-0 flex", isDrawer ? "items-end" : "items-start justify-center p-4 pt-[18vh]")}>
				<m.div
					ref={panelRef}
					initial={panelClosed}
					tabIndex={-1}
					onKeyDown={onKeyDown}
					onDragEnd={onDrawerDragEnd}
					dragControls={dragControls}
					onAnimationComplete={onFinishExit}
					inert={open ? undefined : true}
					animate={open ? panelOpen : panelClosed}
					role={open ? "dialog" : undefined}
					aria-label={label}
					aria-modal={open ? true : undefined}
					transition={open ? panelEnter : panelExit}
					drag={dragging ? "y" : false}
					dragListener={false}
					dragConstraints={{ top: 0, bottom: 0 }}
					dragElastic={dragging ? { top: 0, bottom: 0.12 } : false}
					onClick={(event) => event.stopPropagation()}
					className={panelClassName(isDrawer, open, width, className)}
				>
					{isDrawer && (
						<>
							<p className="sr-only">{drawerHint}</p>
							<CommandPaletteDrawerHandle onPointerDown={onStartDrawerDrag} />
						</>
					)}
					{header}
					<CommandPaletteSearch
						open={open}
						uid={uid}
						query={query}
						placeholder={placeholder}
						countLabel={countLabel}
						closeHint={closeHint}
						resultCount={filtered.length}
						activeIndex={activeIndex}
						inputRef={inputRef}
						onQueryChange={onQueryChange}
					/>
					<CommandPaletteList
						uid={uid}
						listRef={listRef}
						listLabel={listLabel}
						listClassName={listClassName}
						grouped={grouped}
						filtered={filtered}
						activeIndex={activeIndex}
						hasIcons={hasIcons}
						isDrawer={isDrawer}
						clipList={clipList}
						layoutRows={layoutRows}
						motionRows={motionRows}
						filtering={filtering}
						still={still}
						animation={animation}
						reduce={reduce}
						emptyMessage={emptyMessage}
						filterLayout={filterLayout}
						filterEnter={filterEnter}
						filterExit={filterExit}
						highlightEnter={highlightEnter}
						onSelect={onSelect}
						onActiveChange={onActiveChange}
					/>
					{footer}
				</m.div>
			</div>
		</div>
	);
}
