import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { DURATION, EASE_OUT_STRONG } from "../utils/motion.ts";
import { CaretDownIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { tapProp } from "../utils/chrome.ts";

import type { ReactNode } from "react";

type SidebarNavToggleProps = {
	open: boolean;
	label: string;
	dense: boolean;
	controls: string;
	collapsed: boolean;
	onToggle: () => void;
};

const FADE = { duration: DURATION.tooltip } as const;
const TURN = { duration: 0.28, ease: EASE_OUT_STRONG } as const;

/**
 * The chevron that opens a parent's child rows in the expanded sidebar. Not a tab
 * stop: the keyboard opens groups with the arrow keys on the row itself.
 *
 * @example
 * ```tsx
 * <SidebarNavToggle open label="Library" controls={childGroupId("library")} dense={false} collapsed={false} onToggle={toggle} />
 * ```
 */
export default function SidebarNavToggle({ open, label, dense, controls, collapsed, onToggle }: SidebarNavToggleProps): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());
	const t = useT();

	return (
		<AnimatePresence initial={false}>
			{!collapsed && (
				<m.button
					type="button"
					key="toggle"
					tabIndex={-1}
					onClick={onToggle}
					whileTap={tapProp(reduce)}
					transition={FADE}
					aria-expanded={open}
					aria-controls={controls}
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					exit={{ opacity: 0 }}
					aria-label={t(open ? "nav.collapse" : "nav.expand", { name: label })}
					className={cn(
						"absolute top-0 right-1 z-[2] grid w-8 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-muted-foreground/80 transition-colors duration-150 hover:text-foreground",
						dense ? "h-9" : "h-10",
					)}
				>
					<m.span className="grid" initial={false} animate={{ rotate: open ? 180 : 0 }} transition={reduce ? { duration: 0 } : TURN}>
						<CaretDownIcon weight="bold" className="size-3.5" />
					</m.span>
				</m.button>
			)}
		</AnimatePresence>
	);
}
