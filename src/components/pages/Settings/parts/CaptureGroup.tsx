import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { WINDOWS } from "@/components/session/utils/players.ts";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import StepperRow from "@/components/ui/settings/StepperRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { open } from "@tauri-apps/plugin-dialog";

import type { ReactNode } from "react";

const BUTTON = "h-9 rounded-full px-4 text-[13px]";

/**
 * Settings → Playback → Screenshots and clips (F45): where they go, what they are made of, and whether a screenshot is copied too.
 *
 * @example
 * ```tsx
 * <CaptureGroup />
 * ```
 */
export default function CaptureGroup(): ReactNode {
	// Hooks
	const t = useT();
	const { value, ready, patch } = useSettingsSlice("player.capture");
	const { value: gif, patch: patchGif } = useSettingsSlice("player.capture.gif");

	// Functions
	async function pick(): Promise<void> {
		const folder = await open({
			directory: true,
			multiple: false,
			defaultPath: value.folder || undefined,
			title: t("settings.playback.capture.folder"),
		}).catch(() => null);
		if (typeof folder === "string" && folder !== "") patch({ folder });
	}

	// It belongs to Enten's own player, which is only there on Windows so far.
	if (!WINDOWS) return null;

	return (
		<>
			<SettingGroupTitle>{t("settings.playback.capture")}</SettingGroupTitle>
			<SettingRow title={t("settings.playback.capture.folder")} hint={<span className="break-all">{value.folder || t("watch.capture.pictures")}</span>}>
				<span className="flex flex-wrap justify-end gap-2">
					{value.folder && (
						<Button type="button" variant="ghost" disabled={!ready} className={BUTTON} onClick={(): void => patch({ folder: "" })}>
							{t("settings.playback.capture.usual")}
						</Button>
					)}
					<Button type="button" variant="outline" disabled={!ready} className={BUTTON} onClick={(): void => void pick()}>
						{t("settings.playback.program.change")}
					</Button>
				</span>
			</SettingRow>
			<SegmentedRow
				disabled={!ready}
				value={value.stillSource}
				title={t("settings.playback.capture.source")}
				hint={t(`settings.playback.capture.source.${value.stillSource}.hint`)}
				onChange={(stillSource): void => patch({ stillSource })}
				options={(["subtitles", "video", "window"] as const).map((one) => ({ value: one, label: t(`settings.playback.capture.source.${one}`) }))}
			/>
			<SegmentedRow
				disabled={!ready}
				value={value.stillFormat}
				title={t("settings.playback.capture.still")}
				hint={t("settings.playback.capture.still.hint")}
				onChange={(stillFormat): void => patch({ stillFormat })}
				options={[
					{ value: "png", label: "PNG" },
					{ value: "jpg", label: "JPG" },
					{ value: "webp", label: "WebP" },
				]}
			/>
			<SwitchRow
				disabled={!ready}
				checked={value.copyToClipboard}
				title={t("settings.playback.capture.copy")}
				hint={t("settings.playback.capture.copy.hint")}
				onChange={(copyToClipboard): void => patch({ copyToClipboard })}
			/>
			<SegmentedRow
				disabled={!ready}
				value={value.clipFormat}
				title={t("settings.playback.capture.clip")}
				hint={t("settings.playback.capture.clip.hint")}
				onChange={(clipFormat): void => patch({ clipFormat })}
				options={[
					{ value: "mp4", label: "MP4" },
					{ value: "webm", label: "WebM" },
				]}
			/>
			<SegmentedRow
				disabled={!ready}
				value={gif.format}
				title={t("settings.playback.capture.gif")}
				hint={t("settings.playback.capture.gif.hint")}
				onChange={(format): void => patchGif({ format })}
				options={[
					{ value: "gif", label: "GIF" },
					{ value: "webp", label: "WebP" },
				]}
			/>
			<StepperRow
				unit="s"
				min={1}
				max={15}
				step={1}
				disabled={!ready}
				value={gif.maxSeconds}
				title={t("settings.playback.capture.gif.longest")}
				hint={t("settings.playback.capture.gif.longest.hint")}
				onChange={(maxSeconds): void => patchGif({ maxSeconds })}
			/>
			<StepperRow
				unit="px"
				min={240}
				max={720}
				step={40}
				disabled={!ready}
				value={gif.width}
				title={t("settings.playback.capture.gif.width")}
				hint={t("settings.playback.capture.gif.width.hint")}
				onChange={(width): void => patchGif({ width })}
			/>
			<StepperRow
				unit="fps"
				min={5}
				max={30}
				step={5}
				disabled={!ready}
				value={gif.fps}
				title={t("settings.playback.capture.gif.fps")}
				hint={t("settings.playback.capture.gif.fps.hint")}
				onChange={(fps): void => patchGif({ fps })}
			/>
		</>
	);
}
