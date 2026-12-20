import { BADGE_NUM, BADGE_NUM_WRAP } from "../utils/chrome.ts";
import { AnimatePresence, m } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import { EASE_OUT_STRONG } from "../utils/motion.ts";

import type { ReactNode } from "react";

type NavBadgeNumberProps = { n: number; hidden: boolean; reduce: boolean; reduceDuration: number };

/** Count digit that rolls vertically when `n` changes. Stays mounted (hidden) for dot badges so its exit can run. */
export default function NavBadgeNumber({ n, hidden, reduce, reduceDuration }: NavBadgeNumberProps): ReactNode {
	return (
		<span className={cn(BADGE_NUM_WRAP, hidden && "hidden")}>
			<AnimatePresence mode="popLayout" initial={false}>
				{!hidden && (
					<m.span
						key={n}
						className={BADGE_NUM}
						animate={{ opacity: 1, y: "0%" }}
						exit={reduce ? { opacity: 0 } : { opacity: 0, y: "-45%" }}
						initial={reduce ? { opacity: 0 } : { opacity: 0, y: "45%" }}
						transition={{ duration: reduce ? reduceDuration : 0.22, ease: EASE_OUT_STRONG }}
					>
						{n}
					</m.span>
				)}
			</AnimatePresence>
		</span>
	);
}
