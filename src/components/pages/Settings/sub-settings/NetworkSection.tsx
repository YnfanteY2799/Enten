import ConnectionCheckGroup from "../parts/network/ConnectionCheckGroup.tsx";
import BlocklistsGroup from "../parts/network/BlocklistsGroup.tsx";
import VpnGuardGroup from "../parts/network/VpnGuardGroup.tsx";
import WeekGroup from "../parts/network/WeekGroup.tsx";
import PowerGroup from "../parts/network/PowerGroup.tsx";
import ProxyGroup from "../parts/network/ProxyGroup.tsx";
import SettingSection from "../parts/SettingSection.tsx";
import DownloadSettingRows from "@/components/ui/settings/DownloadSettingRows.tsx";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

type NetworkSectionProps = {
	title: string;
	mark: string;
};

/**
 * Network: speed by the hour, connection check, peers and port, VPN guard, proxy, peer blocklists and laptop / metered rules.
 *
 * Trap: each group loads and patches its own slice, so a write only sends the keys it changed.
 * A zero inbound count on the connection check is a warning, never "closed".
 *
 * @example
 * ```tsx
 * <NetworkSection title="Network" mark="接" />
 * ```
 */
export default function NetworkSection({ title, mark }: NetworkSectionProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<SettingSection title={title} mark={mark}>
			<WeekGroup />
			<ConnectionCheckGroup />
			<SettingGroupTitle>{t("settings.network.group.peers")}</SettingGroupTitle>
			<DownloadSettingRows show={["port", "upnp", "dht", "maxPeers"]} />
			<VpnGuardGroup />
			<ProxyGroup />
			<BlocklistsGroup />
			<PowerGroup />
		</SettingSection>
	);
}
