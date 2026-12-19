import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

type DownloadsAlertsProps = {
	whenDoneArmed: boolean;
	whenDoneLabel: string;
	vpnHolding: boolean;
	vpnIface: string;
	diskWaiting: number;
	diskFreeGb: number | null;
	diskReserveGb: number | null;
};

/**
 * VPN / disk / when-done banners above the queue.
 *
 * @example
 * ```tsx
 * <DownloadsAlerts whenDoneArmed vpnHolding={false} … />
 * ```
 */
export default function DownloadsAlerts(props: DownloadsAlertsProps): ReactNode {
	// Props
	const { whenDoneArmed, whenDoneLabel, vpnHolding, vpnIface, diskWaiting, diskFreeGb, diskReserveGb } = props;

	// Hooks
	const t = useT();

	if (!whenDoneArmed && !vpnHolding && diskWaiting === 0) return null;

	return (
		<div className="flex flex-col gap-2">
			{whenDoneArmed && (
				<div role="status" className="rounded-2xl border border-border bg-card/90 px-4 py-3 text-[13.5px] text-foreground">
					{t("downloads.alert.whenDone", { action: whenDoneLabel })}
				</div>
			)}
			{vpnHolding && (
				<div role="alert" className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-[13.5px] text-destructive">
					{t("downloads.alert.vpn", { iface: vpnIface || "—" })}
				</div>
			)}
			{diskWaiting > 0 && (
				<div role="alert" className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-[13.5px] text-destructive">
					{t("downloads.alert.disk", {
						count: diskWaiting,
						free: diskFreeGb === null ? "—" : diskFreeGb.toFixed(1),
						reserve: diskReserveGb === null ? "—" : String(diskReserveGb),
					})}
				</div>
			)}
		</div>
	);
}
