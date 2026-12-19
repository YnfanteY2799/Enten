import InkHero, { InkAccent } from "@/components/ui/cards/ink/index.tsx";
import { useSpeedHistory } from "../utils/useSpeedHistory.ts";
import DownloadsControls from "./DownloadsControls.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { formatSpeedMbps } from "../utils/index.ts";
import SpeedBrush from "./SpeedBrush.tsx";

import type { ReactNode } from "react";

type DownloadsHeroProps = {
	uploadBps: number;
	downloadBps: number;
	activeCount: number;
	scanningCount: number;
	scheduleAccent: string;
	diskFreeGb: number | null;
	folderLabel: string | null;
	onOpenSettings: () => void;
};

/**
 * RC-12 Downloads hero: prose river on the left, “the last minute” card on the right.
 *
 * Trap: schedule accent is prose from bandwidth prefs until F29’s weekly grid can compute a real window.
 *
 * @example
 * ```tsx
 * <DownloadsHero downloadBps={0} uploadBps={900_000} activeCount={0} … />
 * ```
 */
export default function DownloadsHero(props: DownloadsHeroProps): ReactNode {
	// Props
	const { downloadBps, uploadBps, activeCount, scanningCount, diskFreeGb, folderLabel, scheduleAccent, onOpenSettings } = props;

	// Hooks
	const samples = useSpeedHistory(downloadBps);
	const t = useT();

	// Constants
	const resting = activeCount === 0;
	const titleLead = resting ? t("downloads.hero.title.resting") : t("downloads.hero.title.arriving", { count: activeCount });
	const titleAccent = resting ? scheduleAccent : t("downloads.hero.title.live");
	const bodyParts: Array<string> = [t("downloads.hero.sharing", { upload: formatSpeedMbps(uploadBps) })];
	if (diskFreeGb !== null) {
		bodyParts.push(
			folderLabel
				? t("downloads.hero.freeIn", { free: diskFreeGb.toFixed(0), folder: folderLabel })
				: t("downloads.hero.free", { free: diskFreeGb.toFixed(0) }),
		);
	}
	if (scanningCount > 0) bodyParts.push(t("downloads.hero.quarantine", { count: scanningCount }));
	const body = bodyParts.join(" ");

	return (
		<InkHero
			glyph="流"
			scene="calm"
			eyebrow={t("downloads.hero.eyebrow")}
			title={
				<>
					{titleLead} <InkAccent>{titleAccent}</InkAccent>
				</>
			}
			descriptionOnMobile
			className="mb-5 max-md:mb-4 [&_h2]:mt-2 [&_h2]:text-[32px] [&_h2]:leading-tight max-md:[&_h2]:text-[24px] [&_section]:rounded-2xl [&_section]:p-5 max-md:[&_section]:p-4 [&_section>div.grid]:gap-5"
			aside={
				<div className="flex w-full min-w-[14rem] flex-col gap-1.5 rounded-xl border border-border/70 bg-card/80 py-2.5 shadow-sm">
					<div className="flex items-baseline justify-between gap-3 px-3">
						<p className="text-[10px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">{t("downloads.hero.speedLabel")}</p>
						<p className="font-heading text-[28px] leading-none font-bold tracking-tight tabular-nums sm:text-[30px]">{formatSpeedMbps(downloadBps)}</p>
					</div>
					<div className="w-full min-w-0 px-3">
						<SpeedBrush samples={samples} />
					</div>
					<div className="px-3">
						<DownloadsControls onOpenSettings={onOpenSettings} />
					</div>
				</div>
			}
		>
			{body}
		</InkHero>
	);
}
