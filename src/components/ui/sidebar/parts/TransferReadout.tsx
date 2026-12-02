import { FOCUS_RING, TRANSFER_HOVER, tapProp } from "../utils/chrome.ts";
import TransferDetailList from "./TransferDetailList.tsx";
import { EASE_OUT, DURATION } from "../utils/motion.ts";
import useFineHover from "../utils/useFineHover.ts";
import { m, useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { Mode, Transfer } from "../utils/types.ts";
import type { ReactNode, Ref } from "react";

type TransferReadoutProps = {
	mode: Mode;
	collapsed: boolean;
	onClick: () => void;
	onOpenFlyout?: () => void;
	onCloseFlyout?: () => void;
	transfers: Array<Transfer>;
	buttonRef?: Ref<HTMLButtonElement>;
};

const PLURAL = new Intl.PluralRules("en");

/**
 * Live transfer ring and speed readout. In the collapsed rail it shrinks to
 * the ring and opens the downloads flyout on hover / focus.
 *
 * @example
 * ```tsx
 * <TransferReadout transfers={data.transfers} mode={mode} collapsed={collapsed} onClick={goDownloads} />
 * ```
 */
export default function TransferReadout(props: TransferReadoutProps): ReactNode {
	// Props
	const { transfers, mode, collapsed, onClick, onOpenFlyout, onCloseFlyout, buttonRef } = props;

	// Hooks
	const reduce = Boolean(useReducedMotion());
	const fineHover = useFineHover();

	// Constants
	const active = transfers.filter((transfer) => transfer.state === "downloading");
	const speed = active.reduce((sum, transfer) => sum + transfer.speed, 0);
	const pct = active.length > 0 ? active.reduce((sum, transfer) => sum + transfer.pct, 0) / active.length : 0;
	const r = 15;
	const circ = 2 * Math.PI * r;
	const noun = PLURAL.select(active.length) === "one" ? "download" : "downloads";
	const label = `${speed.toFixed(1)} MB/s · ${active.length} ${mode} ${noun}`;
	const offset = circ * (1 - pct / 100);

	return (
		<m.button
			type="button"
			ref={buttonRef}
			onClick={onClick}
			aria-label={label}
			onFocus={onOpenFlyout}
			whileTap={tapProp(reduce)}
			onMouseEnter={onOpenFlyout}
			onMouseLeave={onCloseFlyout}
			whileHover={fineHover ? TRANSFER_HOVER : undefined}
			className={cn(
				"group flex flex-wrap items-center gap-3 rounded-xl border text-left",
				FOCUS_RING,
				collapsed ? "ml-1.5 w-10 justify-center border-transparent bg-transparent px-0 py-1" : "w-full border-sidebar-border bg-card/60 px-3.5 py-3",
			)}
		>
			<span className="relative grid size-9 shrink-0 place-items-center">
				<svg viewBox="0 0 36 36" className="size-9 -rotate-90" aria-hidden>
					<circle cx="18" cy="18" r={r} fill="none" stroke="currentColor" strokeWidth="2.5" className="text-foreground/10" />
					<m.circle
						r={r}
						cx="18"
						cy="18"
						fill="none"
						initial={false}
						strokeWidth="2.5"
						strokeLinecap="round"
						strokeDasharray={circ}
						stroke="var(--primary)"
						animate={{ strokeDashoffset: offset }}
						transition={reduce ? { duration: 0 } : { duration: DURATION.progress, ease: EASE_OUT }}
					/>
				</svg>
			</span>
			{!collapsed && (
				<span className="min-w-0 flex-1">
					<span className="block text-[13px] font-semibold tabular-nums">
						{speed.toFixed(1)} <span className="text-[11px] font-medium text-muted-foreground">MB/s</span>
					</span>
					<span className="block truncate text-[11.5px] text-muted-foreground">
						{active.length > 0
							? `${String(active.length)} downloading${transfers.some((transfer) => transfer.state === "queued") ? " · queued" : ""}`
							: "Queue idle"}
					</span>
				</span>
			)}
			{!collapsed && transfers.length > 0 && (
				<span className="w-full min-w-0 basis-full pt-2">
					<TransferDetailList transfers={transfers} showTotals={false} />
				</span>
			)}
		</m.button>
	);
}
