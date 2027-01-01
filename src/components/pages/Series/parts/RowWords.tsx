import { EyeSlashIcon, WarningIcon } from "@phosphor-icons/react";
import { unitFacts, unitLabel } from "../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import MarkTag from "./marks/MarkTag.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { Fresh } from "../utils/unitFresh.ts";
import type { Unit } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/**
 * The words of an episode or chapter in a row: what it is called, its facts, what is wrong with its file, and how far you are in it.
 *
 * @example
 * ```tsx
 * <RowWords page={page} unit={unit} fresh={undefined} />
 * ```
 */
export default function RowWords({ page, unit, fresh }: { page: SeriesPageModel; unit: Unit; fresh: Fresh | undefined }): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const { t } = words;
	const { progress, file, marker } = unit;
	const label = unitLabel(unit, t);
	const title = page.titleOf(unit);
	const veiled = unit.title !== null && page.shield.hides("title", page.asSpoiler(unit));
	const facts = [title && label, unitFacts(unit, words, fresh), file?.resolution, file?.group].filter(Boolean).join(" · ");

	return (
		<span className="min-w-0 flex-1">
			<span className={cn("flex items-center gap-1.5 text-[14.5px] font-semibold", veiled && "text-muted-foreground")}>
				{veiled && <EyeSlashIcon aria-hidden className="size-4 shrink-0" />}
				<span className="truncate">{title ?? label}</span>
				{veiled && <span className="sr-only">{t("series.shield.hidden")}</span>}
			</span>
			{(facts || marker) && (
				<span className="mt-0.5 flex items-center gap-2 text-[13px] text-muted-foreground tabular-nums">
					{marker && <MarkTag marker={marker} />}
					<span className="truncate">{facts}</span>
				</span>
			)}
			{file?.problem && !file.missing && (
				<span className="mt-0.5 flex items-center gap-1.5 text-[12.5px] font-medium text-amber-700 dark:text-amber-300">
					<WarningIcon aria-hidden weight="fill" className="size-3.5 shrink-0" />
					<span className="truncate">{t(`library.health.${file.problem}`)}</span>
				</span>
			)}
			{progress && progress.fraction > 0 && !progress.completed && (
				<span aria-hidden className="mt-1.5 block h-0.75 max-w-48 overflow-hidden rounded-full bg-foreground/12">
					<span className="block size-full origin-left bg-primary" style={{ transform: `scaleX(${String(progress.fraction)})` }} />
				</span>
			)}
		</span>
	);
}
