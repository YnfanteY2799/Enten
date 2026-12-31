import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import usePowerStatus from "./usePowerStatus.ts";
import { limitLabel } from "./limits.ts";

import type { PowerReason } from "@/api/Network/index.ts";

export type PowerTone = "full" | "slow" | "paused";

/** What decides the download speed right now, in words. */
export type PowerRule = { tone: PowerTone; sentence: string };

/**
 * What decides the speed right now, as one sentence: Gaming mode, waiting for the computer to be idle, battery or a metered network, the
 * user's own limit, or full speed. Downloads and the sidebar say it with the same words.
 *
 * The engine says which rule is in force (`enten:power`); before it answers (and in the browser preview) the sentence follows the switches.
 *
 * Trap: the weekly schedule is not here. It comes back with the week editor in M09 (F29).
 *
 * @example
 * ```ts
 * const { tone, sentence } = usePowerRule(); // { tone: "slow", sentence: "Your limit: 2 MB/s" }
 * ```
 */
export default function usePowerRule(): PowerRule {
	// Hooks
	const t = useT();
	const power = usePowerStatus();
	const { value: bandwidth } = useSettingsSlice("bandwidth");
	const { value: downloads } = useSettingsSlice("downloads");

	// Constants
	const gaming = bandwidth.gamingMode === "on";
	const reason: PowerReason | null = power ? power.reason : gaming ? "gaming" : null;
	const paused = power ? power.applied === "pause" : gaming && bandwidth.gamingAction === "pause";
	const ownLimit = downloads.limitDownKbps ?? 0;
	const [tone, sentence] = describe();

	// Functions
	function speed(kbps: number): string {
		return t("downloads.controls.mbps", { n: limitLabel(kbps) });
	}

	function describe(): [PowerTone, string] {
		switch (reason) {
			case "gaming":
				return paused
					? ["paused", t("downloads.power.gamingPaused")]
					: ["slow", t("downloads.power.gamingSlow", { speed: speed(power?.capKbps ?? bandwidth.gamingLimitKbps) })];
			case "away":
				return ["paused", t("downloads.power.waitingIdle", { min: bandwidth.idleAfterMin })];
			case "metered":
				return paused ? ["paused", t("downloads.power.meteredPaused")] : ["slow", t("downloads.power.meteredSlow")];
			case "battery":
				return paused ? ["paused", t("downloads.power.batteryPaused")] : ["slow", t("downloads.power.batterySlow")];
			default:
				if (power?.away) return ["full", t("downloads.power.away")];
				return ownLimit > 0 ? ["slow", t("downloads.power.ownLimit", { speed: speed(ownLimit) })] : ["full", t("downloads.power.full")];
		}
	}

	return { tone, sentence };
}
