import { panelId, tabId, TABS_PANEL_TRANSITION, TABS_PANEL_TRAVEL_PX, useTabs } from "./utils.ts";
import { m, type HTMLMotionProps } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

export type TabsContentProps = {
	children: ReactNode;
	className?: string;
	value: string;
	/**
	 * Override root `lazy`. When true, this panel mounts only while selected.
	 * When false, keeps the always-mounted (hidden) behavior even if the root is lazy.
	 */
	lazy?: boolean;
	/** Always keep mounted (hidden when inactive) — wins over `lazy`. */
	forceMount?: boolean;
	/** Tab stops on the panel itself. Off when it always starts with something to focus: the stop says nothing there. @default true */
	tabStop?: boolean;
};

type PanelMotion = Pick<HTMLMotionProps<"div">, "initial" | "animate" | "transition">;

function panelMotion(active: boolean, motionOn: boolean, vertical: boolean, travel: number): PanelMotion {
	const enter = vertical ? { opacity: 0, y: travel } : { opacity: 0, x: travel };
	const shown = vertical ? { opacity: 1, y: 0 } : { opacity: 1, x: 0 };
	const animateIn = motionOn && active;
	return {
		initial: animateIn ? enter : false,
		animate: active ? shown : { opacity: 0, x: 0, y: 0 },
		transition: animateIn ? TABS_PANEL_TRANSITION : { duration: 0 },
	};
}

/**
 * Keep one DOM tree while mounted — swapping wrappers on active/inactive remounts
 * children and breaks `forceMount` / inflate mount counters.
 */
export default function TabsContent({ value, children, className, lazy: lazyProp, forceMount = false, tabStop = true }: TabsContentProps): ReactNode {
	// Hooks
	const { value: current, baseId, direction, orientation, animate, reduce, lazy: lazyRoot } = useTabs();

	// Constants
	const active = current === value;
	const id = panelId(baseId, value);
	const labelledBy = tabId(baseId, value);
	const motionOn = animate && !reduce;
	const vertical = orientation === "vertical";
	const lazy = forceMount ? false : (lazyProp ?? lazyRoot);

	if (!active && lazy) return null;

	// Inactive panels stay mounted for crawlers (unless lazy). `inert` drops focus/AT;
	// a disabled fieldset bars descendant form controls from participating in submit.
	return (
		<m.div
			id={id}
			role="tabpanel"
			tabIndex={active && tabStop ? 0 : undefined}
			aria-labelledby={labelledBy}
			hidden={active ? undefined : true}
			inert={active ? undefined : true}
			{...panelMotion(active, motionOn, vertical, direction * TABS_PANEL_TRAVEL_PX)}
			className={cn(
				"mt-4 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
				vertical ? "ms-4 mt-0" : null,
				className,
			)}
		>
			<fieldset disabled={!active} className="m-0 min-w-0 border-0 p-0">
				{children}
			</fieldset>
		</m.div>
	);
}
