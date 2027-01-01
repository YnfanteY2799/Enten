import { failWords, latencyText, READING_TONE, sentenceStart, sourceTone } from "../utils/index.ts";
import { cn, formatSizeBytes, sourceMonogram, withKeys } from "@/utils/functions/helpers.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { CaretDownIcon } from "@phosphor-icons/react";
import { useId, useState, type ReactNode } from "react";
import SourceSeal from "./SourceSeal.tsx";

import type { TrySearchItem } from "@/api/Sources/index.ts";
import type { AskedRow } from "../utils/askAll.ts";

type AskAllRowProps = {
	row: AskedRow;
	/** The most releases any source found: the length the bars are drawn against. */
	most: number;
	onOpen: () => void;
};

/** Resolutions said at most; the first is the highest. */
const MAX_RESOLUTIONS = 3;

/** A release here has no ID, and a source may list one name twice. */
function contentOf({ name, sizeBytes }: TrySearchItem): string {
	return JSON.stringify([name, sizeBytes]);
}

/** What the source said: nothing yet, why it failed, or how many releases it has. */
function AnswerFacts({ row, most }: Pick<AskAllRowProps, "row" | "most">): ReactNode {
	// Hooks
	const t = useT();
	const { locale } = useIntl();

	// Constants
	const { result, onlyHere } = row;

	if (result === null) {
		return (
			<span className="block h-2 w-full rounded-full bg-foreground/8 motion-safe:animate-pulse">
				<span className="sr-only">{t("sources.ask.asking")}</span>
			</span>
		);
	}
	if (!result.ok) {
		return (
			<p title={result.error ?? undefined} className={cn("m-0 truncate text-[14px]", READING_TONE.failing)}>
				{sentenceStart(failWords(result.reason, result.error, t) ?? t("sources.sheet.try.error"), locale)}
			</p>
		);
	}

	const { total } = result;
	return (
		<>
			{total > 0 && (
				<span aria-hidden className="flex h-2 overflow-hidden rounded-full bg-primary/30" style={{ width: `${Math.max(2, (total / most) * 100)}%` }}>
					<span className="bg-primary" style={{ width: `${(onlyHere / total) * 100}%` }} />
				</span>
			)}
			<p className={cn("m-0 text-[14px] leading-snug text-foreground/80 tabular-nums", total > 0 && "mt-1.5")}>
				<span className="font-medium text-foreground">{t("sources.ask.found", { count: total })}</span>
				{onlyHere > 0 && ` · ${t("sources.ask.onlyHere", { count: onlyHere })}`}
				{result.newestOnly && <span className="text-foreground/65">{` · ${t("sources.ask.newestOnly")}`}</span>}
			</p>
		</>
	);
}

/** The first names it found. */
function AnswerNames({ id, result }: { id: string; result: NonNullable<AskedRow["result"]> }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const more = result.total - result.items.length;

	return (
		<ul id={id} className="m-0 mt-3 list-none space-y-1.5 rounded-xl bg-foreground/[0.035] px-4 py-3 @min-[48rem]:ms-13">
			{withKeys(result.items, contentOf).map(({ item, key }) => (
				<li key={key} className="flex min-w-0 items-baseline gap-3 text-[13.5px]">
					<span title={item.name} className="min-w-0 flex-1 truncate text-foreground/90">
						{item.name}
					</span>
					<span className="shrink-0 text-foreground/65 tabular-nums">
						{[item.quality, item.sizeBytes === null ? "" : formatSizeBytes(item.sizeBytes)].filter(Boolean).join(" · ")}
					</span>
				</li>
			))}
			{more > 0 && <li className="text-[13px] text-foreground/65">{t("sources.sheet.try.more", { n: more })}</li>}
		</ul>
	);
}

/**
 * One source's answer to *Ask them all*: how many releases it has as a bar (the solid part is what only it has), the sharpest qualities, its
 * time, and the first names one fold away.
 *
 * @example
 * ```tsx
 * <AskAllRow row={row} most={75} onOpen={openSheet} />
 * ```
 */
export default function AskAllRow({ row, most, onOpen }: AskAllRowProps): ReactNode {
	// State
	const [open, setOpen] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const listId = useId();

	// Constants
	const { source, result } = row;
	const total = result?.ok ? result.total : 0;
	const failed = result !== null && !result.ok;
	const facts = result?.ok ? [result.resolutions.slice(0, MAX_RESOLUTIONS).join(" · "), latencyText(result.ms, t)].filter(Boolean) : [];

	return (
		<>
			<div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-2 @min-[48rem]:grid-cols-[auto_minmax(9rem,1fr)_minmax(0,2.2fr)_auto] @min-[48rem]:gap-x-5">
				<SourceSeal id={source.id} size="sm" label={sourceMonogram(source.name)} tone={failed ? "failing" : sourceTone(source)} answered={null} />
				<div className="min-w-0">
					<button
						type="button"
						onClick={onOpen}
						className="block max-w-full truncate rounded-sm text-start text-[15.5px] leading-snug font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline"
					>
						{source.name}
					</button>
					<p className="m-0 truncate text-[13px] leading-snug text-foreground/70 tabular-nums">
						{facts.length > 0 ? facts.join(" · ") : !source.enabled && t("sources.lanes.reading.resting")}
					</p>
				</div>

				<div className="col-span-3 row-start-2 min-w-0 @min-[48rem]:col-span-1 @min-[48rem]:row-start-auto">
					<AnswerFacts row={row} most={most} />
				</div>

				<div className="col-start-3 row-start-1 size-9 @min-[48rem]:col-start-4">
					{total > 0 && (
						<button
							type="button"
							aria-expanded={open}
							aria-controls={listId}
							aria-label={t("sources.ask.names", { name: source.name })}
							title={t("sources.ask.names", { name: source.name })}
							onClick={(): void => setOpen(!open)}
							className="grid size-9 place-items-center rounded-full text-foreground/70 ring-1 ring-border/70 transition-colors hover:text-foreground hover:ring-border"
						>
							<CaretDownIcon aria-hidden weight="bold" className={cn("size-3.5 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
						</button>
					)}
				</div>
			</div>

			{open && result?.ok && <AnswerNames id={listId} result={result} />}
		</>
	);
}
