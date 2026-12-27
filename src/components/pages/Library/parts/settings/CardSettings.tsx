import { currentSlice, saveSlice, type LibraryPrefs } from "@/stores/settingsStore.ts";
import useUndoableSlice from "@/utils/hooks/useUndoableSlice.ts";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import { firstCards, LIBRARY_SIZES } from "../../utils/choices.ts";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import SheetGroup from "@/components/ui/settings/SheetGroup.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import CardShowPicks from "./CardShowPicks.tsx";
import CardSamples from "../CardSamples.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * How the cards look (D-79, D-80, D-83): the style, drawn with one of your own series, the size and what a card says. All of it is of this
 * mode, but for the unwatched badge.
 *
 * @example
 * ```tsx
 * <CardSettings id="lib-settings-cards" mode="anime" sample={item} />
 * ```
 */
export default function CardSettings({ id, mode, sample }: { id: string; mode: Mode; sample: LibraryItem }): ReactNode {
	// Hooks
	const t = useT();
	const { value: prefs, ready, patch } = useUndoableSlice("library", true);

	// Constants
	const { view, cardStyle, cardSize, cardShow, unwatchedBadge } = prefs;
	const look = cardStyle[mode];

	// Functions
	/** The other mode can have changed since, so Undo puts back this one alone. */
	function putBack(before: LibraryPrefs): void {
		const now = currentSlice("library");
		saveSlice("library", {
			cardStyle: { ...now.cardStyle, [mode]: before.cardStyle[mode] },
			cardSize: { ...now.cardSize, [mode]: before.cardSize[mode] },
			cardShow: { ...now.cardShow, [mode]: before.cardShow[mode] },
		});
	}

	function reset(): void {
		const first = firstCards(mode);
		patch({
			cardStyle: { ...cardStyle, [mode]: first.card },
			cardSize: { ...cardSize, [mode]: first.size },
			cardShow: { ...cardShow, [mode]: first.show },
		});
		showToast({ key: `cards-${mode}`, text: t("library.cards.wasReset", { mode }), undo: () => putBack(prefs) });
	}

	return (
		<SheetGroup
			id={id}
			title={t("library.cards")}
			summary={t("library.cards.saved", { mode })}
			lead={
				<div className="mt-3.5 mb-4">
					<CardSamples
						look={look}
						sample={sample}
						onLook={(card): void => patch({ cardStyle: { ...cardStyle, [mode]: card } }, { name: t("library.card.title"), value: t(`library.card.${card}`) })}
					/>
				</div>
			}
		>
			<SegmentedRow
				value={cardSize[mode]}
				title={t("library.cards.size")}
				disabled={!ready || view !== "grid"}
				hint={t("library.cards.gridSize")}
				options={LIBRARY_SIZES.map((value) => ({ value, label: t(`library.cards.size.${value}`) }))}
				onChange={(size): void => patch({ cardSize: { ...cardSize, [mode]: size } }, { name: t("library.cards.size"), value: t(`library.cards.size.${size}`) })}
			/>
			<CardShowPicks
				mode={mode}
				look={look}
				view={view}
				show={cardShow[mode]}
				onChange={(show, one): void =>
					patch(
						{ cardShow: { ...cardShow, [mode]: show } },
						{ name: t(`library.cards.show.${one}`, { mode }), value: t(show.includes(one) ? "undo.on" : "undo.off") },
					)
				}
			/>
			<SwitchRow
				disabled={!ready}
				checked={unwatchedBadge}
				title={t("settings.library.badge", { mode })}
				hint={t("settings.library.badgeHint", { mode })}
				onChange={(on): void => patch({ unwatchedBadge: on }, { name: t("settings.library.badge", { mode }), value: t(on ? "undo.on" : "undo.off") })}
			/>
			<SettingRow title={t("library.cards.reset")} hint={t("library.cards.reset.hint")}>
				<Button type="button" variant="outline" disabled={!ready} onClick={reset} className="h-8.5 rounded-full bg-transparent px-4 text-[13px]">
					{t("library.cards.reset.action")}
				</Button>
			</SettingRow>
		</SheetGroup>
	);
}
