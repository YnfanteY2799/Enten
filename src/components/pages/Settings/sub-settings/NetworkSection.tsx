import ConnectionCheckGroup from "../parts/network/ConnectionCheckGroup.tsx";
import BlocklistsGroup from "../parts/network/BlocklistsGroup.tsx";
import VpnGuardGroup from "../parts/network/VpnGuardGroup.tsx";
import PowerGroup from "../parts/network/PowerGroup.tsx";
import ProxyGroup from "../parts/network/ProxyGroup.tsx";
import SettingSection from "../parts/SettingSection.tsx";

import type { ReactNode } from "react";

type NetworkSectionProps = {
	title: string;
	mark: string;
};

/**
 * Network: connection check, VPN guard, proxy, peer blocklists and laptop / metered rules.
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
	return (
		<SettingSection title={title} mark={mark}>
			<ConnectionCheckGroup />
			<VpnGuardGroup />
			<ProxyGroup />
			<BlocklistsGroup />
			<PowerGroup />
		</SettingSection>
	);
}
