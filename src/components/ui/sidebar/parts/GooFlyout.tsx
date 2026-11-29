import { FLYOUT_BLOB, FLYOUT_GLASS, FLYOUT_GOO, FLYOUT_ROOT, FLYOUT_SEED } from "../utils/chrome.ts";
import { useRef, useState, type ReactNode } from "react";
import FlyoutChrome from "./FlyoutChrome.tsx";
import GooFilter from "./GooFilter.tsx";
import { DURATION } from "../utils/motion.ts";
import { m } from "motion/react";

import type { FlyoutState } from "../utils/sidebar-types.ts";
import type { SidebarData } from "../utils/types.ts";

type GooFlyoutProps = {
	ease: [number, number, number, number];
	flyout: NonNullable<FlyoutState>;
	onEnter: () => void;
	onLeave: () => void;
	data: SidebarData;
	filterId: string;
};

/**
 * Gooey collapsed-rail flyout. The SVG filter is turned off mid-close so a
 * leftover droplet cannot linger beside the icon.
 *
 * Trap: `FLYOUT_ROOT` must stay `"isolate"` only — adding `relative` overrides
 * the `fixed` position and parks the panel in the wrong place.
 *
 * @example
 * ```tsx
 * <GooFlyout flyout={flyout} data={data} filterId={filterId} ease={ease} onEnter={onEnter} onLeave={onLeave} />
 * ```
 */
export default function GooFlyout({ flyout, data, filterId, ease, onEnter, onLeave }: GooFlyoutProps): ReactNode {
	// Refs
	const rootRef = useRef<HTMLDivElement>(null);
	const closing = useRef<boolean>(false);

	// State
	const [filterOn, setFilterOn] = useState<boolean>(true);

	// Constants
	const seedX = flyout.originX - flyout.left;
	const seedY = flyout.originY - flyout.top;

	// Functions
	function beginClose(): void {
		if (closing.current) return;
		closing.current = true;
		window.setTimeout((): void => {
			setFilterOn(false);
		}, 200);
	}

	function finishClose(): void {
		setFilterOn(false);
		const el = rootRef.current;
		if (!el) return;
		el.style.visibility = "hidden";
		el.style.pointerEvents = "none";
		el.setAttribute("data-idle", "");
	}

	return (
		<m.div
			ref={rootRef}
			role="tooltip"
			id={`enten-flyout-${flyout.item.id}`}
			onMouseEnter={onEnter}
			onMouseLeave={onLeave}
			initial={{ opacity: 1 }}
			animate={{ opacity: 1 }}
			exit={{ opacity: 0, transition: { duration: 0.08, delay: 0.22, ease } }}
			onAnimationStart={(def: unknown): void => {
				const rec = def as { opacity?: number };
				if (rec.opacity === 0) beginClose();
			}}
			onAnimationComplete={(def: unknown): void => {
				const rec = def as { opacity?: number };
				if (rec.opacity === 0) finishClose();
			}}
			style={{ top: flyout.top, left: flyout.left }}
			data-flyout={flyout.item.id}
			className={`fixed z-60 ${FLYOUT_ROOT} ${flyout.item.flyout === "transfer-detail" ? "w-80" : "w-67"}`}
		>
			<GooFilter id={filterId} blur={6} contrast={18} threshold={7} region="-20% -20% 140% 140%" />
			<div
				className={FLYOUT_GOO}
				aria-hidden
				data-filter={filterOn ? "on" : "off"}
				style={{ filter: filterOn ? `url(#${filterId})` : "none", opacity: filterOn ? 1 : 0 }}
			>
				<m.span
					className={FLYOUT_SEED}
					style={{ left: seedX, top: seedY }}
					initial={{ scale: 0.4, opacity: 0.4 }}
					animate={{ scale: 0.5, opacity: 0, transition: { duration: 0.16, delay: 0.1, ease } }}
					exit={{ scale: 0.15, opacity: 0, transition: { duration: 0.12, ease } }}
				/>
				<m.div
					className={FLYOUT_BLOB}
					style={{ transformOrigin: `${seedX}px ${seedY}px` }}
					initial={{ scale: 0.16, opacity: 0.7 }}
					animate={{ scale: 1, opacity: 1, transition: { duration: DURATION.flyout, ease, delay: 0.04 } }}
					exit={{ scale: 0.12, opacity: 0, transition: { duration: 0.2, delay: 0.06, ease } }}
				/>
			</div>
			<m.div
				className={`relative overflow-hidden rounded-2xl text-popover-foreground ${FLYOUT_GLASS}`}
				initial={{ opacity: 0 }}
				animate={{ opacity: 1, transition: { duration: DURATION.flyoutContent, ease, delay: 0.2 } }}
				exit={{ opacity: 0, transition: { duration: 0.1, ease } }}
			>
				<FlyoutChrome item={flyout.item} data={data} />
			</m.div>
		</m.div>
	);
}
