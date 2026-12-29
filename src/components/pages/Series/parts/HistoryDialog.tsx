import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { seriesHistoryOptions } from "@/api/Library/index.ts";
import { historyRuns, seenText } from "../utils/history.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { useMemo, type ReactNode } from "react";
import { EYEBROW } from "./card.ts";

import type { HistoryRun } from "../utils/history.ts";
import type { Mode } from "@/types/common.ts";

type HistoryDialogProps = { mode: Mode; seriesId: number; title: string; open: boolean; onOpenChange: (open: boolean) => void };

function HistoryBody({ mode, seriesId }: { mode: Mode; seriesId: number }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();
	const { data, error } = useQuery({ ...seriesHistoryOptions(mode, seriesId), enabled: isTauriRuntime() });

	// Memoized Constants
	const runs = useMemo(() => (data ? historyRuns(data) : []), [data]);

	// Functions
	function day(at: number): string {
		return intl.formatDate(at, { day: "numeric", month: "short", year: "numeric" });
	}

	function span({ startedAt, finishedAt, going, days }: HistoryRun): string {
		const from = startedAt ?? days[days.length - 1]?.at ?? null;
		const to = finishedAt ?? days[0]?.at ?? null;
		if (from === null) return "";
		if (going || to === null) return t("series.history.since", { date: day(from) });
		return day(from) === day(to) ? day(from) : `${day(from)} – ${day(to)}`;
	}

	if (error) return <FormError>{ipcMessage(error, t("undo.failed"))}</FormError>;
	if (data && runs.length === 0) return <p className="py-4 text-[14px] text-muted-foreground">{t("series.history.empty", { mode })}</p>;
	return (
		<>
			{runs.map((run) => (
				<section key={run.time} data-history-run={run.time} className="mb-6 last:mb-0">
					<div className="flex items-baseline justify-between gap-3">
						<h3 className={EYEBROW}>{t("series.history.time", { n: run.time })}</h3>
						<p className="text-[12.5px] text-muted-foreground tabular-nums">{span(run)}</p>
					</div>
					{run.days.length === 0 && <p className="mt-2 text-[13.5px] text-muted-foreground">{t("series.history.nothingYet", { mode })}</p>}
					<ol className="m-0 mt-1 list-none p-0">
						{run.days.map(({ key, at, marked, seen }) => (
							<li
								key={key}
								className="flex items-baseline gap-4 border-b border-border/40 py-2 [contain-intrinsic-size:auto_2.25rem] [content-visibility:auto] last:border-b-0"
							>
								<time dateTime={new Date(at).toISOString()} className="w-28 shrink-0 text-[13px] text-muted-foreground tabular-nums">
									{day(at)}
								</time>
								<span className="min-w-0 text-[14px] font-medium text-pretty tabular-nums">
									{seenText(seen, t)}
									{marked && <span className="ml-2 text-[12.5px] font-normal text-muted-foreground">{t("series.history.marked")}</span>}
								</span>
							</li>
						))}
					</ol>
				</section>
			))}
		</>
	);
}

/**
 * *When you watched it* (D-93): every episode or chapter with its day, apart for each time through the series.
 *
 * @example
 * ```tsx
 * <HistoryDialog mode="anime" seriesId={7} title="Frieren" open={open} onOpenChange={setOpen} />
 * ```
 */
export default function HistoryDialog({ mode, seriesId, title, open, onOpenChange }: HistoryDialogProps): ReactNode {
	// Hooks
	const { t } = useIntl();

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				open={open}
				dismissible
				size="default"
				backdrop="blur"
				position="center"
				onOpenChange={onOpenChange}
				className="flex max-h-[min(720px,88dvh)] flex-col"
			>
				<Header className="shrink-0 gap-0 pb-4">
					<Title className="font-heading text-[22px] leading-tight font-bold tracking-tight">{t("series.history.title", { mode })}</Title>
					<Description className="mt-1.5 truncate text-[14px] text-muted-foreground">{title}</Description>
				</Header>
				<div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2">{open && <HistoryBody mode={mode} seriesId={seriesId} />}</div>
				<Footer className="shrink-0 items-center justify-end pt-4">
					<Close
						render={
							<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
								{t("dialog.close")}
							</Button>
						}
					/>
				</Footer>
			</Content>
		</Dialog>
	);
}
