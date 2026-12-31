import { CaretDownIcon, SortAscendingIcon, SortDescendingIcon } from "@phosphor-icons/react";
import { MENU_ITEM, MENU_POPUP, MenuRule } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Menu } from "@base-ui/react/menu";

import type { UnitPages, UnitSort } from "../utils/useUnitPages.ts";
import type { ReactNode } from "react";

type UnitOrderProps = Pick<UnitPages, "sort" | "sorts" | "setSort" | "newest" | "flip">;

const LABEL = "px-2.5 pt-0.5 pb-1 text-[11.5px] font-medium text-muted-foreground";
const DOT = "size-1.5 shrink-0 rounded-full bg-foreground";
const BUTTON =
	"inline-flex h-8 items-center rounded-full text-[13px] font-medium text-foreground/75 transition-colors hover:bg-foreground/8 hover:text-foreground";

/**
 * The order of the episodes or chapters: by their number, or by what is new. The arrow turns it around with one press; the menu has both.
 *
 * @example
 * ```tsx
 * <UnitOrder sort="number" sorts={["number", "fresh"]} setSort={setSort} newest flip={flip} />
 * ```
 */
export default function UnitOrder({ sort, sorts, setSort, newest, flip }: UnitOrderProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const Arrow = newest ? SortDescendingIcon : SortAscendingIcon;
	const ways = [true, false].map((value) => ({ value, name: t(`series.sort.${sort}.${value ? "down" : "up"}`) }));
	const way = ways.find(({ value }) => value === newest)?.name;

	return (
		<div className="mb-1 flex shrink-0 items-center">
			<button
				type="button"
				data-order-flip
				onClick={flip}
				title={way}
				aria-label={`${t("series.sort")}: ${way ?? ""}`}
				className={cn(FOCUS_RING, BUTTON, "w-8 justify-center")}
			>
				<Arrow aria-hidden weight="bold" className="size-4" />
			</button>
			<Menu.Root modal={false}>
				<Menu.Trigger
					data-order-menu
					aria-label={`${t("series.sort")}: ${t(`series.sort.${sort}`)}`}
					className={cn(FOCUS_RING, BUTTON, "gap-1 px-2 data-popup-open:bg-foreground/10")}
				>
					<span className="@max-[44rem]:sr-only">{t(`series.sort.${sort}`)}</span>
					<CaretDownIcon aria-hidden weight="bold" className="size-3 opacity-60" />
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner align="end" sideOffset={6} collisionPadding={8} className="z-50 outline-none">
						<Menu.Popup className={cn(MENU_POPUP, "max-w-72")}>
							<Menu.RadioGroup value={sort} onValueChange={(next: UnitSort): void => setSort(next)}>
								<Menu.Group>
									<Menu.GroupLabel className={LABEL}>{t("series.sort")}</Menu.GroupLabel>
									{sorts.map((value) => (
										<Menu.RadioItem key={value} value={value} className={cn(MENU_ITEM, "h-auto min-h-8.5 justify-between py-1.5")}>
											<span>
												{t(`series.sort.${value}`)}
												{value === "fresh" && <span className="block text-[12px] text-pretty text-muted-foreground">{t("series.sort.fresh.hint")}</span>}
											</span>
											<Menu.RadioItemIndicator className={DOT} />
										</Menu.RadioItem>
									))}
								</Menu.Group>
							</Menu.RadioGroup>
							<MenuRule />
							<Menu.RadioGroup
								value={newest}
								onValueChange={(next: boolean): void => {
									if (next !== newest) flip();
								}}
							>
								{ways.map(({ value, name }) => (
									<Menu.RadioItem key={name} value={value} className={cn(MENU_ITEM, "justify-between")}>
										{name}
										<Menu.RadioItemIndicator className={DOT} />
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
