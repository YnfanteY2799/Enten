import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { MARKERS, readSpans, runsOf, spanText, type MarkRun } from "../../utils/marks.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { FIELD_CLASS, FOCUS_RING } from "@/utils/consts/classes.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { XIcon } from "@phosphor-icons/react";
import useMarks from "../../utils/useMarks.ts";
import MarkStrip from "./MarkStrip.tsx";
import MarkTag from "./MarkTag.tsx";

import type { SeriesPageModel } from "../../utils/useSeriesPage.ts";
import type { UnitMarker } from "@/api/Library/index.ts";

function Guide({ page }: { page: SeriesPageModel }): ReactNode {
	const { units } = page;

	// State
	const [kind, setKind] = useState<UnitMarker>("filler");
	const [text, setText] = useState<string>("");
	const [wrong, setWrong] = useState<ReadonlyArray<string>>([]);

	// Hooks
	const t = useT();
	const id = useId();
	const { mark, skips, setSkips } = useMarks(page);

	// Constants
	const marked = runsOf(units).filter((run): run is MarkRun & { marker: UnitMarker } => run.marker !== null);
	const rest = units.filter(({ marker }) => marker === null);

	// Functions
	function onSubmit(event: FormEvent): void {
		event.preventDefault();
		const read = readSpans(text, units);
		mark(read.units, kind);
		setWrong(read.wrong);
		// What was not understood stays, to be put right.
		setText(read.wrong.join(", "));
	}

	return (
		<>
			<form onSubmit={onSubmit} className="mt-4 shrink-0">
				<Segmented<UnitMarker>
					value={kind}
					onValueChange={setKind}
					aria-label={t("series.marks.as")}
					options={MARKERS.map((value) => ({ value, label: t("series.marks.kind", { kind: value }) }))}
				/>
				<div className="mt-3 flex items-center gap-2">
					<label htmlFor={id} className="sr-only">
						{t("series.marks.numbers")}
					</label>
					<input
						id={id}
						type="text"
						value={text}
						autoComplete="off"
						placeholder={t("series.marks.example")}
						aria-invalid={wrong.length > 0 || undefined}
						aria-describedby={wrong.length > 0 ? `${id}-wrong` : undefined}
						className={cn(FIELD_CLASS, "h-9 min-w-0 flex-1 text-[14px] tabular-nums")}
						onChange={({ target }): void => {
							setText(target.value);
							setWrong([]);
						}}
					/>
					<Button type="submit" disabled={text.trim() === ""} className="h-9 shrink-0 rounded-full px-5 text-[13px]">
						{t("series.marks.mark")}
					</Button>
				</div>
				<div id={`${id}-wrong`}>
					<FormError>{wrong.length > 0 ? t("series.marks.wrong", { list: wrong.join(", "), count: wrong.length }) : null}</FormError>
				</div>
			</form>
			<div className="mt-4 shrink-0">
				<MarkStrip units={units} />
			</div>
			<ul aria-label={t("series.marks.list")} className="m-0 mt-3 min-h-20 flex-1 list-none divide-y divide-border/50 overflow-y-auto p-0">
				{marked.length === 0 && <li className="py-4 text-[14px] text-muted-foreground">{t("series.marks.none")}</li>}
				{marked.map((run) => {
					const span = spanText(run);
					return (
						<li key={`${run.marker} ${span}`} className="flex items-center gap-3 py-1.5 text-[14px] tabular-nums">
							<span className="w-20 shrink-0">
								<MarkTag marker={run.marker} />
							</span>
							<span className="font-medium">{span}</span>
							<span className="text-muted-foreground">{run.units.length > 1 && t("series.episodes", { count: run.units.length })}</span>
							<button
								type="button"
								onClick={(): void => mark(run.units, null)}
								aria-label={t("series.marks.remove", { kind: run.marker, span })}
								title={t("series.marks.remove", { kind: run.marker, span })}
								className={cn(FOCUS_RING, "ms-auto grid size-8 place-items-center rounded-full text-foreground/60 hover:bg-foreground/8 hover:text-foreground")}
							>
								<XIcon aria-hidden weight="bold" className="size-3.5" />
							</button>
						</li>
					);
				})}
			</ul>
			{marked.length > 0 && rest.length > 0 && (
				<button
					type="button"
					onClick={(): void => mark(rest, "canon")}
					className={cn(
						FOCUS_RING,
						"mt-3 h-8 shrink-0 self-start rounded-full bg-foreground/8 px-3.5 text-[13px] font-semibold tabular-nums hover:bg-foreground/14",
					)}
				>
					{t("series.marks.rest", { count: rest.length })}
				</button>
			)}
			<div className="mt-3 shrink-0 border-t border-border/60 pt-1">
				<SwitchRow checked={skips} onChange={setSkips} title={t("series.marks.skip")} hint={t("series.marks.skip.hint")} />
			</div>
		</>
	);
}

/**
 * *Filler guide* (F27, F76), at `?guide=1`: the user writes the numbers as a guide has them, says what they are, and sees the series as a
 * strip. Nothing is fetched.
 *
 * @example
 * ```tsx
 * <MarksDialog page={page} />
 * ```
 */
export default function MarksDialog({ page }: { page: SeriesPageModel }): ReactNode {
	// Hooks
	const t = useT();
	const [params, patchParams] = useUrlParams();

	// Constants
	const open = params.get("guide") !== null && page.detail.mode === "anime" && page.units.length > 0;

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) patchParams({ guide: null });
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				open={open}
				onOpenChange={onOpenChange}
				position="center"
				size="lg"
				dismissible
				backdrop="blur"
				className="flex max-h-[min(760px,88dvh)] flex-col"
			>
				<Header className="shrink-0 gap-0">
					<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">{t("series.marks.title")}</Title>
					<Description className="mt-2 text-[14px] leading-relaxed text-muted-foreground">{t("series.marks.lead")}</Description>
				</Header>
				<Guide page={page} />
				<Footer className="shrink-0 justify-end">
					<Close
						render={
							<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
								{t("series.marks.close")}
							</Button>
						}
					/>
				</Footer>
			</Content>
		</Dialog>
	);
}
