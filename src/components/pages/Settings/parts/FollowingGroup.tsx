import DefaultsDialog from "@/components/pages/Following/parts/rule/DefaultsDialog.tsx";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { ruleText } from "@/components/pages/Following/utils/words.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { releasePrefsOptions } from "@/api/Rules/index.ts";
import StepperRow from "@/components/ui/settings/StepperRow.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQueries } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import type { Mode } from "@/types/common.ts";

const MODES: ReadonlyArray<Mode> = ["anime", "manga"];

/**
 * What a followed series does by itself: whether it downloads or asks, how often Enten looks, and what a rule takes when the series does not
 * say it, and how many of the next ones are kept ready (`trackers-rules.md` §5–§6).
 *
 * @example
 * ```tsx
 * <FollowingGroup />
 * ```
 */
export default function FollowingGroup(): ReactNode {
	// State
	const [editing, setEditing] = useState<Mode | null>(null);

	// Hooks
	const t = useT();
	const { value: downloads, ready, patch: patchDownloads } = useSettingsSlice("downloads");
	const { value: following, patch } = useSettingsSlice("following");
	const { value: prefetch, patch: patchPrefetch } = useSettingsSlice("prefetch");
	const defaults = useQueries({ queries: MODES.map((mode) => ({ ...releasePrefsOptions(mode, null), enabled: isTauriRuntime() })) });

	return (
		<>
			<SettingGroupTitle>{t("rules.settings.group")}</SettingGroupTitle>
			<SwitchRow
				disabled={!ready}
				checked={downloads.autoGrab}
				title={t("rules.settings.autoGrab")}
				hint={t("rules.settings.autoGrab.hint")}
				onChange={(autoGrab): void => patchDownloads({ autoGrab })}
			/>
			<StepperRow
				min={5}
				step={5}
				max={120}
				unit="min"
				disabled={!ready}
				value={following.checkEveryMin}
				title={t("rules.settings.every")}
				hint={t("rules.settings.every.hint")}
				onChange={(checkEveryMin): void => patch({ checkEveryMin })}
			/>
			{MODES.map((mode, at) => {
				const data = defaults[at]?.data;
				return (
					<SettingRow key={mode} title={t("rules.defaults.title", { mode })} hint={data && ruleText(data, mode, null, t)}>
						<Button
							type="button"
							variant="outline"
							data-defaults={mode}
							disabled={!data}
							className="h-9 rounded-full px-4 text-[13px]"
							onClick={(): void => setEditing(mode)}
							aria-label={t("rules.defaults.change", { mode })}
						>
							{t("rules.change")}
						</Button>
					</SettingRow>
				);
			})}
			<SwitchRow
				disabled={!ready}
				checked={prefetch.enabled}
				title={t("rules.settings.ahead")}
				hint={t("rules.settings.ahead.hint")}
				onChange={(enabled): void => patchPrefetch({ enabled })}
			/>
			{prefetch.enabled && (
				<>
					<StepperRow
						min={1}
						max={3}
						step={1}
						disabled={!ready}
						value={prefetch.animeNext}
						title={t("rules.settings.ahead.anime")}
						onChange={(animeNext): void => patchPrefetch({ animeNext })}
					/>
					<StepperRow
						min={1}
						max={10}
						step={1}
						disabled={!ready}
						value={prefetch.mangaNext}
						title={t("rules.settings.ahead.manga")}
						onChange={(mangaNext): void => patchPrefetch({ mangaNext })}
					/>
					<SwitchRow
						disabled={!ready}
						checked={prefetch.unmeteredOnly}
						title={t("rules.settings.ahead.unmetered")}
						hint={t("rules.settings.ahead.unmetered.hint")}
						onChange={(unmeteredOnly): void => patchPrefetch({ unmeteredOnly })}
					/>
				</>
			)}
			{MODES.map((mode) => (
				<DefaultsDialog key={mode} mode={mode} open={editing === mode} onClose={(): void => setEditing(null)} />
			))}
		</>
	);
}
