import { ArrowUpIcon, HardDrivesIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { mbpsValue } from "../utils/index.ts";

import type { ReactNode } from "react";

type ThroughputStatsProps = {
	downloadBps: number;
	peakBps: number;
	uploadBps: number;
	diskFreeGb: number | null;
	diskLabel: string | null;
};

/**
 * The four numbers beside the river: current, peak, sharing and free space.
 *
 * @example
 * ```tsx
 * <ThroughputStats downloadBps={0} peakBps={0} uploadBps={0} diskFreeGb={412} diskLabel="~/Anime" />
 * ```
 */
export default function ThroughputStats({ downloadBps, peakBps, uploadBps, diskFreeGb, diskLabel }: ThroughputStatsProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<dl className="grid grid-cols-2 content-start gap-x-8 gap-y-3 @min-[40rem]:grid-cols-4 @min-[58rem]:grid-cols-[auto_auto] @min-[58rem]:pt-4">
			<Stat label={t("downloads.hero.current")}>
				<Speed bps={downloadBps} className="font-heading text-[30px] leading-none font-bold" />
			</Stat>
			<Stat label={t("downloads.hero.peak")}>
				<Speed bps={peakBps} className="font-heading text-[22px] leading-none font-bold" />
			</Stat>
			<Stat label={t("downloads.hero.sharingLabel")}>
				<Speed bps={uploadBps} className="text-[16px] font-semibold" />
				<ArrowUpIcon aria-hidden weight="bold" className="size-3 self-center" />
			</Stat>
			<Stat label={t("downloads.hero.diskFree")}>
				<HardDrivesIcon aria-hidden className="size-3.5 shrink-0 self-center text-foreground/75" />
				<span className="shrink-0 text-[16px] font-semibold tabular-nums">{diskFreeGb === null ? "—" : `${diskFreeGb.toFixed(0)} GB`}</span>
				{diskFreeGb !== null && diskLabel !== null && (
					<span title={diskLabel} className="min-w-0 truncate font-mono text-[11px] text-foreground/75">
						{diskLabel}
					</span>
				)}
			</Stat>
		</dl>
	);
}

function Stat({ label, children }: { label: string; children: ReactNode }): ReactNode {
	return (
		<div className="min-w-0">
			<dt className="text-[13px] text-foreground/75">{label}</dt>
			<dd className="m-0 mt-1 flex h-8 items-baseline gap-1.5">{children}</dd>
		</div>
	);
}

function Speed({ bps, className }: { bps: number; className: string }): ReactNode {
	return (
		<>
			<span className={cn("tabular-nums", className)}>{mbpsValue(bps)}</span>
			<span className="text-[12.5px] text-foreground/75">MB/s</span>
		</>
	);
}
