import { CaretRightIcon, DotsThreeIcon, type Icon } from "@phosphor-icons/react";
import { ContextMenu } from "@base-ui/react/context-menu";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { Menu } from "@base-ui/react/menu";

import type { ReactElement, ReactNode } from "react";

/** The popup of a small menu. It is never taller than the room it has: a long one scrolls, so nothing in it is out of the window. */
export const MENU_POPUP =
	"max-h-(--available-height) min-w-56 origin-(--transform-origin) overflow-y-auto overscroll-contain rounded-2xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl outline-none [scrollbar-width:thin] transition-[opacity,scale] duration-150 data-ending-style:scale-97 data-ending-style:opacity-0 data-starting-style:scale-97 data-starting-style:opacity-0 motion-reduce:transition-none";

/** One choice in such a menu. */
export const MENU_ITEM =
	"flex h-8.5 cursor-default items-center gap-2.5 rounded-xl px-2.5 text-[13px] font-medium outline-none select-none data-highlighted:bg-foreground/7 data-disabled:opacity-45";

/** One command in a row's menu. */
export function MenuItem({
	icon: Glyph,
	children,
	onClick,
	className,
}: {
	icon: Icon;
	children: ReactNode;
	onClick: () => void;
	className?: string;
}): ReactNode {
	return (
		<Menu.Item onClick={onClick} className={cn(MENU_ITEM, className)}>
			<Glyph aria-hidden className="size-4 shrink-0 opacity-75" />
			{children}
		</Menu.Item>
	);
}

/**
 * Commands of one kind behind one line, so a long menu stays short. Opens on the pointer, and with the right arrow.
 *
 * @example
 * ```tsx
 * <SubMenu icon={FolderIcon} label={t("series.more.files")}>{items}</SubMenu>
 * ```
 */
export function SubMenu({ icon: Glyph, label, children }: { icon: Icon; label: string; children: ReactNode }): ReactNode {
	return (
		<Menu.SubmenuRoot>
			<Menu.SubmenuTrigger className={cn(MENU_ITEM, "data-popup-open:bg-foreground/7")}>
				<Glyph aria-hidden className="size-4 shrink-0 opacity-75" />
				{label}
				<CaretRightIcon aria-hidden weight="bold" className="ml-auto size-3 opacity-60" />
			</Menu.SubmenuTrigger>
			<Menu.Portal>
				<Menu.Positioner sideOffset={2} alignOffset={-6} collisionPadding={8} className="z-50 outline-none">
					<Menu.Popup className={MENU_POPUP}>{children}</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.SubmenuRoot>
	);
}

/** The hairline between two kinds of commands. */
export function MenuRule(): ReactNode {
	return <Menu.Separator className="mx-2.5 my-1.5 h-px bg-border" />;
}

/**
 * The three dots at the end of a row.
 *
 * @example
 * ```tsx
 * <MoreButton name="Dandadan · E20" busy={false}>{items}</MoreButton>
 * ```
 */
export function MoreButton({ name, busy, tabIndex, children }: { name: string; busy: boolean; tabIndex?: number; children: ReactNode }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<Menu.Root modal={false}>
			<Menu.Trigger
				disabled={busy}
				tabIndex={tabIndex}
				aria-label={t("downloads.menu.more", { name })}
				className={cn(
					FOCUS_RING,
					"grid size-9 shrink-0 place-items-center rounded-full text-foreground/55 transition-colors hover:bg-foreground/7 hover:text-foreground data-popup-open:bg-foreground/10 data-popup-open:text-foreground",
				)}
			>
				<DotsThreeIcon weight="bold" className="size-5" />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={6} className="z-50 outline-none">
					<Menu.Popup className={MENU_POPUP}>{children}</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/**
 * The same commands on a right click, or a long press, anywhere on the row.
 *
 * @example
 * ```tsx
 * <RightClickMenu items={items} row={<div className="…" />}>{content}</RightClickMenu>
 * ```
 */
export function RightClickMenu({ row, items, children }: { row: ReactElement; items: ReactNode; children: ReactNode }): ReactNode {
	return (
		<ContextMenu.Root>
			<ContextMenu.Trigger render={row}>{children}</ContextMenu.Trigger>
			<ContextMenu.Portal>
				<ContextMenu.Positioner className="z-50 outline-none">
					<ContextMenu.Popup className={MENU_POPUP}>{items}</ContextMenu.Popup>
				</ContextMenu.Positioner>
			</ContextMenu.Portal>
		</ContextMenu.Root>
	);
}
