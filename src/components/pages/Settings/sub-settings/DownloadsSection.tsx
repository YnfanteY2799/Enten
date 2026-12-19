import { useSettingsSlice, type SeedAction, type StalledAction } from "@/stores/settingsStore.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import SettingSection from "../parts/SettingSection.tsx";
import NumberStepper from "@/components/ui/settings/NumberStepper.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useNavigate } from "react-router";

import type { ReactNode } from "react";

type DownloadsSectionProps = { title: string; mark: string };

const SEED_ACTION_OPTIONS: Array<{ value: SeedAction; labelKey: string }> = [
	{ value: "pause", labelKey: "settings.downloads.seedAction.pause" },
	{ value: "remove", labelKey: "settings.downloads.seedAction.remove" },
];

const STALLED_ACTION_OPTIONS: Array<{ value: StalledAction; labelKey: string }> = [
	{ value: "offer", labelKey: "settings.downloads.stalledAction.offer" },
	{ value: "auto", labelKey: "settings.downloads.stalledAction.auto" },
	{ value: "off", labelKey: "settings.downloads.stalledAction.off" },
];

/**
 * Downloads (M04b slice): Sharing rules on `downloads.*` and Disk guard on `storage.*`. Folders, queue and bandwidth are not here yet.
 *
 * Trap: `reserveGb` is clamped by the backend to 5–500 in steps of 5; the stepper mirrors that and the next disk check picks it up without a restart.
 *
 * @example
 * ```tsx
 * <DownloadsSection title="Downloads" mark="取得" />
 * ```
 */
export default function DownloadsSection({ title, mark }: DownloadsSectionProps): ReactNode {
	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const { value: downloads, ready: downloadsReady, patch: patchDownloads } = useSettingsSlice("downloads");
	const { value: storage, ready: storageReady, patch: patchStorage } = useSettingsSlice("storage");

	return (
		<SettingSection title={title} mark={mark}>
			<SettingGroupTitle>{t("settings.downloads.group.sharing")}</SettingGroupTitle>

			<SettingRow title={t("settings.downloads.seedRatio")} hint={t("settings.downloads.seedRatioHint")}>
				<NumberStepper
					min={0}
					max={20}
					step={0.25}
					disabled={!downloadsReady}
					value={downloads.seedRatio}
					ariaLabel={t("settings.downloads.seedRatio")}
					onChange={(seedRatio): void => patchDownloads({ seedRatio })}
				/>
			</SettingRow>

			<SettingRow title={t("settings.downloads.seedHours")} hint={t("settings.downloads.seedHoursHint")}>
				<NumberStepper
					min={0}
					unit="h"
					step={1}
					max={8760}
					disabled={!downloadsReady}
					value={downloads.seedHours}
					ariaLabel={t("settings.downloads.seedHours")}
					onChange={(seedHours): void => patchDownloads({ seedHours })}
				/>
			</SettingRow>

			<SettingRow title={t("settings.downloads.seedAction")} hint={t("settings.downloads.seedActionHint")}>
				<Segmented
					aria-label={t("settings.downloads.seedAction")}
					value={downloads.seedAction}
					disabled={!downloadsReady}
					onValueChange={(next): void => patchDownloads({ seedAction: next })}
					options={SEED_ACTION_OPTIONS.map(({ value, labelKey }) => ({ value, label: t(labelKey) }))}
				/>
			</SettingRow>

			<SettingRow title={t("settings.downloads.seedPrivate")} hint={t("settings.downloads.seedPrivateHint")}>
				<Switch
					disabled={!downloadsReady}
					checked={downloads.seedPrivate}
					ariaLabel={t("settings.downloads.seedPrivate")}
					onCheckedChange={(next): void => patchDownloads({ seedPrivate: next })}
				/>
			</SettingRow>

			<SettingRow title={t("settings.downloads.stopWhenDone")} hint={t("settings.downloads.stopWhenDoneHint")}>
				<Switch
					disabled={!downloadsReady}
					checked={downloads.stopWhenDone}
					ariaLabel={t("settings.downloads.stopWhenDone")}
					onCheckedChange={(next): void => patchDownloads({ stopWhenDone: next })}
				/>
			</SettingRow>

			<SettingGroupTitle>{t("settings.downloads.group.stalled")}</SettingGroupTitle>

			<SettingRow title={t("settings.downloads.stalledAfter")} hint={t("settings.downloads.stalledAfterHint")}>
				<NumberStepper
					min={5}
					max={720}
					step={5}
					unit="min"
					disabled={!downloadsReady}
					value={downloads.stalledAfterMin}
					ariaLabel={t("settings.downloads.stalledAfter")}
					onChange={(stalledAfterMin): void => patchDownloads({ stalledAfterMin })}
				/>
			</SettingRow>

			<SettingRow title={t("settings.downloads.stalledAction")} hint={t("settings.downloads.stalledActionHint")}>
				<Segmented
					aria-label={t("settings.downloads.stalledAction")}
					value={downloads.stalledAction}
					disabled={!downloadsReady}
					onValueChange={(next): void => patchDownloads({ stalledAction: next })}
					options={STALLED_ACTION_OPTIONS.map(({ value, labelKey }) => ({ value, label: t(labelKey) }))}
				/>
			</SettingRow>

			<SettingGroupTitle>{t("settings.downloads.group.disk")}</SettingGroupTitle>

			<SettingRow title={t("settings.downloads.reserveGb")} hint={t("settings.downloads.reserveGbHint")}>
				<NumberStepper
					ariaLabel={t("settings.downloads.reserveGb")}
					unit="GB"
					disabled={!storageReady}
					min={5}
					max={500}
					step={5}
					value={storage.reserveGb}
					onChange={(reserveGb): void => patchStorage({ reserveGb })}
				/>
			</SettingRow>

			<SettingRow title={t("settings.downloads.preflight")} hint={t("settings.downloads.preflightHint")}>
				<Switch
					disabled={!storageReady}
					checked={storage.preflight}
					ariaLabel={t("settings.downloads.preflight")}
					onCheckedChange={(next): void => patchStorage({ preflight: next })}
				/>
			</SettingRow>

			<SettingRow title={t("settings.downloads.alertBelowGb")} hint={t("settings.downloads.alertBelowGbHint")}>
				<NumberStepper
					ariaLabel={t("settings.downloads.alertBelowGb")}
					unit="GB"
					disabled={!storageReady}
					min={1}
					max={500}
					step={1}
					value={storage.alertBelowGb}
					onChange={(alertBelowGb): void => patchStorage({ alertBelowGb })}
				/>
			</SettingRow>

			<SettingRow title={t("settings.downloads.pauseWhenLow")} hint={t("settings.downloads.pauseWhenLowHint")}>
				<Switch
					disabled={!storageReady}
					checked={storage.pauseWhenLow}
					ariaLabel={t("settings.downloads.pauseWhenLow")}
					onCheckedChange={(next): void => patchStorage({ pauseWhenLow: next })}
				/>
			</SettingRow>

			<SettingGroupTitle>{t("settings.downloads.group.import")}</SettingGroupTitle>

			<SettingRow title={t("downloads.qb.fromApp")} hint={t("downloads.qb.fromAppHint")}>
				<Button type="button" variant="outline" size="sm" className="rounded-full" onClick={(): void => void navigate("/Downloads?qb=1")}>
					{t("downloads.qb.fromAppAction")}
				</Button>
			</SettingRow>
		</SettingSection>
	);
}
