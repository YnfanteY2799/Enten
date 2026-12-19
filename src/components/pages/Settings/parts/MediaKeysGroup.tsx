import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";

import type { ReactNode } from "react";

/**
 * Settings → Playback → Media keys (F99). Preview mirrors what the OS panel would show.
 *
 * Trap: the built-in player (M18) pushes updates; this only toggles publishing + title/cover.
 *
 * @example
 * ```tsx
 * <MediaKeysGroup />
 * ```
 */
export default function MediaKeysGroup(): ReactNode {
	// Hooks
	const t = useT();
	const { value: controls, ready, patch } = useSettingsSlice("player.mediaControls");

	// Constants
	const previewTitle = controls.enabled
		? controls.showTitles
			? t("settings.playback.mediaKeys.previewTitle")
			: t("settings.playback.mediaKeys.previewHidden")
		: t("settings.playback.mediaKeys.previewOff");
	const previewSub = controls.enabled && controls.showTitles ? t("settings.playback.mediaKeys.previewSub") : "";

	return (
		<>
			<SettingGroupTitle>{t("settings.playback.group.mediaKeys")}</SettingGroupTitle>

			<SettingRow title={t("settings.playback.mediaKeys")} hint={t("settings.playback.mediaKeysHint")}>
				<Switch
					disabled={!ready}
					checked={controls.enabled}
					ariaLabel={t("settings.playback.mediaKeys")}
					onCheckedChange={(next): void => patch({ enabled: next })}
				/>
			</SettingRow>

			<SettingRow title={t("settings.playback.showTitles")} hint={t("settings.playback.showTitlesHint")}>
				<Switch
					disabled={!ready || !controls.enabled}
					checked={controls.enabled && controls.showTitles}
					ariaLabel={t("settings.playback.showTitles")}
					onCheckedChange={(next): void => patch({ showTitles: next })}
				/>
			</SettingRow>

			<div className="my-3 rounded-[12px] border border-border/60 bg-background/40 px-3.5 py-3">
				<p className="mb-1.5 text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">{t("settings.playback.mediaKeys.previewLabel")}</p>
				<div className="flex items-center gap-3">
					<div aria-hidden className={`size-11 shrink-0 rounded-xl ${controls.enabled && controls.showTitles ? "bg-primary/25" : "bg-muted/40"}`} />
					<div className="min-w-0">
						<p className="truncate text-[13.5px] font-medium text-foreground">{previewTitle}</p>
						{previewSub ? <p className="truncate text-[12px] text-muted-foreground">{previewSub}</p> : null}
					</div>
				</div>
			</div>
		</>
	);
}
