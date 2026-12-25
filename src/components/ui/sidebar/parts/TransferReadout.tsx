import { TRANSFER_HOVER, tapProp } from "../utils/chrome.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { effectiveSpeed } from "@/utils/functions/schedule.ts";
import { scheduleLabel } from "../utils/transferFormat.ts";
import useScheduleNow from "../utils/useScheduleNow.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SpeedTicker from "./SpeedTicker.tsx";
import { EASE_OUT_STRONG, DURATION } from "../utils/motion.ts";
import { m, useReducedMotion } from "motion/react";
import { BYTES_PER_MB, cn } from "@/utils/functions/helpers.ts";
import MotionLink from "./MotionLink.tsx";

import type { Transfer, Mode } from "@/types/common.ts";
import type { ReactNode, Ref } from "react";

type TransferReadoutProps = {
	mode: Mode;
	collapsed: boolean;
	to: string;
	onOpenFlyout?: () => void;
	onCloseFlyout?: () => void;
	transfers: Array<Transfer>;
	linkRef?: Ref<HTMLAnchorElement>;
};

/**
 * Live transfer ring and speed readout, RC-12 style: the ring holds a download
 * glyph, then the speed, "N anime downloads" and the schedule line ("Full speed",
 * "Limited by schedule · 2 MB/s", "Paused by schedule"). The speed is the effective one,
 * after the schedule is applied. In the collapsed rail it
 * shrinks to the ring and opens the Transfers flyout on hover / focus.
 * The per-transfer list lives in that flyout and on the Downloads page, not here.
 *
 * @example
 * ```tsx
 * <TransferReadout transfers={data.transfers} mode={mode} collapsed={collapsed} to="/Downloads" />
 * ```
 */
export default function TransferReadout(props: TransferReadoutProps): ReactNode {
	// Props
	const { transfers, mode, collapsed, to, onOpenFlyout, onCloseFlyout, linkRef } = props;

	// Hooks
	const reduce = Boolean(useReducedMotion());
	const schedule = useScheduleNow();
	const t = useT();

	// Constants
	const active = transfers.filter((transfer) => transfer.state === "downloading");
	const queued = transfers.some((transfer) => transfer.state === "queued");
	const bps = active.reduce((sum, transfer) => sum + transfer.bps, 0);
	const speed = effectiveSpeed(bps, schedule) / BYTES_PER_MB;
	const pct = active.length > 0 ? active.reduce((sum, transfer) => sum + transfer.pct, 0) / active.length : 0;
	const r = 15;
	const circ = 2 * Math.PI * r;
	const count = t("sidebar.transfers.count", { count: active.length, mode });
	const pace = scheduleLabel(schedule, t);
	const label = `${speed.toFixed(1)} MB/s · ${count} · ${pace}`;
	const offset = circ * (1 - pct / 100);

	return (
		<MotionLink
			to={to}
			ref={linkRef}
			draggable={false}
			aria-label={label}
			onFocus={onOpenFlyout}
			whileTap={tapProp(reduce)}
			onMouseEnter={onOpenFlyout}
			onMouseLeave={onCloseFlyout}
			className={cn(
				"group flex items-center gap-3 rounded-xl border text-left",
				FOCUS_RING,
				TRANSFER_HOVER,
				collapsed ? "ml-1.5 w-10 justify-center border-transparent bg-transparent px-0 py-1" : "w-full border-sidebar-border bg-card/60 px-3 py-2.5",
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
						transition={reduce ? { duration: 0 } : { duration: DURATION.progress, ease: EASE_OUT_STRONG }}
					/>
				</svg>
				<DownloadSimpleIcon weight="bold" className="absolute size-3.5 text-primary" />
			</span>
			{!collapsed && (
				<span className="min-w-0 flex-1">
					<span className="block text-[13px] font-semibold tabular-nums">
						<SpeedTicker value={speed} /> <span className="text-[11px] font-medium text-muted-foreground">MB/s</span>
					</span>
					<span className="block truncate text-[11.5px] text-muted-foreground">
						{active.length > 0 ? (queued ? t("sidebar.transfers.andQueued", { active: count, count: active.length }) : count) : t("sidebar.transfers.idle")}
					</span>
					<span className={cn("block truncate text-[10.5px]", schedule.toneClass)}>{pace}</span>
				</span>
			)}
		</MotionLink>
	);
}
