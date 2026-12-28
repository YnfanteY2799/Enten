import { BookmarkSimpleIcon, CaretDownIcon, CheckIcon, TrashIcon } from "@phosphor-icons/react";
import { MENU_ITEM, MENU_POPUP, MenuItem, MenuRule } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Menu } from "@base-ui/react/menu";
import { PILL } from "./card.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ListStatus } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

const STATUSES: ReadonlyArray<ListStatus> = ["current", "planning", "completed", "paused", "dropped", "repeating"];

/**
 * *Plan* while the series is not in the library. Then the shelf it is on, with the others and *Remove from library* in a menu.
 *
 * @example
 * ```tsx
 * <StatusMenu page={page} />
 * ```
 */
export default function StatusMenu({ page, compact = false }: { page: SeriesPageModel; compact?: boolean }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { item, edits, setStatus, detail } = page;
	const { mode, series } = detail;
	const size = compact && "h-9 px-4 text-[13.5px]";

	if (!item) {
		return (
			<button type="button" title={t("series.plan.hint")} onClick={(): void => setStatus("planning")} className={cn(FOCUS_RING, PILL, size)}>
				<BookmarkSimpleIcon aria-hidden weight="bold" className="size-4" />
				{t("series.plan")}
			</button>
		);
	}

	return (
		<Menu.Root modal={false}>
			<Menu.Trigger aria-label={t("series.status.change", { status: t(`library.status.${item.status}`, { mode }) })} className={cn(FOCUS_RING, PILL, size)}>
				<BookmarkSimpleIcon aria-hidden weight="fill" className="size-4 text-primary" />
				{t(`library.status.${item.status}`, { mode })}
				<CaretDownIcon aria-hidden weight="bold" className="size-3 opacity-70" />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={6} className="z-50 outline-none">
					<Menu.Popup className={MENU_POPUP}>
						<Menu.RadioGroup
							value={item.status}
							onValueChange={(next: ListStatus): void => setStatus(next)}
							aria-label={t("library.status.legend", { name: series.title })}
						>
							{STATUSES.map((status) => (
								<Menu.RadioItem key={status} value={status} closeOnClick className={MENU_ITEM}>
									<span className="grid size-4 shrink-0 place-items-center">
										<Menu.RadioItemIndicator>
											<CheckIcon aria-hidden weight="bold" className="size-3.5 text-primary" />
										</Menu.RadioItemIndicator>
									</span>
									{t(`library.status.${status}`, { mode })}
								</Menu.RadioItem>
							))}
						</Menu.RadioGroup>
						<MenuRule />
						<MenuItem icon={TrashIcon} onClick={(): void => edits.remove(item)}>
							{t("library.remove.action")}
						</MenuItem>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
