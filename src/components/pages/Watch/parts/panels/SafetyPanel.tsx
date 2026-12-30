import { CheckCircleIcon, HourglassMediumIcon } from "@phosphor-icons/react";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

const CHECKS = ["kind", "scripts", "network", "shaders"] as const;

/**
 * *Safety checks*: what Enten looked at before the video opened, and what its player cannot do.
 *
 * @example
 * ```tsx
 * <SafetyPanel arriving={false} />
 * ```
 */
export default function SafetyPanel({ arriving }: { arriving: boolean }): ReactNode {
	// Hooks
	const t = useT();
	const { value: skip } = useSettingsSlice("player.skip");
	const { value: player } = useSettingsSlice("player");
	const { value: safety } = useSettingsSlice("safety");

	// Constants
	const asks = skip.aniskip && skip.mode !== "off";
	const scanned = safety.scanEnabled && safety.level !== "off" && player.streamSafety !== "balanced";

	return (
		<ul className="m-0 flex list-none flex-col gap-3 p-0">
			{CHECKS.map((check) => (
				<li key={check} className="flex items-start gap-2.5">
					<CheckCircleIcon aria-hidden weight="fill" className="mt-0.5 size-4.5 shrink-0 text-emerald-300" />
					<span className="text-pretty">{t(check === "shaders" && asks ? "watch.safety.aniskip" : `watch.safety.${check}`)}</span>
				</li>
			))}
			{arriving && (
				<li className="flex items-start gap-2.5">
					<HourglassMediumIcon aria-hidden weight="fill" className="mt-0.5 size-4.5 shrink-0 text-sky-300" />
					<span className="text-pretty">{t(scanned ? "watch.safety.arrivingScanned" : "watch.safety.arriving")}</span>
				</li>
			)}
		</ul>
	);
}
