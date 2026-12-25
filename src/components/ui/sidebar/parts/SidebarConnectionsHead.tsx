import { useCollapseMotion, useRailLength } from "../utils/useCollapseMotion.ts";
import { RAIL_RULE } from "../utils/chrome.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { m, useTransform } from "motion/react";

import type { ReactNode } from "react";

type SidebarConnectionsHeadProps = { collapsed: boolean; enter: Record<string, unknown> };

/**
 * The "Connections" heading, on the icons' column with a rule running out from it, which becomes a short rule on the rail. Both share one box whose height follows
 * the sidebar width, so the rows below drift to their place instead of jumping.
 *
 * @example
 * ```tsx
 * <SidebarConnectionsHead collapsed={collapsed} enter={labelEnter} />
 * ```
 */
export default function SidebarConnectionsHead({ collapsed, enter }: SidebarConnectionsHeadProps): ReactNode {
	// Hooks
	const { progress } = useCollapseMotion();
	const height = useRailLength("9px", "1.375rem");
	const title = useTransform(progress, [0.4, 0.85], [0, 1]);
	const rule = useTransform(progress, [0, 0.4], [1, 0]);
	const t = useT();

	return (
		<m.div className="relative" style={{ height }}>
			<m.div {...enter}>
				<m.div
					style={{ opacity: title }}
					aria-hidden={collapsed || undefined}
					className="absolute top-0 left-0 flex w-[223px] items-center gap-3 pr-4.5 pl-4.5 text-[10.5px] font-semibold tracking-[0.16em] whitespace-nowrap text-muted-foreground uppercase"
				>
					{t("nav.connections")}
					<span className="h-px flex-1 bg-[linear-gradient(90deg,color-mix(in_oklab,var(--foreground)_14%,transparent),transparent)]" />
				</m.div>
				<m.div aria-hidden className={RAIL_RULE} style={{ opacity: rule }} />
			</m.div>
		</m.div>
	);
}
