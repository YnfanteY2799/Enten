import { useSettingsSlice } from "@/stores/settingsStore.ts";
import type { NetInterface } from "@/api/Network/index.ts";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { netInterfaces } from "@/api/Network/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FIELD_CLASS } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";

/** Windows cannot bind every socket to one adapter; there the engine closes the session when it drops. */
const WINDOWS = typeof navigator !== "undefined" && navigator.platform.startsWith("Win");

function ifaceLabel(iface: NetInterface, t: ReturnType<typeof useT>): string {
	if (!iface.up) return t("settings.network.vpn.ifaceDown", { label: iface.label });
	return iface.vpnLikely ? t("settings.network.vpn.ifaceVpn", { label: iface.label }) : iface.label;
}

/**
 * VPN guard rows: kill switch, which adapter to bind, and what the guard does on return / at launch.
 *
 * Trap: an adapter saved in settings but missing now stays selectable (shown as "not found") so opening Settings never rewrites it.
 *
 * @example
 * ```tsx
 * <VpnGuardGroup />
 * ```
 */
export default function VpnGuardGroup(): ReactNode {
	// State
	const [interfaces, setInterfaces] = useState<Array<NetInterface>>([]);

	// Hooks
	const t = useT();
	const { value: downloads, ready, patch } = useSettingsSlice("downloads");

	// Memoized Constants
	const options = useMemo(() => {
		const known = interfaces.map((iface) => ({ value: iface.name, label: ifaceLabel(iface, t) }));
		const saved = downloads.bindInterface;
		return saved && !interfaces.some((iface) => iface.name === saved)
			? [...known, { value: saved, label: t("settings.network.vpn.ifaceMissing", { name: saved }) }]
			: known;
	}, [interfaces, downloads.bindInterface, t]);

	// Effects
	useEffect(() => {
		let cancelled = false;
		netInterfaces()
			.then((list) => {
				if (!cancelled) setInterfaces(list);
			})
			.catch(() => {
				/* browser preview or backend unavailable: the picker keeps only "Any adapter" */
			});
		return (): void => {
			cancelled = true;
		};
	}, []);

	return (
		<>
			<SettingGroupTitle>{t("settings.network.group.vpn")}</SettingGroupTitle>

			<SettingRow title={t("settings.network.vpn.killSwitch")} hint={t("settings.network.vpn.killSwitchHint")}>
				<Switch
					disabled={!ready}
					checked={downloads.killSwitch}
					ariaLabel={t("settings.network.vpn.killSwitch")}
					onCheckedChange={(next): void => patch({ killSwitch: next })}
				/>
			</SettingRow>

			<SettingRow title={t("settings.network.vpn.bind")} hint={t(WINDOWS ? "settings.network.vpn.bindHintWindows" : "settings.network.vpn.bindHint")}>
				<select
					disabled={!ready}
					className={cn(FIELD_CLASS, "w-56")}
					value={downloads.bindInterface ?? ""}
					aria-label={t("settings.network.vpn.bind")}
					onChange={(event): void => patch({ bindInterface: event.target.value === "" ? null : event.target.value })}
				>
					<option value="">{t("settings.network.vpn.bindAny")}</option>
					{options.map((option) => (
						<option key={option.value} value={option.value}>
							{option.label}
						</option>
					))}
				</select>
			</SettingRow>

			<SettingRow title={t("settings.network.vpn.autoResume")} hint={t("settings.network.vpn.autoResumeHint")}>
				<Switch
					disabled={!ready || !downloads.killSwitch}
					checked={downloads.guardAutoResume}
					ariaLabel={t("settings.network.vpn.autoResume")}
					onCheckedChange={(next): void => patch({ guardAutoResume: next })}
				/>
			</SettingRow>

			<SettingRow title={t("settings.network.vpn.blockStart")} hint={t("settings.network.vpn.blockStartHint")}>
				<Switch
					checked={downloads.guardBlockStart}
					disabled={!ready || !downloads.killSwitch}
					ariaLabel={t("settings.network.vpn.blockStart")}
					onCheckedChange={(next): void => patch({ guardBlockStart: next })}
				/>
			</SettingRow>
		</>
	);
}
