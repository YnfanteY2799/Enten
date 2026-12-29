import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import { WINDOWS } from "@/components/session/utils/players.ts";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

/** The usual choices, and the one that is set, if it is another. */
function choices(now: number, usual: ReadonlyArray<number>): Array<number> {
	return [...new Set([...usual, now])].sort((a, b) => a - b);
}

/**
 * Settings → Playback → The next episode (F43): whether it starts by itself, how long the card counts, and when it asks if someone still watches.
 *
 * @example
 * ```tsx
 * <AutoPlayGroup />
 * ```
 */
export default function AutoPlayGroup(): ReactNode {
	// Hooks
	const t = useT();
	const { value, ready, patch } = useSettingsSlice("player.autoplay");

	// It belongs to Enten's own player, which is only there on Windows so far.
	if (!WINDOWS) return null;

	return (
		<>
			<SettingGroupTitle>{t("settings.playback.next")}</SettingGroupTitle>
			<SwitchRow
				disabled={!ready}
				checked={value.enabled}
				title={t("settings.playback.next.enabled")}
				hint={t("settings.playback.next.enabled.hint")}
				onChange={(enabled): void => patch({ enabled })}
			/>
			{value.enabled && (
				<>
					<SegmentedRow
						disabled={!ready}
						value={String(value.countdownSec)}
						title={t("settings.playback.next.countdown")}
						hint={t("settings.playback.next.countdown.hint")}
						onChange={(seconds): void => patch({ countdownSec: Number(seconds) })}
						options={choices(value.countdownSec, [5, 8, 15, 30]).map((n) => ({ value: String(n), label: t("settings.playback.next.seconds", { n }) }))}
					/>
					<SegmentedRow
						disabled={!ready}
						value={String(value.stillWatchingAfter)}
						title={t("settings.playback.next.still")}
						hint={t("settings.playback.next.still.hint")}
						onChange={(after): void => patch({ stillWatchingAfter: Number(after) })}
						options={choices(value.stillWatchingAfter, [0, 2, 4, 8]).map((n) => ({
							value: String(n),
							label: n === 0 ? t("settings.playback.next.never") : String(n),
						}))}
					/>
				</>
			)}
		</>
	);
}
