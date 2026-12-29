import { LIBRARY_CARDS, LIBRARY_LAYOUTS, LIBRARY_SIZES, LIBRARY_SORTS } from "@/components/pages/Library/utils/choices.ts";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import Select from "@/components/ui/Select.tsx";
import PillLink from "./PillLink.tsx";

import type { ReactNode } from "react";

/**
 * Settings → Appearance → Library: the same choices the page has, and whether the hero follows the pointer, which it has no button for (F155, F167, F172, D-79).
 *
 * Trap: the card style and its size are the ones of the mode the app is in; the other mode keeps its own.
 *
 * @example
 * ```tsx
 * <LibraryGroup />
 * ```
 */
export default function LibraryGroup(): ReactNode {
	// Hooks
	const t = useT();
	const { mode } = useLayout();
	const { value: library, ready, patch } = useSettingsSlice("library");

	return (
		<>
			<SettingGroupTitle>{t("settings.library.group")}</SettingGroupTitle>
			<SegmentedRow
				disabled={!ready}
				value={library.view}
				title={t("library.view")}
				hint={t("settings.library.viewHint")}
				onChange={(view): void => patch({ view })}
				options={LIBRARY_LAYOUTS.map((value) => ({ value, label: t(`library.view.${value}`) }))}
			/>
			<SettingRow title={t("library.card.title")} hint={t("settings.library.cardHint", { mode })}>
				<Select
					disabled={!ready}
					value={library.cardStyle[mode]}
					ariaLabel={t("library.card.title")}
					onChange={(card): void => patch({ cardStyle: { ...library.cardStyle, [mode]: card } })}
					options={LIBRARY_CARDS.map((value) => ({ value, label: t(`library.card.${value}`) }))}
				/>
			</SettingRow>
			<SegmentedRow
				disabled={!ready}
				title={t("library.cards.size")}
				value={library.cardSize[mode]}
				hint={t("settings.library.sizeHint", { mode })}
				onChange={(size): void => patch({ cardSize: { ...library.cardSize, [mode]: size } })}
				options={LIBRARY_SIZES.map((value) => ({ value, label: t(`library.cards.size.${value}`) }))}
			/>
			<SettingRow title={t("library.cards.show")} hint={t("settings.library.showHint")}>
				<PillLink to="/Library?settings=1">{t("library.settings.open")}</PillLink>
			</SettingRow>
			<SettingRow title={t("library.sort")} hint={t("settings.library.sortHint")}>
				<Select
					disabled={!ready}
					value={library.sort}
					ariaLabel={t("library.sort")}
					onChange={(sort): void => patch({ sort })}
					options={LIBRARY_SORTS.map((value) => ({ value, label: t(`library.sort.${value}`, { mode }) }))}
				/>
			</SettingRow>
			<SwitchRow
				disabled={!ready}
				checked={library.groupFranchises}
				title={t("settings.library.stacks")}
				hint={t("settings.library.stacksHint")}
				onChange={(groupFranchises): void => patch({ groupFranchises })}
			/>
			<SwitchRow
				disabled={!ready}
				checked={library.hoverCard}
				title={t("settings.library.hover")}
				hint={t("settings.library.hoverHint")}
				onChange={(hoverCard): void => patch({ hoverCard })}
			/>
			<SwitchRow
				disabled={!ready}
				checked={library.unwatchedBadge}
				title={t("settings.library.badge", { mode })}
				hint={t("settings.library.badgeHint", { mode })}
				onChange={(unwatchedBadge): void => patch({ unwatchedBadge })}
			/>
			<SettingRow title={t("settings.folders.short")} hint={t("settings.folders.shortHint")}>
				<PillLink to="/Settings?g=library">{t("settings.folders.open")}</PillLink>
			</SettingRow>
		</>
	);
}
