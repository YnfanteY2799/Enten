import { useEffect, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import AsciiSharks from "@/components/ui/animated/backgrounds/asciiEnten/index.tsx";
import { useSettingsSlice } from "@/components/pages/Settings/utils/netSettings.ts";

type VpnGuardEvent = { up: boolean; iface: string; holding: boolean };
type DiskGuardEvent = { freeGb: number; reserveGb: number; waiting: Array<number> };

/**
 * Downloads page shell. Full queue UI is M07; M04b only adds VPN / disk guard alerts.
 *
 * @example
 * ```tsx
 * <Route path="/Downloads" element={<DownloadsPage />} />
 * ```
 */
export default function DownloadsPage(): ReactNode {
	// State
	const [vpnHolding, setVpnHolding] = useState<boolean>(false);
	const [vpnIface, setVpnIface] = useState<string>("");
	const [diskWaiting, setDiskWaiting] = useState<number>(0);
	const [diskFreeGb, setDiskFreeGb] = useState<number | null>(null);
	const [diskReserveGb, setDiskReserveGb] = useState<number | null>(null);

	// Hooks
	const t = useT();
	const { value: desktop } = useSettingsSlice("desktop");

	// Effects
	useEffect(() => {
		let cancelled = false;
		const unsubs: Array<() => void> = [];
		void listen<VpnGuardEvent>("enten:vpn-guard", (event) => {
			if (cancelled) return;
			setVpnHolding(event.payload.holding);
			setVpnIface(event.payload.iface);
		}).then((unlisten) => {
			if (cancelled) unlisten();
			else unsubs.push(unlisten);
		});
		void listen<DiskGuardEvent>("enten:disk-guard", (event) => {
			if (cancelled) return;
			setDiskWaiting(event.payload.waiting.length);
			setDiskFreeGb(event.payload.freeGb);
			setDiskReserveGb(event.payload.reserveGb);
		}).then((unlisten) => {
			if (cancelled) unlisten();
			else unsubs.push(unlisten);
		});
		return (): void => {
			cancelled = true;
			for (const unsub of unsubs) unsub();
		};
	}, []);

	// Constants
	const whenDoneArmed = desktop.whenDone !== "none";

	return (
		<div className="relative min-h-full">
			{(vpnHolding || diskWaiting > 0 || whenDoneArmed) && (
				<div className="absolute inset-x-0 top-0 z-10 flex flex-col gap-2 p-4">
					{whenDoneArmed && (
						<div role="status" className="rounded-md border border-border bg-card/90 px-4 py-3 text-sm text-foreground">
							{t("downloads.alert.whenDone", { action: t(`settings.general.whenDone.${desktop.whenDone}`) })}
						</div>
					)}
					{vpnHolding && (
						<div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
							{t("downloads.alert.vpn", { iface: vpnIface || "—" })}
						</div>
					)}
					{diskWaiting > 0 && (
						<div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
							{t("downloads.alert.disk", {
								count: diskWaiting,
								free: diskFreeGb === null ? "—" : diskFreeGb.toFixed(1),
								reserve: diskReserveGb === null ? "—" : String(diskReserveGb),
							})}
						</div>
					)}
				</div>
			)}
			<AsciiSharks variant="medium" decorations="full" grabbable interactive />
		</div>
	);
}
