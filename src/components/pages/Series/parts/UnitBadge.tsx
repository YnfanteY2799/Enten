import { CalendarBlankIcon, CheckIcon, DownloadSimpleIcon, HardDriveIcon, PlayIcon } from "@phosphor-icons/react";
import useUnitFraction from "../utils/useUnitFraction.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { whenText } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { Unit } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type UnitBadgeProps = {
	unit: Unit;
	mode: Mode;
	/** Over artwork it needs a ground of its own. */
	onArt?: boolean;
};

/**
 * Where an episode or chapter stands, in a word: watched, going on, here, on its way, or its date. Nothing when it is only missing.
 *
 * @example
 * ```tsx
 * <UnitBadge unit={unit} mode="anime" onArt />
 * ```
 */
export default function UnitBadge({ unit, mode, onArt = false }: UnitBadgeProps): ReactNode {
	// Hooks
	const words = useIntl();
	const fraction = useUnitFraction(unit.download);

	// Constants
	const { t } = words;
	const base = cn(
		"inline-flex h-6 items-center gap-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap tabular-nums",
		onArt ? "px-2.5" : "text-foreground/75",
	);
	const dark = onArt && "bg-black/70 text-white";
	const icon = "size-3 shrink-0";

	switch (unit.state) {
		case "watched":
			return (
				<span className={cn(base, dark)}>
					<CheckIcon aria-hidden weight="bold" className={icon} />
					{t("series.state.watched", { mode })}
				</span>
			);
		case "in_progress":
			return (
				<span className={cn(base, onArt ? "bg-primary text-primary-foreground" : "text-primary")}>
					<PlayIcon aria-hidden weight="fill" className={icon} />
					{t("series.state.in_progress", { mode })}
				</span>
			);
		case "on_disk":
			return (
				<span className={cn(base, dark)}>
					<HardDriveIcon aria-hidden weight="bold" className={icon} />
					{t("series.state.on_disk")}
				</span>
			);
		case "downloading":
			return (
				<span className={cn(base, onArt ? "bg-primary text-primary-foreground" : "text-primary")}>
					<DownloadSimpleIcon aria-hidden weight="bold" className={icon} />
					<span className="sr-only">{t("series.state.downloading")}</span>
					{Math.round(fraction * 100)}%
				</span>
			);
		case "upcoming":
			return (
				<span className={cn(base, dark)}>
					<CalendarBlankIcon aria-hidden weight="bold" className={icon} />
					{unit.airedAt === null ? t("series.state.upcoming") : whenText(unit.airedAt, words)}
				</span>
			);
		default:
			return null;
	}
}
