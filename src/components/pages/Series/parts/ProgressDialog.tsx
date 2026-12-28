import { changeOf, draftOf, withCount, withStatus, wrongDates, type ProgressDraft } from "../utils/progress.ts";
import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { MOST_UNITS } from "@/components/pages/Library/parts/editor/DoneField.tsx";
import { FIELD_CLASS, FOCUS_RING } from "@/utils/consts/classes.ts";
import NumberStepper from "@/components/ui/settings/NumberStepper.tsx";
import StarScore from "@/components/pages/Library/parts/StarScore.tsx";
import { GLYPHS } from "@/components/pages/Library/parts/StatusPicks.tsx";
import { dayOf } from "@/components/pages/Library/utils/days.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { BookOpenIcon } from "@phosphor-icons/react";
import { useId, useState, type ReactNode } from "react";
import SeriesCover from "./SeriesCover.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ListStatus } from "@/api/Library/index.ts";

const STATUSES: ReadonlyArray<ListStatus> = ["current", "completed", "planning", "paused", "dropped", "repeating"];
const LABEL = "text-[13.5px] font-semibold";
const SMALL = cn(
	FOCUS_RING,
	"h-9 shrink-0 rounded-full border border-border px-3.5 text-[13px] font-medium transition-colors hover:bg-foreground/5 disabled:opacity-40",
);

