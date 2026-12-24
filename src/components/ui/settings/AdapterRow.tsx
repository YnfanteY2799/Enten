import { netInterfaces, type NetInterface } from "@/api/Network/index.ts";
import Select from "@/components/ui/Select.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import SettingRow from "./SettingRow.tsx";

/** Windows cannot bind every socket to one adapter; there the engine closes the session when it drops. */
const WINDOWS = typeof navigator !== "undefined" && navigator.platform.startsWith("Win");

type AdapterRowProps = {
	/** `downloads.bindInterface`; `null` is any adapter. */
	value: string | null;
	disabled?: boolean;
	onChange: (name: string | null) => void;
};

function ifaceLabel(iface: NetInterface, t: ReturnType<typeof useT>): string {
	if (!iface.up) return t("settings.network.vpn.ifaceDown", { label: iface.label });
	return iface.vpnLikely ? t("settings.network.vpn.ifaceVpn", { label: iface.label }) : iface.label;
}

/**
 * Which network adapter every transfer goes through (F93). Settings → Network and the Downloads sheet both show it.
 *
 * Trap: an adapter saved in settings but missing now stays selectable (shown as "not found") so opening the row never rewrites it.
 *
 * @example
 * ```tsx
 * <AdapterRow value={downloads.bindInterface} onChange={(bindInterface) => patch({ bindInterface })} />
 * ```
 */
export default function AdapterRow({ value, disabled = false, onChange }: AdapterRowProps): ReactNode {
	// State
	const [interfaces, setInterfaces] = useState<Array<NetInterface>>([]);

	// Hooks
	const t = useT();

	// Memoized Constants
	const options = useMemo(() => {
		const known = interfaces.map((iface) => ({ value: iface.name, label: ifaceLabel(iface, t) }));
		return value && !interfaces.some((iface) => iface.name === value)
			? [...known, { value, label: t("settings.network.vpn.ifaceMissing", { name: value }) }]
			: known;
	}, [interfaces, value, t]);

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
		<SettingRow title={t("settings.network.vpn.bind")} hint={t(WINDOWS ? "settings.network.vpn.bindHintWindows" : "settings.network.vpn.bindHint")}>
			<Select
				value={value}
				options={options}
				disabled={disabled}
				onChange={onChange}
				className="w-56 max-w-full"
				ariaLabel={t("settings.network.vpn.bind")}
				empty={{ label: t("settings.network.vpn.bindAny"), onPick: (): void => onChange(null) }}
			/>
		</SettingRow>
	);
}
