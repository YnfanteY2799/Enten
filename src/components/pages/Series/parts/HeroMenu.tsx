import { ArrowsLeftRightIcon, ArrowSquareOutIcon, DotsThreeCircleIcon, FolderOpenIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { MENU_POPUP, MenuItem, MenuRule } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { openUrl } from "@tauri-apps/plugin-opener";
import { cn } from "@/utils/functions/helpers.ts";
import { Menu } from "@base-ui/react/menu";
import { useNavigate } from "react-router";
import { PILL } from "./card.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

/**
 * *More*: its folder, a search of your own, its AniList page, and *These files are another series*.
 *
 * @example
 * ```tsx
 * <HeroMenu page={page} onWrongSeries={() => setMoving(files)} />
 * ```
 */
export default function HeroMenu({ page, onWrongSeries }: { page: SeriesPageModel; onWrongSeries: () => void }): ReactNode {
	// Hooks
	const t = useT();
	const navigate = useNavigate();

	// Constants
	const { series, mode, units, extras } = page.detail;
	const file = [...units.map((unit) => unit.file), ...extras].find((one) => one && !one.missing);
	const { anilistId, title, titleRomaji } = series;

	return (
		<Menu.Root modal={false}>
			<Menu.Trigger className={cn(FOCUS_RING, PILL)}>
				<DotsThreeCircleIcon aria-hidden weight="bold" className="size-4.5" />
				{t("series.more")}
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={6} className="z-50 outline-none">
					<Menu.Popup className={MENU_POPUP}>
						{file && (
							<MenuItem icon={FolderOpenIcon} onClick={(): void => void revealFiles(file.path, t("series.file.gone"))}>
								{t("series.more.folder")}
							</MenuItem>
						)}
						<MenuItem icon={MagnifyingGlassIcon} onClick={(): void => void navigate(`/Search?q=${encodeURIComponent(titleRomaji ?? title)}`)}>
							{t("series.more.search")}
						</MenuItem>
						{anilistId > 0 && (
							<MenuItem icon={ArrowSquareOutIcon} onClick={(): void => void openUrl(`https://anilist.co/${mode}/${String(anilistId)}`).catch(() => undefined)}>
								{t("series.more.anilist")}
							</MenuItem>
						)}
						{file && (
							<>
								<MenuRule />
								<MenuItem icon={ArrowsLeftRightIcon} onClick={onWrongSeries}>
									{t("series.more.wrong")}
								</MenuItem>
							</>
						)}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
