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
 * Network (M04b): VPN guard, proxy, peer blocklists and laptop / metered rules, bound to `downloads.*`, `network.*` and `power.*`.
 *
 * Trap: Connection check is not here yet (M07). Each group loads and patches its own slice, so a write only sends the keys it changed.
 *
 * @example
 * ```tsx
 * <NetworkSection title="Network" mark="接" />
 * ```
 */
export default function NetworkSection({ title, mark }: NetworkSectionProps): ReactNode {
	return (
		<SettingSection title={title} mark={mark}>
			<VpnGuardGroup />
			<ProxyGroup />
			<BlocklistsGroup />
			<PowerGroup />
		</SettingSection>
	);
}
