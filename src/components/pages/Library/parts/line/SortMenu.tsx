import { MENU_ITEM, MENU_POPUP } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { CaretDownIcon, CheckIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { NAMED, PICKED } from "./classes.ts";
import { Menu } from "@base-ui/react/menu";

import type { ShelfSort } from "../../utils/useShelfOrder.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type SortMenuProps = { mode: Mode; sort: ShelfSort; sorts: ReadonlyArray<ShelfSort>; onChange: (sort: ShelfSort) => void };

/**
 * *Order*: the order of the shelf, as a menu like the others of the line.
 *
 * @example
 * ```tsx
 * <SortMenu mode="anime" sort="recent" sorts={LIBRARY_SORTS} onChange={setSort} />
 * ```
 */
export default function SortMenu({ mode, sort, sorts, onChange }: SortMenuProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const name = t(`library.sort.${sort}`, { mode });

	return (
		<div className={NAMED}>
			<span aria-hidden>{t("library.sort")}</span>
			<Menu.Root modal={false}>
				<Menu.Trigger data-sort={sort} aria-label={`${t("library.sort")}: ${name}`} className={cn(PICKED, "inline-flex items-center gap-1.5")}>
					{name}
					<CaretDownIcon aria-hidden weight="bold" className="size-3" />
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner align="end" sideOffset={6} className="z-50 outline-none">
						<Menu.Popup className={MENU_POPUP}>
							<Menu.RadioGroup
								value={sort}
								aria-label={t("library.sort")}
								onValueChange={(value): void => {
									const next = sorts.find((one) => one === value);
									if (next) onChange(next);
								}}
							>
								{sorts.map((one) => (
									<Menu.RadioItem key={one} value={one} closeOnClick className={cn(MENU_ITEM, "data-checked:font-semibold")}>
										<span className="grid size-4 shrink-0 place-items-center">
											<Menu.RadioItemIndicator>
												<CheckIcon aria-hidden weight="bold" className="size-3.5 text-primary" />
											</Menu.RadioItemIndicator>
										</span>
										{t(`library.sort.${one}`, { mode })}
									</Menu.RadioItem>
								))}
							</Menu.RadioGroup>
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
		</div>
	);
}
