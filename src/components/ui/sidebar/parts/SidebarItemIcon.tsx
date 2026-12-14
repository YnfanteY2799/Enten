import { AnimatePresence, m, useReducedMotion } from "motion/react";
import SidebarItemIcon3d from "./SidebarItemIcon3d.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { DURATION } from "../utils/motion.ts";
import { NAV_ICON } from "../utils/chrome.ts";

import type { SidebarItemDef } from "../utils/utils.ts";
import type { ReactNode } from "react";

type SidebarItemIconProps = {
	icon: SidebarItemDef["icon"];
	/** Shown instead of `icon` on the collapsed rail tile. */
	icon3d?: SidebarItemDef["icon3d"];
	collapsed: boolean;
	active: boolean;
	badge: ReactNode;
};

const LAYER = "col-start-1 row-start-1 grid place-items-center";
const FADE = { duration: DURATION.tooltip } as const;
const INSTANT = { duration: 0 } as const;

/**
 * Row icon (filled when active) with its badge, which pops in and out via `AnimatePresence`.
 * With an `icon3d`, the flat icon and the 3D one share the cell and cross-fade on collapse.
 */
export default function SidebarItemIcon({ icon: Icon, icon3d, collapsed, active, badge }: SidebarItemIconProps): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Constants
	const transition = reduce ? INSTANT : FADE;

	return (
		<span className={cn(NAV_ICON, "shrink-0", active && "text-primary")}>
			{icon3d === undefined ? (
				<Icon weight={active ? "fill" : "regular"} className="size-5" />
			) : (
				<>
					<m.span className={LAYER} initial={false} animate={{ opacity: collapsed ? 0 : 1 }} transition={transition}>
						<Icon weight={active ? "fill" : "regular"} className="size-5" />
					</m.span>
					<m.span className={LAYER} initial={false} animate={{ opacity: collapsed ? 1 : 0, scale: collapsed ? 1 : 0.8 }} transition={transition}>
						<SidebarItemIcon3d icon={icon3d} />
					</m.span>
				</>
			)}
			<AnimatePresence>{badge}</AnimatePresence>
		</span>
	);
}
