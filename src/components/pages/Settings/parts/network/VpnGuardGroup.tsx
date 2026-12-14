import { Switch } from "@/components/ui/animated/form/switch/index.tsx";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useSettingsSlice, type NetInterface } from "../../utils/netSettings.ts";
import { invoke } from "@tauri-apps/api/core";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import { FIELD_CLASS } from "../../utils/index.ts";
import SettingGroupTitle from "../SettingGroupTitle.tsx";
import SettingRow from "../SettingRow.tsx";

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
		invoke<Array<NetInterface>>("net_interfaces")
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

			<SettingRow title={t("settings.network.vpn.bind")} hint={t("settings.network.vpn.bindHint")}>
				<select
					aria-label={t("settings.network.vpn.bind")}
					disabled={!ready}
					value={downloads.bindInterface ?? ""}
					className={cn(FIELD_CLASS, "w-56")}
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
					disabled={!ready || !downloads.killSwitch}
					checked={downloads.guardBlockStart}
					ariaLabel={t("settings.network.vpn.blockStart")}
					onCheckedChange={(next): void => patch({ guardBlockStart: next })}
				/>
			</SettingRow>
		</>
	);
}
