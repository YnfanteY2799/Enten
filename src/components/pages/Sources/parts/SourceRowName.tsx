import { READING_TONE, SOURCE_TYPE_LABEL, languageName, languagePill } from "../utils/index.ts";
import { cn, sourceMonogram } from "@/utils/functions/helpers.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import Chip from "@/components/ui/Chip.tsx";
import SourceSeal from "./SourceSeal.tsx";

import type { RowReading } from "../utils/rowReading.ts";
import type { Source } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

type SourceRowNameProps = {
	source: Source;
	reading: RowReading;
	onOpen: () => void;
};

/** How it is doing, why when it is not answering, and its answer time while the list is too narrow for that column. */
function StatusLine({ reading }: { reading: RowReading }): ReactNode {
	// Constants
	const { tone, resting, status, error, rawError, answer, needsKey } = reading;
	const failing = tone === "failing";
	const statusTone = needsKey ? "slow" : tone;

	return (
		<span className="mt-1 flex min-w-0 items-center text-[14px] leading-snug text-foreground/75">
			<span className="truncate">
				<span className={cn((failing || statusTone === "slow") && cn("font-medium", READING_TONE[statusTone]))}>{status}</span>
				{error && (
					// On hover the row shows the raw text the plain words came from.
					<span title={rawError} className="text-foreground/65">
						{" · "}
						{error}
					</span>
				)}
				<span className={cn("@3xl:hidden", (failing || resting || needsKey) && "hidden")}>
					{" · "}
					<span className={cn("tabular-nums", READING_TONE[tone])}>{answer}</span>
				</span>
			</span>
		</span>
	);
}

/**
 * The part of a source's row that opens its sheet: its tile, name, kind and language, and how it is doing.
 *
 * @example
 * ```tsx
 * <SourceRowName source={source} reading={rowReading(source, health, null, t)} onOpen={open} />
 * ```
 */
export default function SourceRowName({ source, reading, onOpen }: SourceRowNameProps): ReactNode {
	// Hooks
	const t = useT();
	const { locale } = useIntl();

	return (
		<button
			type="button"
			data-row-open
			data-source-id={source.id}
			onClick={onOpen}
			className="group/open flex min-w-0 items-center gap-3.5 rounded-xl text-left outline-offset-4 focus-visible:outline-none"
		>
			<SourceSeal id={source.id} label={sourceMonogram(source.name)} tone={reading.tone} answered={reading.answered} />
			<span className="min-w-0 flex-1">
				<span className="flex min-w-0 items-center gap-2">
					<span
						className={cn(
							"truncate font-heading text-[18px] leading-tight font-semibold group-hover/open:text-primary",
							reading.resting ? "text-foreground/70" : "text-foreground",
						)}
					>
						{source.name}
					</span>
					<Chip tone="outline" className="shrink-0 whitespace-nowrap">
						{SOURCE_TYPE_LABEL[source.type]}
						{source.lang && (
							<span title={languageName(source.lang, locale) ?? t("sources.lang.multi")} data-test="row-lang">
								{" · "}
								{languagePill(source.lang) ?? t("sources.lang.multiShort")}
							</span>
						)}
					</Chip>
					{source.unsigned && <Chip tone="warning">{t("setup.sources.unsigned")}</Chip>}
				</span>
				<StatusLine reading={reading} />
			</span>
		</button>
	);
}
