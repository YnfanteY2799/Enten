import { readSetupDraft, writeSetupDraft, SETUP_WATCHING_DEFAULTS } from "@/components/pages/Setup/utils/setup.ts";
import SettingRow from "@/components/pages/Settings/parts/SettingRow.tsx";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { Switch } from "@/components/ui/animated/form/switch/index.tsx";
import { fetchSettings, syncSettingsPatch } from "@/utils/uiPrefs.ts";
import { useEffect, useState, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { SetupPartyNetwork, SetupStreamSafety, SetupWatching } from "@/components/pages/Setup/utils/setup.ts";

function isStreamSafety(value: unknown): value is SetupStreamSafety {
	return value === "strict" || value === "balanced";
}

function isPartyNetwork(value: unknown): value is SetupPartyNetwork {
	return value === "lan" || value === "internet" || value === "both";
}

function readWatchingFromSettings(raw: Record<string, unknown> | null): SetupWatching {
	const player = raw?.player && typeof raw.player === "object" ? (raw.player as Record<string, unknown>) : {};
	const party = raw?.party && typeof raw.party === "object" ? (raw.party as Record<string, unknown>) : {};
	const safety = raw?.safety && typeof raw.safety === "object" ? (raw.safety as Record<string, unknown>) : {};
	return {
		streamWhileDownloading: typeof player.streamWhileDownloading === "boolean" ? player.streamWhileDownloading : SETUP_WATCHING_DEFAULTS.streamWhileDownloading,
		streamSafety: isStreamSafety(player.streamSafety) ? player.streamSafety : SETUP_WATCHING_DEFAULTS.streamSafety,
		scanEnabled: typeof safety.scanEnabled === "boolean" ? safety.scanEnabled : SETUP_WATCHING_DEFAULTS.scanEnabled,
		partyEnabled: typeof party.enabled === "boolean" ? party.enabled : SETUP_WATCHING_DEFAULTS.partyEnabled,
		partyNetwork: isPartyNetwork(party.network) ? party.network : SETUP_WATCHING_DEFAULTS.partyNetwork,
	};
}

function patchWatchingSettings(next: SetupWatching): void {
	syncSettingsPatch({
		player: { streamWhileDownloading: next.streamWhileDownloading, streamSafety: next.streamSafety },
		party: { enabled: next.partyEnabled, network: next.partyNetwork },
		safety: { scanEnabled: next.scanEnabled },
	});
}

/**
 * Setup step 6 — Watching & safety (F159). Defaults match the schema; Continue
 * with no edits writes nothing new.
 *
 * Trap: `safety.scanEnabled` is a merge-patch key only — do not replace the whole
 * safety object or you wipe `level` / blocklists.
 *
 * @example
 * ```tsx
 * <WatchingSafetyStep />
 * ```
 */
export default function WatchingSafetyStep(): ReactNode {
	// State
	const [watching, setWatching] = useState<SetupWatching>(() => readSetupDraft().watching ?? SETUP_WATCHING_DEFAULTS);
	const [ready, setReady] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Functions
	function persist(patch: Partial<SetupWatching>): void {
		setWatching((prev) => {
			const next = { ...prev, ...patch };
			writeSetupDraft({ watching: next });
			patchWatchingSettings(next);
			return next;
		});
	}

	// Effects
	useEffect(() => {
		let cancelled = false;
		void fetchSettings().then((settings) => {
			if (cancelled) return;
			const draft = readSetupDraft().watching;
			const next = draft ?? (settings ? readWatchingFromSettings(settings as unknown as Record<string, unknown>) : SETUP_WATCHING_DEFAULTS);
			setWatching(next);
			writeSetupDraft({ watching: next });
			setReady(true);
		});
		return (): void => {
			cancelled = true;
		};
	}, []);

	return (
		<div className="flex flex-col gap-5">
			<div>
				<h2 className="font-heading text-[28px] leading-[1.15] font-bold tracking-[-0.02em] text-balance">{t("setup.watching.title")}</h2>
				<p className="mt-2.5 max-w-[42ch] text-[14px] leading-relaxed text-pretty text-muted-foreground">{t("setup.watching.body")}</p>
			</div>

			<div className="rounded-2xl border border-border/70 bg-foreground/2.5 px-4">
				<SettingRow title={t("setup.watching.stream")} hint={t("setup.watching.streamHint")}>
					<Switch
						disabled={!ready}
						ariaLabel={t("setup.watching.stream")}
						checked={watching.streamWhileDownloading}
						onCheckedChange={(next): void => persist({ streamWhileDownloading: next })}
					/>
				</SettingRow>

				<SettingRow title={t("setup.watching.streamSafety")} hint={t("setup.watching.streamSafetyHint")}>
					<Segmented
						size="sm"
						disabled={!ready}
						value={watching.streamSafety}
						aria-label={t("setup.watching.streamSafety")}
						onValueChange={(next): void => persist({ streamSafety: next })}
						options={[
							{ value: "strict", label: t("setup.watching.streamSafety.strict") },
							{ value: "balanced", label: t("setup.watching.streamSafety.balanced") },
						]}
					/>
				</SettingRow>

				<SettingRow title={t("setup.watching.scan")} hint={t("setup.watching.scanHint")}>
					<Switch
						disabled={!ready}
						checked={watching.scanEnabled}
						ariaLabel={t("setup.watching.scan")}
						onCheckedChange={(next): void => persist({ scanEnabled: next })}
					/>
				</SettingRow>

				<SettingRow title={t("setup.watching.party")} hint={t("setup.watching.partyHint")}>
					<Switch
						disabled={!ready}
						checked={watching.partyEnabled}
						ariaLabel={t("setup.watching.party")}
						onCheckedChange={(next): void => persist({ partyEnabled: next })}
					/>
				</SettingRow>

				{watching.partyEnabled && (
					<SettingRow title={t("setup.watching.network")} hint={t("setup.watching.networkHint")}>
						<Segmented
							size="sm"
							disabled={!ready}
							value={watching.partyNetwork}
							aria-label={t("setup.watching.network")}
							onValueChange={(next): void => persist({ partyNetwork: next })}
							options={[
								{ value: "lan", label: t("setup.watching.network.lan") },
								{ value: "internet", label: t("setup.watching.network.internet") },
								{ value: "both", label: t("setup.watching.network.both") },
							]}
						/>
					</SettingRow>
				)}
			</div>

			<p className="text-[12.5px] leading-relaxed text-muted-foreground">{t("setup.watching.note")}</p>
		</div>
	);
}
