import usePowerStatus from "@/components/pages/Downloads/utils/usePowerStatus.ts";
import { useSettingsSlice, type GamingAction, type GamingMode } from "@/stores/settingsStore.ts";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { GAMING_SPEEDS, gameName, limitLabel } from "@/components/pages/Downloads/utils/limits.ts";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import StepperRow from "@/components/ui/settings/StepperRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { XIcon } from "@phosphor-icons/react";

import type { ReactNode } from "react";

/**
 * Gaming mode and *Only download while idle*: the two choices under the river on the Downloads page, with what they do, and the
 * programs that are no games although *Auto* took them for one.
 *
 * Trap: where the system cannot tell idle time (everything but Windows for now), the idle switch is shown off and disabled with a sentence,
 * never silently ignored (`download-controls.md` §6).
 *
 * @example
 * ```tsx
 * <GamingIdleGroup />
 * ```
 */
export default function GamingIdleGroup(): ReactNode {
	// Hooks
	const t = useT();
	const power = usePowerStatus();
	const { value: bandwidth, ready, patch } = useSettingsSlice("bandwidth");

	// Constants
	const noGames = power !== null && !power.gamesSupported;
	const idleUnknown = power !== null && !power.idleSupported;

	return (
		<>
			<SettingGroupTitle>{t("settings.downloads.group.gaming")}</SettingGroupTitle>

			<SegmentedRow<GamingMode>
				title={t("downloads.controls.gaming")}
				hint={
					<>
						{t("settings.downloads.gamingHint")} {noGames && t("downloads.gaming.autoUnsupported")}
						{power?.game && <span className="text-foreground">{t("settings.downloads.gamingNow", { game: gameName(power.game) })}</span>}
					</>
				}
				value={bandwidth.gamingMode}
				disabled={!ready}
				onChange={(gamingMode): void => patch({ gamingMode })}
				options={[
					{ value: "off", label: t("downloads.gaming.mode.off") },
					{ value: "on", label: t("downloads.gaming.mode.on") },
					{ value: "auto", label: t("downloads.gaming.mode.auto"), disabled: noGames },
				]}
			/>

			{bandwidth.notGames.length > 0 && (
				<SettingRow title={t("settings.downloads.notGames")} hint={t("settings.downloads.notGamesHint")}>
					<ul className="flex max-w-80 flex-wrap justify-end gap-1.5">
						{bandwidth.notGames.map((file) => (
							<li key={file} className="inline-flex h-7 items-center gap-1 rounded-full border border-border pr-1 pl-3 text-[12.5px] font-medium">
								{gameName(file)}
								<button
									type="button"
									disabled={!ready}
									aria-label={t("settings.downloads.notGamesRemove", { game: gameName(file) })}
									onClick={(): void => patch({ notGames: bandwidth.notGames.filter((other) => other !== file) })}
									className={cn(FOCUS_RING, "grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-foreground/8 hover:text-foreground")}
								>
									<XIcon aria-hidden weight="bold" className="size-3" />
								</button>
							</li>
						))}
					</ul>
				</SettingRow>
			)}

			<SegmentedRow<GamingAction>
				title={t("downloads.gaming.title")}
				value={bandwidth.gamingAction}
				disabled={!ready}
				onChange={(gamingAction): void => patch({ gamingAction })}
				options={[
					{ value: "limit", label: t("settings.downloads.gamingSlow") },
					{ value: "pause", label: t("downloads.gaming.pause") },
				]}
			/>

			<SegmentedRow
				title={t("settings.downloads.gamingSpeed")}
				hint={t("settings.downloads.gamingSpeedHint")}
				value={String(bandwidth.gamingLimitKbps)}
				disabled={!ready || bandwidth.gamingAction === "pause"}
				onChange={(next): void => patch({ gamingLimitKbps: Number(next) })}
				options={GAMING_SPEEDS.map((kbps) => ({ value: String(kbps), label: t("downloads.controls.mbps", { n: limitLabel(kbps) }) }))}
			/>

			<SwitchRow
				title={t("downloads.controls.idleOnly")}
				hint={idleUnknown ? t("downloads.controls.idleUnsupported") : t("downloads.controls.idleHint", { min: bandwidth.idleAfterMin })}
				checked={bandwidth.idleOnly}
				disabled={!ready || (idleUnknown && !bandwidth.idleOnly)}
				onChange={(idleOnly): void => patch({ idleOnly })}
			/>

			<StepperRow
				title={t("settings.downloads.idleAfter")}
				unit="min"
				min={1}
				max={60}
				step={1}
				value={bandwidth.idleAfterMin}
				disabled={!ready || !bandwidth.idleOnly}
				onChange={(idleAfterMin): void => patch({ idleAfterMin })}
			/>
		</>
	);
}
