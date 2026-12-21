import { ArrowDownIcon, ArrowUpIcon, ShieldWarningIcon } from "@phosphor-icons/react";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import useThroughput from "../utils/useThroughput.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { limitLabel } from "../utils/limits.ts";
import { mbpsValue } from "../utils/index.ts";
import HeroActions from "./HeroActions.tsx";
import PowerLine from "./PowerLine.tsx";

import type { ReactNode } from "react";

type DownloadsBarProps = {
	quarantineCount: number;
	onOpenSettings: () => void;
};

type SpeedProps = { direction: "down" | "up"; bps: number; limitKbps?: number | null };

/** One direction: the speed now in MB/s, as the hero and the limits count it, and the limit when there is one. */
function Speed({ direction, bps, limitKbps = null }: SpeedProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const Icon = direction === "down" ? ArrowDownIcon : ArrowUpIcon;

	return (
		<span className="inline-flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
			<Icon aria-hidden weight="bold" className="size-3.5 self-center text-muted-foreground" />
			<span className="sr-only">{t(direction === "down" ? "downloads.bar.down" : "downloads.bar.up")}</span>
			<span className="text-[14px] font-semibold">{t("downloads.controls.mbps", { n: mbpsValue(bps) })}</span>
			{limitKbps !== null && limitKbps > 0 && (
				<span className="text-[12px] text-muted-foreground">
					{t("downloads.bar.max", { speed: t("downloads.controls.mbps", { n: limitLabel(limitKbps) }) })}
				</span>
			)}
		</span>
	);
}

/**
 * The hero in one line, for small windows (download-controls §2): both speeds, the sentence on what decides the speed, Pause all, and the
 * button to the settings sheet, which holds the speed controls here.
 *
 * The quarantine count is the shield and the number; the sentence is its tooltip and what a screen reader says.
 *
 * Trap: it re-renders every second (`useThroughput`), like the hero it stands in for. Only the upload speed says its limit: the sentence
 * ({@link PowerLine}) already names the download limit, or the rule that overrides it.
 *
 * @example
 * ```tsx
 * <DownloadsBar quarantineCount={0} onOpenSettings={() => setSettingsOpen(true)} />
 * ```
 */
export default function DownloadsBar({ quarantineCount, onOpenSettings }: DownloadsBarProps): ReactNode {
	// Hooks
	const t = useT();
	const { downloadBps, uploadBps } = useThroughput();
	const { value: downloads } = useSettingsSlice("downloads");

	return (
		<section
			aria-label={t("downloads.hero.eyebrow")}
			className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-2xl border border-border/70 bg-card/70 px-4 py-2.5"
		>
			{/* `contents`: the speeds, the sentence and the buttons share one wrapping row, so a narrow window takes two lines, not three. */}
			<div className="contents">
				<Speed direction="down" bps={downloadBps} />
				<Speed direction="up" bps={uploadBps} limitKbps={downloads.limitUpKbps} />
				<PowerLine />
				{quarantineCount > 0 && (
					<span
						title={t("downloads.hero.quarantine", { count: quarantineCount })}
						className="inline-flex items-center gap-1 text-[13px] font-semibold text-amber-800 tabular-nums dark:text-amber-300"
					>
						<ShieldWarningIcon aria-hidden weight="fill" className="size-4" />
						<span aria-hidden>{quarantineCount}</span>
						<span className="sr-only">{t("downloads.hero.quarantine", { count: quarantineCount })}</span>
					</span>
				)}
			</div>
			<HeroActions compact className="ml-auto" onOpenSettings={onOpenSettings} />
		</section>
	);
}
