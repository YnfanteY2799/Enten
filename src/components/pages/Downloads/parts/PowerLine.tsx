import { useSettingsSlice } from "@/stores/settingsStore.ts";
import usePowerStatus from "../utils/usePowerStatus.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { limitLabel } from "../utils/limits.ts";

import type { PowerReason } from "@/api/Network/index.ts";
import type { ReactNode } from "react";

type Tone = "full" | "slow" | "paused";

const DOT: Record<Tone, string> = {
	full: "bg-emerald-600 dark:bg-emerald-500",
	slow: "bg-sky-600 dark:bg-sky-400",
	paused: "bg-amber-600 dark:bg-amber-400",
};

/**
 * What decides the speed right now, as one sentence: Gaming mode, waiting for the computer to be idle, battery or a metered network, the
 * user's own limit, or full speed.
 *
 * The engine says which rule is in force (`enten:power`); before it answers (and in the browser preview) the sentence follows the switches.
 *
 * Trap: the weekly schedule is not here. It comes back with the week editor in M09 (F29).
 *
 * @example
 * ```tsx
 * <PowerLine />
 * ```
 */
export default function PowerLine(): ReactNode {
	// Hooks
	const t = useT();
	const power = usePowerStatus();
	const { value: bandwidth } = useSettingsSlice("bandwidth");
	const { value: downloads } = useSettingsSlice("downloads");

	// Constants
	const gaming = bandwidth.gamingMode;
	const reason: PowerReason | null = power ? power.reason : gaming ? "gaming" : null;
	const paused = power ? power.applied === "pause" : gaming && bandwidth.gamingAction === "pause";
	const ownLimit = downloads.limitDownKbps ?? 0;
	const [tone, sentence] = describe();

	// Functions
	function speed(kbps: number): string {
		return t("downloads.controls.mbps", { n: limitLabel(kbps) });
	}

	function describe(): [Tone, string] {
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

	return (
		<span role="status" className="inline-flex items-center gap-2 text-[13px] font-medium">
			<span aria-hidden className={cn("size-1.5 rounded-full", DOT[tone])} />
			{sentence}
		</span>
	);
}
