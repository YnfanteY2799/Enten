import { cn } from "@/utils/functions/helpers.ts";
import { AnimatePresence } from "motion/react";
import { NAV_ICON } from "../utils/chrome.ts";

import type { SidebarItemDef } from "../utils/utils.ts";
import type { ReactNode } from "react";

type SidebarItemIconProps = { icon: SidebarItemDef["icon"]; active: boolean; badge: ReactNode };

/** Row icon (filled when active) with its badge, which pops in and out via `AnimatePresence`. */
export default function SidebarItemIcon({ icon: Icon, active, badge }: SidebarItemIconProps): ReactNode {
	return (
		<span className={cn(NAV_ICON, "shrink-0", active && "text-primary")}>
			<Icon weight={active ? "fill" : "regular"} className="size-5" />
			<AnimatePresence>{badge}</AnimatePresence>
		</span>
	);
}
