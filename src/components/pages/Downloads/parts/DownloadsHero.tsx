import InkCard from "@/components/ui/cards/ink/InkCard.tsx";
import { ShieldWarningIcon } from "@phosphor-icons/react";
import useThroughput from "../utils/useThroughput.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import DownloadsControls from "./DownloadsControls.tsx";
import useDiskLabel from "../utils/useDiskLabel.ts";
import ThroughputStats from "./ThroughputStats.tsx";
import ScheduleChips from "./ScheduleChips.tsx";
import useHeroStage from "../utils/useHeroStage.ts";
import RiverSky, { type RiverWeather } from "./RiverSky.tsx";
import SpeedRiver from "./SpeedRiver.tsx";
import { useRef } from "react";

import type { InkSky } from "@/components/ui/cards/ink/utils/types.ts";
import type { ReactNode } from "react";

type DownloadsHeroProps = {
	activeCount: number;
	queuedCount: number;
	quarantineCount: number;
	diskFreeGb: number | null;
	/** The mode's library folder. */
	folder: string;
	onOpenSettings: () => void;
};

/** The koi's water starts a little over the resting surface, so a back can break it, and ends in the deep. */
const KOI_WATER = { over: 42, height: 134 };

/**
 * Live throughput as one picture: a dithered sky with the hour's sun or moon, the last minute of speed as the river under it with the koi in it,
 * and the river's deep water, where the controls stand.
 *
 * Trap: it re-renders every second (`useThroughput`), so the speeds live here and not in the page.
 *
 * @example
 * ```tsx
 * <DownloadsHero activeCount={2} queuedCount={1} quarantineCount={0} diskFreeGb={412} folder="C:/Users/me/Anime" onOpenSettings={open} />
 * ```
 */
export default function DownloadsHero({ activeCount, queuedCount, quarantineCount, diskFreeGb, folder, onOpenSettings }: DownloadsHeroProps): ReactNode {
	// Refs
	const weatherRef = useRef<RiverWeather | null>(null);

	// Hooks
	const t = useT();
	const { cardRef, plotRef, stage } = useHeroStage();
	const diskLabel = useDiskLabel(folder);
	const { samples, downloadBps, uploadBps, peers, peakBps } = useThroughput();

	// Constants
	const resting = activeCount === 0 && queuedCount === 0;
	const summary = resting ? t("downloads.hero.resting") : t("downloads.hero.summary", { active: activeCount, queued: queuedCount, peers });

	// Functions
	function renderSky({ sky, dark }: { sky: InkSky; dark: boolean }): ReactNode {
		return stage === null ? null : <RiverSky sky={sky} dark={dark} stage={stage} weatherRef={weatherRef} />;
	}

	return (
		<InkCard
			scene="calm"
			koiCount={2}
			koiPalette="auto"
			renderSky={renderSky}
			className="mb-5 max-md:mb-4"
			pond={stage === null ? undefined : { top: stage.zero - KOI_WATER.over, height: KOI_WATER.height, surface: KOI_WATER.over }}
			cardClassName="rounded-3xl p-0 [--deep-water:color-mix(in_oklab,var(--primary)_13%,var(--card))] dark:[--deep-water:color-mix(in_oklab,var(--primary)_9%,var(--background))]"
		>
			<div ref={cardRef} className="relative">
				<div className="@container px-6 pt-5 pb-4 max-md:px-4">
					<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
						<p className="flex flex-wrap items-baseline gap-x-3 text-[13px] text-foreground/75">
							<span className="text-[15px] font-semibold text-foreground">{t("downloads.hero.eyebrow")}</span>
							<span className="tabular-nums">{summary}</span>
						</p>
						<div className="flex flex-wrap items-center gap-x-5 gap-y-2">
							{quarantineCount > 0 && (
								<span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-amber-800 dark:text-amber-300">
									<ShieldWarningIcon aria-hidden weight="fill" className="size-4" />
									{t("downloads.hero.quarantine", { count: quarantineCount })}
								</span>
							)}
							<ScheduleChips />
						</div>
					</div>
					<div className="grid grid-cols-1 gap-x-12 gap-y-4 @min-[58rem]:grid-cols-[minmax(0,1fr)_auto]">
						<SpeedRiver samples={samples} peakBps={peakBps} downloadBps={downloadBps} stage={stage} plotRef={plotRef} weatherRef={weatherRef} />
						<ThroughputStats downloadBps={downloadBps} peakBps={peakBps} uploadBps={uploadBps} diskFreeGb={diskFreeGb} diskLabel={diskLabel} />
					</div>
				</div>
				<DownloadsControls onOpenSettings={onOpenSettings} />
			</div>
		</InkCard>
	);
}
