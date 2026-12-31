import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import useUndoableSlice from "@/utils/hooks/useUndoableSlice.ts";
import usePowerStatus from "../utils/usePowerStatus.ts";
import { gameName, limitLabel } from "../utils/limits.ts";
import DownloadLimitRow from "./DownloadLimitRow.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import GamingChoice from "./GamingChoice.tsx";
import HeroActions from "./HeroActions.tsx";

import type { GamingMode } from "@/stores/settingsStore.ts";
import type { ReactNode } from "react";

type DownloadsControlsProps = {
	/** `band`: the strip under the river, with Pause all and the settings button. `sheet`: stacked rows at the top of the settings sheet. */
	layout?: "band" | "sheet";
	onOpenSettings?: () => void;
};

/**
 * The speed controls: both limits and the two "not now" choices. Under the river they end with Pause all and Download settings; in a small window
 * (`layout="sheet"`) they open the settings sheet instead, and the compact bar keeps the buttons.
 *
 * Each change shows an undo toast (F82). The engine's power loop obeys both switches (`bandwidth.gamingMode`, `bandwidth.idleOnly`).
 *
 * Trap: *Gaming mode* is not the weekly schedule (which waits for M09). *Auto* needs a system that can tell when a game runs.
 *
 * @example
 * ```tsx
 * <DownloadsControls onOpenSettings={() => setSettingsOpen(true)} />
 * <DownloadsControls layout="sheet" />
 * ```
 */
export default function DownloadsControls({ layout = "band", onOpenSettings }: DownloadsControlsProps): ReactNode {
	// Hooks
	const t = useT();
	const power = usePowerStatus();
	const { value: downloads, ready, patch } = useUndoableSlice("downloads", true);
	const { value: bandwidth, ready: bandwidthReady, patch: patchBandwidth } = useUndoableSlice("bandwidth", true);

	// Constants
	const idleUnknown = power !== null && !power.idleSupported;
	const noGames = power !== null && !power.gamesSupported;
	const game = power?.game ?? null;
	const idleHint = idleUnknown ? t("downloads.controls.idleUnsupported") : t("downloads.controls.idleHint", { min: bandwidth.idleAfterMin });

	// Functions
	function speed(kbps: number | null): string {
		return kbps === null || kbps === 0 ? t("downloads.controls.noLimit") : `${limitLabel(kbps)} MB/s`;
	}

	function onOff(on: boolean): string {
		return t(on ? "undo.on" : "undo.off");
	}

	function notGame(file: string): void {
		patchBandwidth({ notGames: [...bandwidth.notGames, file] }, { name: t("settings.downloads.notGames"), value: gameName(file) });
	}

	// Constants — the pieces both layouts arrange.
	const limits = (
		<>
			<DownloadLimitRow
				direction="down"
				disabled={!ready}
				kbps={downloads.limitDownKbps}
				label={t("downloads.controls.down")}
				onChange={(limitDownKbps): void => patch({ limitDownKbps }, { name: t("downloads.controls.down"), value: speed(limitDownKbps) })}
			/>
			<DownloadLimitRow
				direction="up"
				disabled={!ready}
				kbps={downloads.limitUpKbps}
				label={t("downloads.controls.up")}
				onChange={(limitUpKbps): void => patch({ limitUpKbps }, { name: t("downloads.controls.up"), value: speed(limitUpKbps) })}
			/>
		</>
	);
	const switches = (
		<>
			<div className="flex items-center gap-1.5" title={t(noGames ? "downloads.gaming.autoUnsupported" : "downloads.gaming.autoHint")}>
				<span className="text-[12.5px] font-medium">{t("downloads.controls.gaming")}</span>
				<Segmented<GamingMode>
					size="xs"
					className="ml-1"
					disabled={!bandwidthReady}
					value={bandwidth.gamingMode}
					aria-label={t("downloads.controls.gaming")}
					onValueChange={(gamingMode): void =>
						patchBandwidth({ gamingMode }, { name: t("downloads.controls.gaming"), value: t(`downloads.gaming.mode.${gamingMode}`) })
					}
					options={[
						{ value: "off", label: t("downloads.gaming.mode.off") },
						{ value: "on", label: t("downloads.gaming.mode.on") },
						{ value: "auto", label: t("downloads.gaming.mode.auto"), disabled: noGames },
					]}
				/>
				<GamingChoice
					action={bandwidth.gamingAction}
					limitKbps={bandwidth.gamingLimitKbps}
					game={game}
					onNotGame={notGame}
					active={power?.gaming ?? bandwidth.gamingMode === "on"}
					disabled={!bandwidthReady}
					onChange={(next, shown): void => patchBandwidth(next, { name: t("downloads.gaming.title"), value: shown })}
				/>
			</div>
			<div className="flex items-center gap-2" title={idleHint}>
				<span className="text-[12.5px] text-muted-foreground">{t("downloads.controls.idleOnly")}</span>
				<Switch
					size="sm"
					disabled={!bandwidthReady || (idleUnknown && !bandwidth.idleOnly)}
					checked={Boolean(bandwidth.idleOnly)}
					ariaLabel={t("downloads.controls.idleOnly")}
					onCheckedChange={(idleOnly): void => patchBandwidth({ idleOnly }, { name: t("downloads.controls.idleOnly"), value: onOff(idleOnly) })}
				/>
			</div>
		</>
	);

	if (layout === "sheet")
		return (
			<div className="@container flex flex-col gap-4 py-4">
				{limits}
				<div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">{switches}</div>
			</div>
		);

	return (
		<div className="@container px-6 pt-1 pb-5 max-md:px-4">
			<div className="flex flex-wrap items-end gap-x-8 gap-y-3">
				{limits}
				{/* Middle widths: limits and buttons share the first line, so the switches step down to the second. */}
				<div className="flex min-h-8 flex-wrap items-center gap-x-5 gap-y-2 @min-[60rem]:order-last @min-[60rem]:basis-full @min-[88rem]:order-none @min-[88rem]:basis-auto">
					{switches}
				</div>
				{onOpenSettings && <HeroActions className="ml-auto max-md:ml-0" onOpenSettings={onOpenSettings} />}
			</div>
		</div>
	);
}
