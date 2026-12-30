import { MENU_ITEM, MenuItem, MenuRule, SubMenu } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { CheckIcon, ListBulletsIcon, TagIcon } from "@phosphor-icons/react";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { MARKERS } from "../../utils/marks.ts";
import useMarks from "../../utils/useMarks.ts";
import { Menu } from "@base-ui/react/menu";

import type { SeriesPageModel } from "../../utils/useSeriesPage.ts";
import type { Unit } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

const NONE = "none";

/**
 * *Canon or filler* in the menu of an episode (F27): canon, mixed, filler, a recap, or nothing; and the guide, for many at once.
 *
 * @example
 * ```tsx
 * <MarkMenu page={page} unit={unit} />
 * ```
 */
export default function MarkMenu({ page, unit }: { page: SeriesPageModel; unit: Unit }): ReactNode {
	// Hooks
	const t = useT();
	const { mark } = useMarks(page);
	const [, patchParams] = useUrlParams();

	return (
		<SubMenu icon={TagIcon} label={t("series.marks.as")}>
			<Menu.RadioGroup
				value={unit.marker ?? NONE}
				aria-label={t("series.marks.as")}
				onValueChange={(choice: string): void => mark([unit], MARKERS.find((one) => one === choice) ?? null)}
			>
				{[...MARKERS, NONE].map((choice) => (
					<Menu.RadioItem key={choice} value={choice} closeOnClick className={MENU_ITEM}>
						<span className="grid size-4 shrink-0 place-items-center">
							<Menu.RadioItemIndicator>
								<CheckIcon aria-hidden weight="bold" className="size-3.5 text-primary" />
							</Menu.RadioItemIndicator>
						</span>
						{t("series.marks.kind", { kind: choice })}
					</Menu.RadioItem>
				))}
			</Menu.RadioGroup>
			<MenuRule />
			<MenuItem icon={ListBulletsIcon} onClick={(): void => patchParams({ guide: "1" })}>
				{t("series.marks.many")}
			</MenuItem>
		</SubMenu>
	);
}
