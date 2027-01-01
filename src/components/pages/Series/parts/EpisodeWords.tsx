import { EyeSlashIcon, WarningIcon } from "@phosphor-icons/react";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { unitFacts } from "../utils/words.ts";
import MarkTag from "./marks/MarkTag.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { Fresh } from "../utils/unitFresh.ts";
import type { Unit } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type EpisodeWordsProps = {
	page: SeriesPageModel;
	unit: Unit;
	/** Its name by its number. */
	label: string;
	/** Its title would give something away. */
	veiled: boolean;
	fresh: Fresh | undefined;
};

/**
 * What is under the picture of an episode card: its title, what is wrong with its file, and its facts.
 *
 * @example
 * ```tsx
 * <EpisodeWords page={page} unit={unit} label={label} veiled={false} fresh={undefined} />
 * ```
 */
export default function EpisodeWords({ page, unit, label, veiled, fresh }: EpisodeWordsProps): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const { t } = words;
	const { file, marker } = unit;
	const title = page.titleOf(unit);
	const facts = unitFacts(unit, words, fresh);

	return (
		<>
			{title && (
				<span title={title} className="mt-2 block truncate px-0.5 text-[14px] font-semibold">
					{title}
				</span>
			)}
			{veiled && (
				<span className="mt-2 flex items-center gap-1.5 px-0.5 text-[14px] font-semibold text-muted-foreground">
					<EyeSlashIcon aria-hidden className="size-4 shrink-0" />
					<span className="truncate">{label}</span>
					<span className="sr-only">{t("series.shield.hidden")}</span>
				</span>
			)}
			{file?.problem && !file.missing && (
				<span className="mt-1 flex items-center gap-1.5 px-0.5 text-[12.5px] font-medium text-amber-700 dark:text-amber-300">
					<WarningIcon aria-hidden weight="fill" className="size-3.5 shrink-0" />
					<span className="truncate">{t(`library.health.${file.problem}`)}</span>
				</span>
			)}
			{(facts || marker) && (
				<span className={cn("flex items-center gap-2 px-0.5 text-[12.5px] text-muted-foreground tabular-nums", title || veiled ? "mt-0.5" : "mt-2")}>
					{marker && <MarkTag marker={marker} />}
					<span className="truncate">{facts}</span>
				</span>
			)}
		</>
	);
}
