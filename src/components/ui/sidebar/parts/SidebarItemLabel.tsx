import { cn } from "@/utils/functions/helpers.ts";
import { m } from "motion/react";

import type { MotionStyle } from "motion/react";
import type { ReactNode } from "react";

type SidebarItemLabelProps = { chrome: MotionStyle; collapsed: boolean; text: string; hint?: string; dense?: boolean };

/**
 * Row label + hint. Always absolutely parked beside the icon so collapse
 * springs (x / y / scale / rotate) never shove the flex layout. The button
 * clips the label while collapsed; chrome fades it back in on expand.
 */
export default function SidebarItemLabel({ chrome, collapsed, text, hint, dense = false }: SidebarItemLabelProps): ReactNode {
	return (
		<m.span
			style={chrome}
			aria-hidden={collapsed || undefined}
			className={cn(
				"pointer-events-none absolute top-0 right-3 bottom-0 left-[3.125rem] flex items-center gap-2 overflow-hidden whitespace-nowrap",
				!collapsed && "pointer-events-auto",
			)}
		>
			<span className={cn("truncate font-medium", dense ? "text-[13px]" : "text-[13.5px]")}>{text}</span>
			{hint !== undefined && <span className="font-heading text-[11px] tracking-[0.14em] text-muted-foreground/80">{hint}</span>}
		</m.span>
	);
}
