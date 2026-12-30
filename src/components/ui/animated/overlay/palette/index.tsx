import CommandPalettePanel from "@/components/ui/animated/overlay/palette/parts/CommandPalettePanel.tsx";
import useCommandPalette from "@/components/ui/animated/overlay/palette/utils/useCommandPalette.ts";
import { createPortal } from "react-dom";

import type { CommandPaletteAnimation, CommandPaletteBackdrop } from "@/components/ui/animated/overlay/palette/utils/motion.ts";
import type { CommandItem, CommandPaletteWidth } from "@/components/ui/animated/overlay/palette/utils/utils.ts";
import type { ReactNode } from "react";

interface CommandPaletteProps {
	items: Array<CommandItem>;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	/** Cmd/Ctrl + this key. `false` leaves the instance off the shortcut registry. */
	shortcut?: string | false;
	placeholder?: string;
	emptyMessage?: ReactNode;
	/** Dialog name. Defaults to "Command palette". */
	label?: string;
	/** Listbox name. Defaults to "Commands". */
	listLabel?: string;
	/** Read out as the matches change. Defaults to "3 commands". */
	countLabel?: (count: number) => string;
	/** Read out on the bottom drawer: how to dismiss it. */
	drawerHint?: string;
	/** Trailing dismiss chip. `false` hides it. */
	closeHint?: string | false;
	/** Extra match on top of label, group, and keywords. Empty query still shows every item. */
	filter?: (item: CommandItem, query: string) => boolean;
	/**
	 * More for what is typed, that is too much to list before (the series of a library). It ranks its own finds and gives few. They come
	 * first, unless the name of a command begins with what is typed. Keep it stable between renders.
	 */
	search?: (query: string) => ReadonlyArray<CommandItem>;
	/** Dismiss after a command runs. Defaults to true. */
	closeOnSelect?: boolean;
	width?: CommandPaletteWidth;
	/** Panel entrance. Defaults to a short snappy settle. */
	animation?: CommandPaletteAnimation;
	/** Page cover behind the panel. Defaults to a light blur. */
	backdrop?: CommandPaletteBackdrop;
	listClassName?: string;
	className?: string;
	header?: ReactNode;
	footer?: ReactNode;
}

/**
 * Keyboard-first command list. One shortcut is shared by every mounted palette:
 * the open one takes it, otherwise the palette nearest the top of the viewport.
 *
 * Pass `shortcut={false}` when a page mounts more than one and only a button should open it.
 * Below the `lg` breakpoint the panel is a bottom drawer — drag the handle down to dismiss.
 * The shell stays put until it closes, so a resize mid-session does not swap layouts.
 * `animation` and `backdrop` pick the entrance. `filter` replaces the default fuzzy match.
 * `header` and `footer` sit outside the listbox. The first few rows stagger in while the query is empty.
 * Typing slides the matches into place. Catalogs longer than 24 commands fade the matches in instead.
 *
 * @example
 * ```tsx
 * <CommandPalette items={commands} shortcut="k" width="md" closeOnSelect />
 * ```
 */
export function CommandPalette(props: CommandPaletteProps): ReactNode {
	const palette = useCommandPalette(props);

	return (
		<>
			<span ref={palette.anchorRef} aria-hidden className="block h-0 w-0 overflow-hidden" />
			{palette.mounted && palette.present && typeof document !== "undefined"
				? createPortal(
						<CommandPalettePanel
							open={palette.open}
							uid={palette.uid}
							label={palette.label}
							listLabel={palette.listLabel}
							placeholder={palette.placeholder}
							countLabel={palette.countLabel}
							drawerHint={palette.drawerHint}
							closeHint={palette.closeHint}
							query={palette.query}
							width={palette.width}
							className={palette.className}
							listClassName={palette.listClassName}
							header={palette.header}
							footer={palette.footer}
							emptyMessage={palette.emptyMessage}
							backdrop={palette.backdrop}
							animation={palette.animation}
							isDrawer={palette.isDrawer}
							reduce={palette.reduce}
							still={palette.still}
							clipList={palette.clipList}
							layoutRows={palette.layoutRows}
							motionRows={palette.motionRows}
							filtering={palette.filtering}
							hasIcons={palette.hasIcons}
							filtered={palette.filtered}
							grouped={palette.grouped}
							activeIndex={palette.activeIndex}
							inputRef={palette.inputRef}
							listRef={palette.listRef}
							panelRef={palette.panelRef}
							dragControls={palette.dragControls}
							panelOpen={palette.panelOpen}
							panelClosed={palette.panelClosed}
							panelEnter={palette.panelEnter}
							panelExit={palette.panelExit}
							backdropEnter={palette.backdropEnter}
							backdropExit={palette.backdropExit}
							filterLayout={palette.filterLayout}
							filterEnter={palette.filterEnter}
							filterExit={palette.filterExit}
							highlightEnter={palette.highlightEnter}
							onDismiss={() => palette.setOpen(false)}
							onKeyDown={palette.onKeyDown}
							onDrawerDragEnd={palette.onDrawerDragEnd}
							onFinishExit={palette.finishExit}
							onStartDrawerDrag={palette.startDrawerDrag}
							onQueryChange={palette.updateQuery}
							onSelect={palette.selectItem}
							onActiveChange={palette.setActive}
						/>,
						document.body,
					)
				: null}
		</>
	);
}
