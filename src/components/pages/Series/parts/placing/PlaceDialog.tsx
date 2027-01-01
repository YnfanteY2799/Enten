import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { FIELD_CLASS, FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn, isTauriRuntime } from "@/utils/functions/helpers.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import NumberStepper from "@/components/ui/settings/NumberStepper.tsx";
import usePlacing, { placeName } from "../../utils/placing.ts";
import { libraryListOptions, type LibraryItem, type Unit } from "@/api/Library/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { unitLabel } from "../../utils/words.ts";
import SeriesCover from "../SeriesCover.tsx";

import type { SeriesPageModel } from "../../utils/useSeriesPage.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

/** How many series there is room for without a search. */
const OFFERED = 8;

type StepsProps = { page: SeriesPageModel; what: Unit | "series" };

type Start = {
	seriesId: number;
	/** `null`: the series of the page is placed itself. */
	special: Unit | null;
	name: string;
	/** Where it is now. */
	was: { hostId: number; after: number } | null;
	/** What the dialog begins with. */
	hostId: number | null;
	after: number;
};

function startOf({ detail, done }: SeriesPageModel, what: StepsProps["what"], t: IntlState["t"]): Start {
	const { series, placed, placedIn } = detail;
	const seriesId = series.seriesId ?? 0;
	if (what !== "series") {
		const before = placed.find(({ unitId }) => unitId === what.id);
		const was = before ? { hostId: seriesId, after: before.after } : null;
		return { seriesId, special: what, name: what.title ?? unitLabel(what, t), was, hostId: seriesId, after: was?.after ?? done };
	}
	const was = placedIn ? { hostId: placedIn.series.seriesId, after: placedIn.after } : null;
	return { seriesId, special: null, name: series.title, was, hostId: was?.hostId ?? null, after: was?.after ?? 0 };
}

