import { MENU_ITEM, MENU_POPUP, MenuItem, MenuRule } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { ArrowLeftIcon, ArrowRightIcon, BroomIcon, CaretDownIcon, CheckIcon, PencilSimpleIcon, TrashIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Menu } from "@base-ui/react/menu";
import { PICKED } from "./classes.ts";

import type { ReactNode } from "react";

export type ShelfMenuProps = {
	/** Filled by hand, or by a filter. */
	kind: "category" | "own";
	name: string;
	/** Its place among the ones of its kind, and how many there are. */
	place: number;
	count: number;
	onRename: () => void;
	onMove: (step: 1 | -1) => void;
	onRemove: () => void;
	/** *New series go here*, for a category. */
	takesNew: { on: boolean; onChange: (on: boolean) => void } | null;
	/** *Hidden*, for a category. A hidden one takes no new series: they would vanish as they arrive. */
	hidden: { on: boolean; onChange: (on: boolean) => void } | null;
	/** *Cleanup rule…*, for a category. */
	onCleanup?: () => void;
};

const WORDS = { category: "library.cat", own: "library.own" } as const;

/** What can be done with a category or with one of your own shelves: rename, move, remove. */
export default function ShelfMenu({ kind, name, place, count, onRename, onMove, onRemove, takesNew, hidden, onCleanup }: ShelfMenuProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const checks = [
		...(takesNew && !hidden?.on ? [{ key: "library.cat.takesNew", ...takesNew }] : []),
		...(hidden ? [{ key: "library.cat.hidden", ...hidden }] : []),
	];

	return (
		<Menu.Root modal={false}>
			<Menu.Trigger aria-label={t(`${WORDS[kind]}.menu`, { name })} className={cn(PICKED, "inline-flex items-center gap-1.5")}>
				{t(`${WORDS[kind]}.edit`)}
				<CaretDownIcon aria-hidden weight="bold" className="size-3" />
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
						{onCleanup && (
							<MenuItem icon={BroomIcon} onClick={onCleanup}>
								{t("library.cleanup.action")}
							</MenuItem>
						)}
						{checks.length > 0 && <MenuRule />}
						{checks.map(({ key, on, onChange }) => (
							<Menu.CheckboxItem key={key} checked={on} onCheckedChange={onChange} closeOnClick className={MENU_ITEM}>
								<span className="grid size-4 shrink-0 place-items-center">
									<Menu.CheckboxItemIndicator>
										<CheckIcon aria-hidden weight="bold" className="size-3.5 text-primary" />
									</Menu.CheckboxItemIndicator>
								</span>
								{t(key)}
							</Menu.CheckboxItem>
						))}
						<MenuRule />
						<MenuItem icon={TrashIcon} onClick={onRemove}>
							{t(`${WORDS[kind]}.remove`)}
						</MenuItem>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
