import { useSidebarStore } from "@/stores/sidebarStore.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";

import type { ReactNode } from "react";

/**
 * The "collapsed sidebar" switch. Its own component so a sidebar toggle re-renders this row and not the whole
 * Appearance section.
 *
 * @example
 * ```tsx
 * <SidebarStartRow />
 * ```
 */
export default function SidebarStartRow(): ReactNode {
	// Hooks
	const collapsed = useSidebarStore((s) => s.collapsed);
	const { setCollapsed } = useLayout();
	const t = useT();

	return <SwitchRow title={t("settings.appearance.sidebar")} hint={t("settings.appearance.sidebarHint")} checked={collapsed} onChange={setCollapsed} />;
}
