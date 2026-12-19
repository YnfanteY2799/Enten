import { downloadsPauseAll, downloadsPauseAllStatus, downloadsResumeAll, type PauseAllStatus } from "@/api/Torrents/index.ts";
import { useSettingsSlice } from "@/components/pages/Settings/utils/netSettings.ts";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { cn, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { GearSixIcon, PauseIcon, PlayIcon } from "@phosphor-icons/react";
import { listen } from "@tauri-apps/api/event";
import { Link } from "react-router";
import { useEffect, useEffectEvent, useState, type ReactNode } from "react";

import DownloadLimitRow from "./DownloadLimitRow.tsx";

type BandwidthOverride = { kind: "hour" | "tomorrow"; until: number };

type DownloadsControlsProps = {
	onOpenSettings: () => void;
};

const ACTION_PILL =
	"inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium ring-1 ring-border transition-colors hover:bg-foreground/5 disabled:pointer-events-none disabled:opacity-50";

/**
 * RC-12 controls under the speed brush: limits, schedule, idle, Pause all, Download settings.
 *
 * Trap: schedule prose is a stand-in until F29’s weekly grid exists (`bandwidth.scheduleEnabled` still toggles).
 *
 * @example
 * ```tsx
 * <DownloadsControls onOpenSettings={() => setSettingsOpen(true)} />
 * ```
 */
export default function DownloadsControls({ onOpenSettings }: DownloadsControlsProps): ReactNode {
	// State
	const [paused, setPaused] = useState<boolean>(false);
	const [busy, setBusy] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const { value: downloads, ready, patch } = useSettingsSlice("downloads");
	const { value: bandwidth, ready: bandwidthReady, patch: patchBandwidth } = useSettingsSlice("bandwidth");

	// Constants
	const override = readOverride(bandwidth.override);
	const overrideUntil = override?.until ?? null;
	const scheduleOn = bandwidth.scheduleEnabled !== false;
	const scheduleLine = override
		? t("downloads.controls.overrideActive", { until: formatOverrideUntil(override.until) })
		: scheduleOn
			? t("downloads.controls.scheduleOn")
			: t("downloads.controls.scheduleOff");

	// Functions
	async function togglePause(): Promise<void> {
		if (busy) return;
		if (!isTauriRuntime()) {
			setPaused((prev) => !prev);
			return;
		}
		setBusy(true);
		try {
			const status = paused ? await downloadsResumeAll() : await downloadsPauseAll();
			setPaused(status.paused);
		} catch {
			// Keep the last known hold; rows still refresh from torrent events.
		} finally {
			setBusy(false);
		}
	}

	function setOverride(kind: "hour" | "tomorrow"): void {
		const until = kind === "hour" ? Date.now() + 60 * 60 * 1000 : tomorrowSixAm().getTime();
		patchBandwidth({ override: { kind, until } });
	}

	function clearOverride(): void {
		patchBandwidth({ override: null });
	}

	const expireOverride = useEffectEvent((): void => {
		patchBandwidth({ override: null });
	});

	// Effects
	useEffect(() => {
		if (!isTauriRuntime()) return;
		let cancelled = false;
		let unlisten: (() => void) | undefined;
		void downloadsPauseAllStatus()
			.then((status) => {
				if (!cancelled) setPaused(status.paused);
			})
			.catch(() => undefined);
		void listen<PauseAllStatus>("enten:pause-all", (event) => {
			setPaused(event.payload.paused);
		})
			.then((stop) => {
				if (cancelled) stop();
				else unlisten = stop;
			})
			.catch(() => undefined);
		return (): void => {
			cancelled = true;
			unlisten?.();
		};
	}, []);

	useEffect(() => {
		if (overrideUntil === null) return;
		const remaining = overrideUntil - Date.now();
		if (remaining <= 0) {
			expireOverride();
			return;
		}
		const id = window.setTimeout(expireOverride, remaining);
		return (): void => window.clearTimeout(id);
	}, [overrideUntil]);

	return (
		<div className="flex flex-col gap-2.5 border-t border-border/60 pt-2.5">
			<div className="flex flex-col gap-1.5">
				<DownloadLimitRow
					disabled={!ready}
					kbps={downloads.limitDownKbps}
					label={t("downloads.controls.down")}
					onChange={(limitDownKbps): void => patch({ limitDownKbps })}
				/>
				<DownloadLimitRow
					disabled={!ready}
					kbps={downloads.limitUpKbps}
					label={t("downloads.controls.up")}
					onChange={(limitUpKbps): void => patch({ limitUpKbps })}
				/>
			</div>

			<div className="flex flex-col gap-1.5">
				<div className="flex items-center gap-2.5">
					<p className="min-w-0 flex-1 text-[12.5px] leading-snug text-foreground">
						{scheduleLine}
						{!override && scheduleOn ? (
							<>
								{", "}
								<Link to="/Settings?g=downloads" className="underline underline-offset-2 decoration-foreground/40 hover:decoration-foreground">
									{t("downloads.controls.week")}
								</Link>
							</>
						) : null}
					</p>
					<Switch
						size="sm"
						disabled={!bandwidthReady}
						checked={scheduleOn}
						ariaLabel={t("downloads.controls.scheduleToggle")}
						onCheckedChange={(next): void => patchBandwidth({ scheduleEnabled: next })}
					/>
				</div>

				{override ? (
					<div className="flex flex-wrap items-center gap-1.5">
						<span className="text-[12px] text-muted-foreground">{t("downloads.controls.overrideUntil", { until: formatOverrideUntil(override.until) })}</span>
						<button type="button" className={cn(ACTION_PILL, "h-7 px-2.5 text-[12px]")} onClick={clearOverride}>
							{t("downloads.controls.backToSchedule")}
						</button>
					</div>
				) : (
					<div className="flex flex-wrap gap-1.5">
						<button type="button" disabled={!bandwidthReady || !scheduleOn} className={cn(ACTION_PILL, "h-7 px-2.5 text-[12px]")} onClick={(): void => setOverride("hour")}>
							{t("downloads.controls.overrideHour")}
						</button>
						<button
							type="button"
							disabled={!bandwidthReady || !scheduleOn}
							className={cn(ACTION_PILL, "h-7 px-2.5 text-[12px]")}
							onClick={(): void => setOverride("tomorrow")}
						>
							{t("downloads.controls.overrideTomorrow")}
						</button>
					</div>
				)}
			</div>

			<div className="flex items-center gap-3">
				<p className="min-w-0 flex-1 text-[12.5px] text-muted-foreground">{t("downloads.controls.idleOnly")}</p>
				<Switch
					size="sm"
					disabled={!bandwidthReady}
					checked={Boolean(bandwidth.idleOnly)}
					ariaLabel={t("downloads.controls.idleOnly")}
					onCheckedChange={(next): void => patchBandwidth({ idleOnly: next })}
				/>
			</div>

			<div className="flex flex-wrap items-center gap-2 pt-0.5">
				<button
					type="button"
					disabled={busy}
					aria-pressed={paused}
					className={ACTION_PILL}
					onClick={(): void => {
						void togglePause();
					}}
				>
					{paused ? <PlayIcon weight="bold" className="size-3.5" /> : <PauseIcon weight="bold" className="size-3.5" />}
					{paused ? t("downloads.controls.resumeAll") : t("downloads.controls.pauseAll")}
				</button>
				<button type="button" className={ACTION_PILL} onClick={onOpenSettings}>
					<GearSixIcon className="size-3.5" />
					{t("downloads.controls.settings")}
				</button>
			</div>
		</div>
	);
}

function readOverride(raw: unknown): BandwidthOverride | null {
	if (!raw || typeof raw !== "object") return null;
	const kind = (raw as { kind?: unknown }).kind;
	const until = (raw as { until?: unknown }).until;
	if ((kind !== "hour" && kind !== "tomorrow") || typeof until !== "number" || !Number.isFinite(until)) return null;
	if (until <= Date.now()) return null;
	return { kind, until };
}

function tomorrowSixAm(): Date {
	const next = new Date();
	next.setDate(next.getDate() + 1);
	next.setHours(6, 0, 0, 0);
	return next;
}

function formatOverrideUntil(until: number): string {
	return new Date(until).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}