/** Which series it goes in, when it is one itself, and after which number. */
function Steps({ page, what }: StepsProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { detail, units } = page;
	const { mode, counted, story, related } = detail;
	const { seriesId, special, was, name, ...start } = startOf(page, what, t);

	// State
	const [hostId, setHostId] = useState<number | null>(start.hostId);
	const [after, setAfter] = useState<number>(start.after);
	const [text, setText] = useState<string>("");

	// Hooks
	const { mutate, isPending } = usePlacing(mode, () => page.place(null));
	const { data: items = [] } = useQuery({ ...libraryListOptions(mode), enabled: isTauriRuntime() && special === null });

	// Constants
	const host = items.find((item) => item.seriesId === hostId);
	const near = new Set([...story.map((part) => part.series.seriesId), ...related.map((one) => one.series.seriesId)]);
	const asked = text.trim().toLocaleLowerCase();
	const offered = items
		.filter((item) => item.seriesId !== seriesId && [item.title, item.titleRomaji, item.titleNative].some((name) => name?.toLocaleLowerCase().includes(asked)))
		.sort((a, b) => Number(near.has(b.seriesId)) - Number(near.has(a.seriesId)) || a.title.localeCompare(b.title))
		.slice(0, OFFERED);
	const kind = special ? counted : (host?.counted ?? counted);
	const most = special ? Math.max(units[units.length - 1]?.number ?? 1, after) : (host?.totalUnits ?? 5000);

	// Functions
	function save(to: number | null): void {
		const target = to === null ? was?.hostId : hostId;
		if (!target) return;
		mutate({ hostId: target, piece: special ? { unitId: special.id } : { guestId: seriesId }, name, after: to, was: was ?? null, kind });
	}

	function pick(item: LibraryItem): void {
		setHostId(item.seriesId);
		// What is usual: after all of it, or after what is out so far.
		setAfter(item.totalUnits ?? item.done);
	}

	function renderPicks(): ReactNode {
		return (
			<>
				<input
					type="search"
					value={text}
					aria-label={t("series.place.search")}
					placeholder={t("series.place.search")}
					onChange={(event): void => setText(event.target.value)}
					className={cn(FIELD_CLASS, "h-10 w-full rounded-full px-4 text-[14px]")}
				/>
				{offered.length === 0 && (
					<p role="status" className="mt-4 text-[14px] text-muted-foreground">
						{t("series.place.none")}
					</p>
				)}
				<ul className="m-0 mt-3 grid list-none grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2 p-0">
					{offered.map((item) => (
						<li key={item.seriesId}>
							<button
								type="button"
								onClick={(): void => pick(item)}
								className={cn(
									FOCUS_RING,
									"flex w-full items-center gap-3 rounded-[14px] border border-border/70 bg-card/60 p-2 text-start transition-colors hover:bg-foreground/8",
								)}
							>
								<SeriesCover series={item} className="w-10 shrink-0 rounded-[7px]" />
								<span className="line-clamp-2 min-w-0 text-[13.5px] font-semibold">{item.title}</span>
							</button>
						</li>
					))}
				</ul>
			</>
		);
	}

	return (
		<>
			<div className="-mx-1 mt-4 min-h-0 flex-1 overflow-y-auto px-1 pt-1 pb-4">
				{hostId === null ? (
					renderPicks()
				) : (
					<div className="flex flex-col gap-5">
						{host && (
							<div className="flex items-center gap-4 rounded-[18px] border border-border/70 bg-card/60 p-3">
								<SeriesCover series={host} className="w-14 shrink-0 rounded-[10px]" />
								<p className="line-clamp-2 min-w-0 flex-1 text-[15px] font-semibold">{host.title}</p>
								<Button type="button" variant="ghost" onClick={(): void => setHostId(null)} className="h-9 rounded-full px-4 text-[13px]">
									{t("series.part.other")}
								</Button>
							</div>
						)}
						<div className="flex flex-wrap items-center justify-between gap-3">
							<p aria-hidden className="text-[14px] font-medium">
								{t("series.place.number", { kind })}
							</p>
							<NumberStepper min={0} max={most} step={1} value={after} ariaLabel={t("series.place.number", { kind })} onChange={setAfter} />
						</div>
						<p role="status" className="rounded-[14px] bg-primary/8 px-4 py-3 text-[13.5px] leading-relaxed">
							{t("series.place.example", { name, place: placeName(after, kind, t) })}
						</p>
					</div>
				)}
			</div>
			<Footer className="shrink-0 flex-row justify-end gap-2 border-t border-border/60 pt-4">
				{was && (
					<Button type="button" variant="ghost" disabled={isPending} onClick={(): void => save(null)} className="me-auto h-9 rounded-full px-4 text-[13px]">
						{t("series.place.remove")}
					</Button>
				)}
				<Close
					render={
						<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
							{t("series.cancel")}
						</Button>
					}
				/>
				<Button type="button" disabled={hostId === null || isPending} onClick={(): void => save(after)} className="h-9 rounded-full px-5 text-[13px]">
					{t("series.place.do")}
				</Button>
			</Footer>
		</>
	);
}

/**
 * *Comes after…* (D-93): after which episode a special or an OVA goes, so that it is suggested at the right time.
 *
 * @example
 * ```tsx
 * <PlaceDialog page={page} />
 * ```
 */
export default function PlaceDialog({ page }: { page: SeriesPageModel }): ReactNode {
	const { placing, place } = page;

	// State
	/** What it shows while it closes. */
	const [last, setLast] = useState<Unit | "series">("series");

	// Hooks
	const t = useT();

	// Constants
	const open = placing !== null;
	if (placing !== null && placing !== last) setLast(placing);
	const shown = placing ?? last;

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) place(null);
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="lg" dismissible backdrop="blur" className="max-h-[min(720px,85dvh)]">
				<Header className="shrink-0 gap-0">
					<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">
						{t(shown === "series" ? "series.place.series.title" : "series.place.title")}
					</Title>
					<Description className="mt-2 text-[14px] leading-relaxed text-muted-foreground">{t("series.place.body", { mode: page.detail.mode })}</Description>
				</Header>
				<Steps key={shown === "series" ? "series" : shown.id} page={page} what={shown} />
			</Content>
		</Dialog>
	);
}
