import { cn } from "@/utils/functions/helpers.ts";
import { m } from "motion/react";

import type { MotionStyle } from "motion/react";
import type { ReactNode } from "react";

type SidebarItemLabelProps = { chrome: MotionStyle; collapsed: boolean; text: string; hint?: string; dense?: boolean };

/** Row label + hint. Stays mounted when collapsed and fades with the collapse preset (`chrome`) instead of `display: none`. */
export default function SidebarItemLabel({ chrome, collapsed, text, hint, dense = false }: SidebarItemLabelProps): ReactNode {
	return (
		<m.span
			style={chrome}
			className={cn(
				"relative flex min-w-0 flex-1 items-baseline gap-2 overflow-hidden whitespace-nowrap",
				collapsed && "pointer-events-none absolute w-0 min-w-0 overflow-hidden opacity-0",
			)}
		>
			<span className={cn("truncate font-medium", dense ? "text-[13px]" : "text-[13.5px]")}>{text}</span>
			{hint !== undefined && <span className="font-heading text-[11px] tracking-[0.14em] text-muted-foreground/80">{hint}</span>}
		</m.span>
	);
}
