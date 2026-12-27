import { MENU_POPUP, MenuItem, MenuRule } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { ArrowLeftIcon, ArrowRightIcon, CaretDownIcon, PencilSimpleIcon, TrashIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Menu } from "@base-ui/react/menu";
import { PICKED } from "./classes.ts";

import type { ReactNode } from "react";

type ShelfMenuProps = {
	name: string;
	/** Its place among the user's shelves, and how many there are. */
	place: number;
	count: number;
	onRename: () => void;
	onMove: (step: 1 | -1) => void;
	onRemove: () => void;
};

/** What can be done with one of your own shelves: rename, move, remove. */
export default function ShelfMenu({ name, place, count, onRename, onMove, onRemove }: ShelfMenuProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<Menu.Root modal={false}>
			<Menu.Trigger aria-label={t("library.own.menu", { name })} className={cn(PICKED, "inline-flex items-center gap-1.5")}>
				{t("library.own.edit")}
				<CaretDownIcon aria-hidden weight="bold" className="size-3.5" />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={6} className="z-50 outline-none">
					<Menu.Popup className={MENU_POPUP}>
						<MenuItem icon={PencilSimpleIcon} onClick={onRename}>
							{t("library.own.rename")}
						</MenuItem>
						{place > 0 && (
							<MenuItem icon={ArrowLeftIcon} onClick={(): void => onMove(-1)}>
								{t("library.own.left")}
							</MenuItem>
						)}
						{place < count - 1 && (
							<MenuItem icon={ArrowRightIcon} onClick={(): void => onMove(1)}>
								{t("library.own.right")}
							</MenuItem>
						)}
						<MenuRule />
						<MenuItem icon={TrashIcon} onClick={onRemove}>
							{t("library.own.remove")}
						</MenuItem>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
