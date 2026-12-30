import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";

import type { Backup } from "@/api/Backup/index.ts";
import type { ReactNode } from "react";

const LINK = cn(FOCUS_RING, "rounded text-[13px] font-medium underline-offset-4 hover:underline");

/**
 * One backup Enten made: when and why, what is in it, and the way back to it. `elsewhere`: say on which computer, because there are more.
 *
 * @example
 * ```tsx
 * <BackupLine backup={backup} elsewhere={false} onRestore={pick} />
 * ```
 */
export default function BackupLine({ backup, elsewhere, onRestore }: { backup: Backup; elsewhere: boolean; onRestore: () => void }): ReactNode {
	const { path, why, createdAt, bytes, counts, device } = backup;

	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const when = intl.formatDate(createdAt, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

	return (
		<li className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[14px] bg-foreground/4 px-4 py-2.5">
			<div className="min-w-0 flex-1 basis-56">
				<p className="text-[13.5px] font-medium tabular-nums">{when}</p>
				<p className="text-[12.5px] text-muted-foreground tabular-nums">
					{[
						t(`settings.backup.why.${why}`),
						elsewhere && t("settings.backup.device", { device }),
						t("settings.backup.series", { count: counts.series }),
						formatSizeBytes(bytes),
					]
						.filter(Boolean)
						.join(" · ")}
				</p>
			</div>
			<button
				type="button"
				aria-label={t("settings.backup.showLabel", { when })}
				onClick={(): void => void revealFiles(path, t("series.file.gone"))}
				className={cn(LINK, "text-muted-foreground")}
			>
				{t("settings.list.show")}
			</button>
			<button type="button" aria-label={t("settings.backup.goBackLabel", { when })} onClick={onRestore} className={cn(LINK, "text-primary")}>
				{t("settings.backup.goBack")}
			</button>
		</li>
	);
}
