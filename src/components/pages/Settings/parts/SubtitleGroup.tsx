import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { FONTS, HEIGHTS, SIZES } from "@/components/pages/Watch/utils/look.ts";
import { WINDOWS } from "@/components/session/utils/players.ts";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import StepperRow from "@/components/ui/settings/StepperRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import SubtitlePreview from "./SubtitlePreview.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import Select from "@/components/ui/Select.tsx";

import type { ReactNode } from "react";

/**
 * Settings → Playback → *How subtitles look* (F44): the same as in the player, with a line to see it on.
 *
 * @example
 * ```tsx
 * <SubtitleGroup />
 * ```
 */
export default function SubtitleGroup(): ReactNode {
	// Hooks
	const t = useT();
	const { value: look, ready, patch } = useSettingsSlice("player.subtitles");

	// Constants
	const fonts = [...new Set([...FONTS, look.font])].map((font) => ({ value: font, label: font || t("watch.look.font.usual") }));

	// Only Enten's own player draws them, and that is only there on Windows so far.
	if (!WINDOWS) return null;

	return (
		<>
			<SettingGroupTitle>{t("settings.playback.subs")}</SettingGroupTitle>
			<SubtitlePreview look={look} />
			<StepperRow unit="%" {...SIZES} value={look.size} disabled={!ready} title={t("watch.look.size")} onChange={(size): void => patch({ size })} />
			<StepperRow
				unit="%"
				{...HEIGHTS}
				disabled={!ready}
				value={look.position}
				title={t("watch.look.height")}
				hint={t("settings.playback.subs.height.hint")}
				onChange={(position): void => patch({ position })}
			/>
			<SettingRow title={t("watch.look.font")}>
				<Select value={look.font} options={fonts} disabled={!ready} ariaLabel={t("watch.look.font")} onChange={(font): void => patch({ font })} />
			</SettingRow>
			<SwitchRow disabled={!ready} checked={look.outline} title={t("watch.look.outline")} onChange={(outline): void => patch({ outline })} />
			<SwitchRow disabled={!ready} checked={look.background} title={t("watch.look.box")} onChange={(background): void => patch({ background })} />
			<SwitchRow
				disabled={!ready}
				checked={look.forceStyle}
				title={t("watch.look.force")}
				hint={t("watch.look.force.hint")}
				onChange={(forceStyle): void => patch({ forceStyle })}
			/>
		</>
	);
}
