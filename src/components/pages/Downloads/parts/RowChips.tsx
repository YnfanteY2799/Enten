import { ArrowDownIcon, ArrowUpIcon, GaugeIcon, LightningIcon, PlayIcon, type Icon } from "@phosphor-icons/react";
import SafetyBadgeChip from "@/components/ui/safety/SafetyBadgeChip.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { limitLabel } from "../utils/limits.ts";
import Chip from "@/components/ui/Chip.tsx";

import type { SafetyBadge } from "@/types/common.ts";
import type { Torrent } from "@/api/Torrents/index.ts";
import type { ReactNode } from "react";

type RowChipsProps = {
	torrent: Torrent;
	badge: SafetyBadge;
	/** First of the line. */
	upNext: boolean;
	/** Its video can begin now (F166). `null`: it cannot. */
	onWatch: (() => void) | null;
};

function IconChip({ icon: Glyph, className, children }: { icon: Icon; className?: string; children: ReactNode }): ReactNode {
	return (
		<Chip tone={className === undefined ? "outline" : undefined} className={cn("inline-flex items-center gap-1 whitespace-nowrap", className)}>
			<Glyph aria-hidden weight="fill" className="size-3" />
			{children}
		</Chip>
	);
}

/**
 * What is special about one download: that it can be watched already, boosted, its priority, its own speed limit, and what the Safety Check said.
 *
 * @example
 * ```tsx
 * <RowChips torrent={row} badge="clean" upNext={false} onWatch={null} />
 * ```
 */
export default function RowChips({ torrent, badge, upNext, onWatch }: RowChipsProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { priority, limitKbps } = torrent.options;

	return (
		<>
			{onWatch && (
				<button
					type="button"
					data-watchable
					onClick={onWatch}
					className="relative z-10 inline-flex min-h-6 items-center gap-1 rounded-full bg-emerald-600/14 px-2.5 text-[12px] font-semibold whitespace-nowrap text-emerald-800 transition-colors hover:bg-emerald-600/24 dark:text-emerald-300"
				>
					<PlayIcon aria-hidden weight="fill" className="size-3" />
					{t("downloads.row.watchable")}
				</button>
			)}
			{torrent.boosted && (
				<IconChip icon={LightningIcon} className="bg-primary/12 text-primary">
					{t("downloads.chip.boosted")}
				</IconChip>
			)}
			{upNext && !torrent.boosted && (
				<Chip tone="outline" className="inline-flex items-center gap-1.5 whitespace-nowrap">
					<span aria-hidden className="size-1.5 rounded-full bg-primary" />
					{t("downloads.row.upNext")}
				</Chip>
			)}
			{priority === "high" && <IconChip icon={ArrowUpIcon}>{t("downloads.chip.high")}</IconChip>}
			{priority === "low" && <IconChip icon={ArrowDownIcon}>{t("downloads.chip.low")}</IconChip>}
			{limitKbps !== null && <IconChip icon={GaugeIcon}>{t("downloads.chip.limit", { n: limitLabel(limitKbps) })}</IconChip>}
			{badge !== "unchecked" && <SafetyBadgeChip badge={badge} />}
		</>
	);
}