function Fields({ page, onClose }: { page: SeriesPageModel; onClose: () => void }): ReactNode {
	const { item, detail, done, total, units, edits, saveProgress } = page;
	const { mode, series, counted } = detail;

	// State
	const [draft, setDraft] = useState<ProgressDraft>(() => draftOf(item, done));
	/** The shelf followed the count by itself, and that is said. */
	const [moved, setMoved] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const id = useId();

	// Constants
	const length = { total, ended: series.status === "FINISHED" };
	const kind = counted === "special" ? "episode" : counted;
	const counts = t(`library.editor.done.${kind}`);
	const most = Math.max(done, total ?? MOST_UNITS, mode === "anime" ? units.length : 0);
	const wrong = wrongDates(draft);

	// Functions
	function onCount(count: number): void {
		const next = withCount(draft, count, length);
		setMoved(next.status !== draft.status && draft.status !== null);
		setDraft(next);
	}

	function onStatus(status: ListStatus): void {
		setMoved(false);
		setDraft(withStatus(draft, status, length));
	}

	function onSave(): void {
		if (wrong) return;
		onClose();
		const same = draftOf(item, done);
		if (item !== null && Object.entries(same).every(([name, value]) => draft[name as keyof ProgressDraft] === value)) return;
		saveProgress({ done: draft.done, ...changeOf(draft, item) });
	}

	function renderDate(which: "started" | "finished"): ReactNode {
		return (
			<div className="min-w-0 flex-1 basis-52">
				<label htmlFor={`${id}-${which}`} className={cn(LABEL, "mb-1.5 block")}>
					{t(`library.editor.${which === "started" ? "startedAt" : "completedAt"}`)}
				</label>
				<div className="flex items-center gap-2">
					<input
						type="date"
						min="1970-01-01"
						value={draft[which]}
						id={`${id}-${which}`}
						max={dayOf(Date.now())}
						aria-invalid={wrong !== null}
						aria-describedby={wrong ? `${id}-wrong` : undefined}
						onChange={(event): void => setDraft({ ...draft, [which]: event.target.value })}
						className={cn(FIELD_CLASS, "h-10 min-w-0 flex-1 text-[13.5px] tabular-nums scheme-light dark:scheme-dark", wrong && "border-destructive")}
					/>
					<button
						type="button"
						disabled={draft[which] === dayOf(Date.now())}
						onClick={(): void => setDraft({ ...draft, [which]: dayOf(Date.now()) })}
						className={SMALL}
					>
						{t("series.progress.today")}
					</button>
				</div>
			</div>
		);
	}

	return (
		<form
			className="flex min-h-0 flex-1 flex-col"
			onSubmit={(event): void => {
				event.preventDefault();
				onSave();
			}}
		>
			<div data-progress-fields className="-mx-2 mt-5 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-2 pb-5">
				<fieldset className="m-0 min-w-0 border-0 p-0">
					<legend className={cn(LABEL, "mb-1.5")}>{t("library.editor.status")}</legend>
					<div className="grid grid-cols-3 gap-1.5 max-sm:grid-cols-2">
						{STATUSES.map((choice) => {
							const on = choice === draft.status;
							const Glyph = choice === "current" && mode === "manga" ? BookOpenIcon : GLYPHS[choice];
							return (
								<button
									key={choice}
									type="button"
									aria-pressed={on}
									onClick={(): void => onStatus(choice)}
									className={cn(
										FOCUS_RING,
										"flex h-10 min-w-0 items-center justify-center gap-2 rounded-full border px-3 text-[13px] font-medium transition-colors",
										on ? "border-foreground bg-foreground text-background" : "border-border hover:bg-foreground/5",
									)}
								>
									<Glyph aria-hidden weight={on ? "fill" : "bold"} className="size-4 shrink-0" />
									<span className="truncate">{t(`library.status.${choice}`, { mode })}</span>
								</button>
							);
						})}
					</div>
				</fieldset>
				<div>
					<div className="flex flex-wrap items-center justify-between gap-3">
						<p aria-hidden className={LABEL}>
							{counts}
						</p>
						<div className="flex items-center gap-2.5">
							<NumberStepper min={0} step={1} max={most} ariaLabel={counts} value={draft.done} onChange={onCount} />
							{total !== null && (
								<button type="button" disabled={draft.done >= total} onClick={(): void => onCount(total)} className={SMALL}>
									{t("series.progress.all", { count: total })}
								</button>
							)}
						</div>
					</div>
					<p role="status" className="mt-2 text-[13px] text-muted-foreground empty:hidden">
						{moved && draft.status && t("series.progress.moved", { status: t(`library.status.${draft.status}`, { mode }) })}
					</p>
				</div>
				<div className="flex flex-wrap items-center justify-between gap-3">
					<p aria-hidden className={LABEL}>
						{t("library.score.label")}
					</p>
					<div className="flex items-center gap-2.5">
						<StarScore plain title={series.title} score={draft.score} onChange={(score): void => setDraft({ ...draft, score })} className="w-40" />
						{/* Without a score there is no number to show: a zero would be one. */}
						{draft.score !== null && (
							<NumberStepper
								min={0}
								max={10}
								step={0.5}
								value={draft.score}
								ariaLabel={t("library.score.label")}
								onChange={(score): void => setDraft({ ...draft, score })}
							/>
						)}
					</div>
				</div>
				<div>
					<div className="flex flex-wrap gap-x-4 gap-y-3">
						{renderDate("started")}
						{renderDate("finished")}
					</div>
					{wrong && (
						<p id={`${id}-wrong`} role="alert" className="mt-2 text-[13px] text-destructive">
							{t(wrong === "future" ? "series.progress.future" : "library.editor.backwards")}
						</p>
					)}
				</div>
			</div>
			<Footer className="flex-row flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-4">
				{item ? (
					<button
						type="button"
						onClick={(): void => {
							onClose();
							edits.open(item.seriesId);
						}}
						className={cn(FOCUS_RING, "rounded-md text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline")}
					>
						{t("series.progress.more")}
					</button>
				) : (
					<span />
				)}
				<span className="flex items-center gap-2">
					<Close
						render={
							<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
								{t("series.cancel")}
							</Button>
						}
					/>
					<Button type="submit" disabled={wrong !== null} className="h-9 rounded-full px-5 text-[13px]">
						{t("series.progress.save")}
					</Button>
				</span>
			</Footer>
		</form>
	);
}

/**
 * *Edit progress*: the shelf, the count, your score and the two dates in one window, saved together. What follows by itself is shown before it is
 * saved: the last one finishes the series, one fewer opens it again.
 *
 * @example
 * ```tsx
 * <ProgressDialog page={page} open={tracking} onClose={() => setTracking(false)} />
 * ```
 */
export default function ProgressDialog({ page, open, onClose }: { page: SeriesPageModel; open: boolean; onClose: () => void }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { series } = page.detail;

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onClose();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="lg"
				open={open}
				dismissible
				backdrop="blur"
				position="center"
				onOpenChange={onOpenChange}
				className="flex max-h-[min(720px,88dvh)] flex-col"
			>
				<Header className="shrink-0">
					<div className="flex items-center gap-4">
						<SeriesCover series={series} className="aspect-2/3 w-13 shrink-0 rounded-[9px] shadow-none" />
						<div className="min-w-0">
							<Title className="font-heading text-[22px] leading-tight font-bold tracking-tight">{t("series.progress.edit")}</Title>
							<Description className="mt-1 line-clamp-2 text-[14px] text-muted-foreground">{series.title}</Description>
						</div>
					</div>
				</Header>
				{open && <Fields page={page} onClose={onClose} />}
			</Content>
		</Dialog>
	);
}
