import { NAV_CLIP, NAV_SHEEN, NAV_WASH, SHEEN_TWEEN, WASH_TWEEN } from "../utils/chrome.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { m } from "motion/react";

import type { ReactNode, RefObject } from "react";

type SidebarItemWashProps = { active: boolean; washOn: boolean; reduce: boolean; sheenRef: RefObject<HTMLSpanElement | null> };

/** Hover wash plus the pointer-tracking sheen (the parent row moves `sheenRef`). Skipped when active / reduced motion. */
export default function SidebarItemWash({ active, washOn, reduce, sheenRef }: SidebarItemWashProps): ReactNode {
	return (
		<span className={NAV_CLIP} aria-hidden>
			{!active && <m.span className={NAV_WASH} initial={false} animate={{ opacity: washOn ? 1 : 0 }} transition={WASH_TWEEN} />}
			{!reduce && (
				<m.span className="pointer-events-none absolute inset-0" initial={false} animate={{ opacity: washOn ? 1 : 0 }} transition={SHEEN_TWEEN}>
					<span ref={sheenRef} className={cn(NAV_SHEEN, "-translate-x-20 -translate-y-20")} />
				</m.span>
			)}
		</span>
	);
}
