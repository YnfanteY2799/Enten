import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { languageName } from "@/components/pages/Watch/utils/words.ts";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import { WINDOWS } from "@/components/session/utils/players.ts";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { playerForgetOpened } from "@/api/Player/index.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import Select from "@/components/ui/Select.tsx";

import type { ReactNode } from "react";

/** The languages most releases have. One that was set by hand is added. */
const LANGUAGES: ReadonlyArray<string> = ["ja", "en", "es", "pt", "fr", "de", "it", "ko", "zh", "ar", "ru"];

/**
 * Settings → Playback → Enten's own player (M18): the languages it starts with, watching while it downloads, what it skips, Anime4K, and what it does with HDR, a receiver and
 * *Open with* in Windows.
 *
 * @example
 * ```tsx
 * <OwnPlayerGroup />
 * ```
 */
export default function OwnPlayerGroup(): ReactNode {
	// Hooks
	const { t, locale } = useIntl();
	const { value: player, ready, patch } = useSettingsSlice("player");
	const { value: skip, patch: patchSkip } = useSettingsSlice("player.skip");
	const { value: tracks, patch: patchTracks } = useSettingsSlice("player.subtitles");
	const { value: upscale, patch: patchUpscale } = useSettingsSlice("player.anime4k");

	// Functions
	function language(key: "preferAudio" | "preferSubs"): ReactNode {
		const [now = "ja"] = tracks[key];
		const options = [...new Set([now, ...LANGUAGES])]
			.map((value) => ({ value, label: languageName(value, locale) }))
			.sort((a, b) => a.label.localeCompare(b.label, locale));
		const title = t(`settings.playback.own.${key}`);
		return (
			<SettingRow title={title} hint={t(`settings.playback.own.${key}.hint`)}>
				<Select value={now} options={options} disabled={!ready} ariaLabel={title} onChange={(next): void => patchTracks({ [key]: [next] })} />
			</SettingRow>
		);
	}

	async function forget(): Promise<void> {
		try {
			await playerForgetOpened();
			showToast({ key: "player-forget", tone: "done", text: t("settings.playback.own.forgot") });
		} catch (cause) {
			showToast({ key: "player-forget", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	// It is only there on Windows so far.
	if (!WINDOWS) return null;

	return (
		<>
			<SettingGroupTitle>{t("settings.playback.own")}</SettingGroupTitle>
			{language("preferAudio")}
			{language("preferSubs")}
			<SegmentedRow
				disabled={!ready}
				value={tracks.preferFull ? "full" : "signs"}
				title={t("settings.playback.own.preferFull")}
				hint={t(`settings.playback.own.preferFull.${tracks.preferFull ? "full" : "signs"}Hint`)}
				onChange={(first): void => patchTracks({ preferFull: first === "full" })}
				options={(["full", "signs"] as const).map((value) => ({ value, label: t(`settings.playback.own.preferFull.${value}`) }))}
			/>
			<SwitchRow
				disabled={!ready}
				checked={player.streamWhileDownloading}
				title={t("settings.playback.own.stream")}
				hint={t("settings.playback.own.stream.hint")}
				onChange={(streamWhileDownloading): void => patch({ streamWhileDownloading })}
			/>
			{player.streamWhileDownloading && (
				<SegmentedRow
					disabled={!ready}
					value={player.streamSafety}
					title={t("settings.playback.own.streamSafety")}
					hint={t(`settings.playback.own.streamSafety.${player.streamSafety}Hint`)}
					onChange={(streamSafety): void => patch({ streamSafety })}
					options={(["strict", "balanced"] as const).map((value) => ({ value, label: t(`setup.watching.streamSafety.${value}`) }))}
				/>
			)}
			<SegmentedRow
				disabled={!ready}
				value={skip.mode}
				title={t("settings.playback.own.skip")}
				hint={t(`settings.playback.own.skip.${skip.mode}Hint`)}
				onChange={(mode): void => patchSkip({ mode })}
				options={(["off", "button", "auto"] as const).map((value) => ({ value, label: t(`settings.playback.own.skip.${value}`) }))}
			/>
			{skip.mode !== "off" && (
				<>
					<SwitchRow
						disabled={!ready}
						checked={skip.detect}
						title={t("settings.playback.own.detect")}
						hint={t("settings.playback.own.detect.hint")}
						onChange={(detect): void => patchSkip({ detect })}
					/>
					<SwitchRow
						disabled={!ready}
						checked={skip.aniskip}
						title={t("settings.playback.own.aniskip")}
						hint={t("settings.playback.own.aniskip.hint")}
						onChange={(aniskip): void => patchSkip({ aniskip })}
					/>
				</>
			)}
			<SegmentedRow
				disabled={!ready}
				value={String(player.holdSpeed)}
				title={t("settings.playback.own.hold")}
				hint={t("settings.playback.own.hold.hint")}
				options={["1.5", "2", "3"].map((value) => ({ value, label: `${value}×` }))}
				onChange={(rate): void => patch({ holdSpeed: Number(rate) })}
			/>
			<SwitchRow
				disabled={!ready}
				checked={player.miniPlayer}
				title={t("settings.playback.own.mini")}
				hint={t("settings.playback.own.mini.hint")}
				onChange={(miniPlayer): void => patch({ miniPlayer })}
			/>
			<SegmentedRow
				title="Anime4K"
				disabled={!ready}
				value={upscale.preset}
				hint={t("watch.anime4k.about")}
				onChange={(preset): void => patchUpscale({ preset })}
				options={(["off", "fast", "balanced", "quality"] as const).map((value) => ({ value, label: t(`watch.anime4k.${value}`) }))}
			/>
			{upscale.preset !== "off" && (
				<>
					<SwitchRow
						disabled={!ready}
						checked={upscale.offOnBattery}
						title={t("settings.playback.own.battery")}
						hint={t("settings.playback.own.battery.hint")}
						onChange={(offOnBattery): void => patchUpscale({ offOnBattery })}
					/>
					<SwitchRow
						disabled={!ready}
						checked={upscale.offOnDrops}
						title={t("settings.playback.own.drops")}
						hint={t("settings.playback.own.drops.hint")}
						onChange={(offOnDrops): void => patchUpscale({ offOnDrops })}
					/>
				</>
			)}
			<SegmentedRow
				title="HDR"
				disabled={!ready}
				value={player.hdr}
				hint={t("settings.playback.own.hdr.hint")}
				onChange={(hdr): void => patch({ hdr })}
				options={(["auto", "sdr"] as const).map((value) => ({ value, label: t(`settings.playback.own.hdr.${value}`) }))}
			/>
			<SegmentedRow
				disabled={!ready || player.audioUntouched}
				value={player.volumeBoostMax}
				title={t("settings.playback.own.loudest")}
				hint={t(player.audioUntouched ? "settings.playback.own.loudest.untouched" : "settings.playback.own.loudest.hint")}
				options={(["100", "150", "200"] as const).map((value) => ({ value, label: `${value}%` }))}
				onChange={(volumeBoostMax): void => patch({ volumeBoostMax })}
			/>
			<SwitchRow
				disabled={!ready}
				checked={player.audioUntouched}
				title={t("settings.playback.own.untouched")}
				hint={t("settings.playback.own.untouched.hint")}
				onChange={(audioUntouched): void => patch({ audioUntouched })}
			/>
			<SwitchRow
				disabled={!ready}
				checked={player.openWith}
				title={t("settings.playback.own.openWith")}
				hint={t("settings.playback.own.openWith.hint")}
				onChange={(openWith): void => patch({ openWith })}
			/>
			<SettingRow title={t("settings.playback.own.forget")} hint={t("settings.playback.own.forget.hint")}>
				<Button type="button" variant="outline" className="h-9 rounded-full px-4 text-[13px]" onClick={(): void => void forget()}>
					{t("settings.playback.own.forget.now")}
				</Button>
			</SettingRow>
		</>
	);
}
