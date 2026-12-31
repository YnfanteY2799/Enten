import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { LIBRARY_KEY, seriesMerge, seriesPartUndo, seriesSplit, type Parted } from "@/api/Library/index.ts";
import SeriesPicks from "@/components/pages/Library/parts/SeriesPicks.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import NumberStepper from "@/components/ui/settings/NumberStepper.tsx";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { refOf, seriesKey } from "@/utils/functions/seriesRef.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useState, type ReactNode } from "react";
import SeriesCover from "../SeriesCover.tsx";
import { unitLabel } from "../../utils/words.ts";
import { partError } from "../../utils/parts.ts";

import type { SeriesPageModel } from "../../utils/useSeriesPage.ts";
import type { SeriesCard } from "@/api/Search/index.ts";

/** `join`: another entry goes on inside this series. `split`: some of its numbers are another series. */
export type PartKind = "join" | "split";

type Numbers = { first: number; last: number; start: number };

/** What is most likely meant: go on after the last one, or split where AniList says that this one ends. */
function likely({ detail, units, total }: SeriesPageModel, kind: PartKind): Numbers {
	const known = detail.counted === "volume" ? detail.series.volumes : (detail.series.episodes ?? detail.series.chapters);
	const end = Math.floor(units.filter((unit) => unit.file !== null || unit.progress !== null).pop()?.number ?? units[units.length - 1]?.number ?? 1);
	if (kind === "join") return { first: 1, last: 1, start: Math.max(known ?? total ?? 0, end) + 1 };
	const first = known !== null && known < end ? known + 1 : Math.floor(end / 2) + 1;
	return { first, last: end, start: 1 };
}

function Steps({ page, kind, onClose }: { page: SeriesPageModel; kind: PartKind; onClose: () => void }): ReactNode {
	const { detail, units } = page;
	const { mode, series, counted } = detail;

	// State
	const [other, setOther] = useState<SeriesCard | null>(null);
	const [numbers, setNumbers] = useState<Numbers>(() => likely(page, kind));

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { mutate, isPending, error, reset } = useMutation({
		mutationFn: async (other: SeriesCard): Promise<Parted> =>
			kind === "join"
				? seriesMerge(series.seriesId ?? 0, refOf(other), numbers.start)
				: seriesSplit(series.seriesId ?? 0, refOf(other), { ...numbers, last: numbers.last >= most ? null : numbers.last }),
		onSuccess: async ({ partId }, { title }) => {
			onClose();
			showToast({
				key: "series-part",
				tone: "done",
				text: t(`series.part.${kind}.did`, { name: series.title, other: title }),
				undo: () => {
					void seriesPartUndo(partId)
						.catch((cause: unknown) => showToast({ key: "series-part", tone: "error", text: ipcMessage(cause, t("undo.failed")) }))
						.then(() => client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] }));
				},
			});
			await client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
		},
	});

	// Constants
	const most = Math.max(1, Math.floor(units[units.length - 1]?.number ?? 1));
	const near = [...detail.related, ...detail.story.map((part) => ({ relation: "", series: part.series }))].map((one) => one.series);
	const seen = new Set([series, ...detail.parts].map(seriesKey));
	const candidates = [...new Map(near.filter((one) => !seen.has(seriesKey(one)) && one.format !== "MUSIC").map((one) => [seriesKey(one), one])).values()].map(
		(one) => ({
			series: one,
			confidence: 1,
		}),
	);
	const unit = (number: number): string => unitLabel({ kind: counted, number }, t);

	// Functions
	function renderNumber(name: keyof Numbers, min: number, max: number): ReactNode {
		const label = t(`series.part.${kind}.${name}`);
		return (
			<div className="flex flex-wrap items-center justify-between gap-3">
				<p aria-hidden className="text-[14px] font-medium">
					{label}
				</p>
				<NumberStepper
					min={min}
					max={max}
					step={1}
					ariaLabel={label}
					value={numbers[name]}
					onChange={(value): void => setNumbers({ ...numbers, [name]: value })}
				/>
			</div>
		);
	}

	function back(): void {
		reset();
		setOther(null);
	}

	return (
		<>
			<FormError>{error ? (partError(ipcCode(error), t) ?? ipcMessage(error, t("undo.failed"))) : null}</FormError>
			<div className="-mx-1 mt-4 min-h-0 flex-1 overflow-y-auto px-1 pb-4">
				{other === null ? (
					<SeriesPicks mode={mode} title={series.title} candidates={candidates} busy={false} onPick={setOther} />
				) : (
					<div className="flex flex-col gap-5">
						<div className="flex items-center gap-4 rounded-[18px] border border-border/70 bg-card/60 p-3">
							<SeriesCover series={other} className="w-14 shrink-0 rounded-[10px]" />
							<div className="min-w-0 flex-1">
								<p className="line-clamp-2 text-[15px] font-semibold">{other.title}</p>
								<p className="text-[13px] text-muted-foreground">
									{[other.year, other.format && t("library.format", { format: other.format })].filter(Boolean).join(" · ")}
								</p>
							</div>
							<Button type="button" variant="ghost" onClick={back} className="h-9 rounded-full px-4 text-[13px]">
								{t("series.part.other")}
							</Button>
						</div>
						{kind === "split" && renderNumber("first", 1, most)}
						{kind === "split" && renderNumber("last", numbers.first, Math.max(most, numbers.first))}
						{renderNumber("start", 1, 5000)}
						<p role="status" className="rounded-[14px] bg-primary/8 px-4 py-3 text-[13.5px] leading-relaxed">
							{kind === "join"
								? t("series.part.join.example", { there: unit(1), here: unit(numbers.start), other: other.title })
								: t("series.part.split.example", { here: unit(numbers.first), there: unit(numbers.start), other: other.title })}
						</p>
					</div>
				)}
			</div>
			<Footer className="shrink-0 flex-row justify-end gap-2 border-t border-border/60 pt-4">
				<Close
					render={
						<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
							{t("series.cancel")}
						</Button>
					}
				/>
				<Button
					type="button"
					disabled={other === null || isPending}
					onClick={(): void => {
						if (other) mutate(other);
					}}
					className="h-9 rounded-full px-5 text-[13px]"
				>
					{t(`series.part.${kind}.do`)}
				</Button>
			</Footer>
		</>
	);
}

/**
 * Two AniList entries as one series, or one series as two (D-93): first the other series, then which numbers. Only records change, and the
 * toast takes it back.
 *
 * @example
 * ```tsx
 * <PartDialog page={page} kind={parting} onClose={() => setParting(null)} />
 * ```
 */
export default function PartDialog({ page, kind, onClose }: { page: SeriesPageModel; kind: PartKind | null; onClose: () => void }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const open = kind !== null;
	const shown = kind ?? "join";

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onClose();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="lg" dismissible backdrop="blur" className="max-h-[min(720px,85dvh)]">
				<Header className="shrink-0 gap-0">
					<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">{t(`series.part.${shown}.title`)}</Title>
					<Description className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
						{t(`series.part.${shown}.body`, { mode: page.detail.mode })}
					</Description>
				</Header>
				<Steps key={shown} page={page} kind={shown} onClose={onClose} />
			</Content>
		</Dialog>
	);
}
