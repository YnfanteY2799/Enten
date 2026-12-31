import { seriesDetailOptions, type LibraryItem, type SeriesDetail, type Unit } from "@/api/Library/index.ts";
import { Content, Description, Dialog, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { ArrowLeftIcon, ArrowRightIcon, CheckCircleIcon } from "@phosphor-icons/react";
import { factsText, genresText, standText, unitName } from "../utils/words.ts";
import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import { cn, isTauriRuntime, isTypingTarget } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { shelfPath } from "../utils/shelf.ts";
import ShelfPicture from "./ShelfPicture.tsx";
import { useState, type ReactNode } from "react";
import HeartButton from "./HeartButton.tsx";
import GoOnButton from "./GoOnButton.tsx";
import QueueButton from "./queue/QueueButton.tsx";
import ShareButton from "./ShareButton.tsx";
import EditButton from "./EditButton.tsx";
import NoteField from "./NoteField.tsx";
import FinishField from "./editor/FinishField.tsx";
import useGoOn from "../utils/useGoOn.ts";
import GapsLink from "./GapsLink.tsx";
import HiddenSynopsis from "@/components/pages/Series/parts/HiddenSynopsis.tsx";
import useShield from "@/utils/hooks/useShield.ts";
import { LINK } from "./line/classes.ts";
import { Link } from "react-router";

import type { LibraryEdits } from "../utils/useLibraryEdits.ts";

type LookInsideProps = {
	/** `null` closes it. */
	item: LibraryItem | null;
	/** The shelf as it is now: the arrows go along it. */
	shelf: ReadonlyArray<LibraryItem>;
	edits: LibraryEdits;
	onLook: (seriesId: number | null) => void;
};

/** How many of the next episodes there is room for. */
const NEXT = 4;

/** The ones after the last that was watched. */
function comingUp({ units, counted }: SeriesDetail): ReadonlyArray<Unit> {
	return units
		.filter(({ kind, state }) => kind === counted && state !== "watched")
		.sort((a, b) => a.number - b.number)
		.slice(0, NEXT);
}

/** What it is about, and what comes next. */
function LookBody({ item }: { item: LibraryItem }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();
	const { data, isPending } = useQuery({ ...seriesDetailOptions(item.mode, item.seriesId), enabled: isTauriRuntime() });
	const shield = useShield(item.mode);

	// Constants
	const units = data ? comingUp(data) : [];
	const hidden = Boolean(data?.synopsis) && shield.hidesSynopsis(item.seriesId, true);

	// Functions
	function titleOf({ id, kind, number, title, progress }: Unit): string | null {
		return shield.titleOf({ seriesId: item.seriesId, kind, number, title, seen: (progress?.fraction ?? 0) > 0, next: item.next?.unitId === id });
	}

	if (isPending || (data && !data.synopsis && data.freshness === "asking"))
		return (
			<div role="status" aria-label={t("series.asking")} className="mt-5">
				<DitherCard className="aspect-auto h-36 rounded-[24px]" />
			</div>
		);
	return (
		<>
			{hidden ? (
				<div className="mt-5">
					<HiddenSynopsis onShow={(): void => shield.show(item.seriesId, true)} />
				</div>
			) : (
				<p className="mt-5 max-h-42 overflow-y-auto pr-2 text-[15px] leading-relaxed whitespace-pre-line text-foreground/90">
					{data?.synopsis ?? t("library.look.nothing")}
				</p>
			)}
			{units.length > 0 && (
				<ul aria-label={t("library.look.next", { mode: item.mode })} className="m-0 mt-5 list-none border-t border-border p-0">
					{units.map((unit) => (
						<li key={unit.id} className="flex items-baseline gap-3 border-b border-border/60 py-2 text-[14px]">
							<span className="w-14 shrink-0 font-heading font-bold text-primary tabular-nums">{unitName(unit, t)}</span>
							<span className="min-w-0 flex-1 truncate">{titleOf(unit) ?? t(unit.title === null ? "library.look.untitled" : "series.shield.hidden")}</span>
							<span className="inline-flex shrink-0 items-center gap-1.5 text-[13px] text-muted-foreground">
								{unit.file && !unit.file.missing && <CheckCircleIcon aria-hidden weight="fill" className="size-4 text-primary" />}
								{unit.file && !unit.file.missing
									? t("library.look.here")
									: unit.airedAt !== null && unit.airedAt > Date.now()
										? intl.formatDate(unit.airedAt, { day: "numeric", month: "short" })
										: t("library.look.away")}
							</span>
						</li>
					))}
				</ul>
			)}
		</>
	);
}

/**
 * *A look inside* (D-80): what a series is about, its next episodes and *Watch*, without leaving the shelf. The arrows go to the next one, and *P* does what its button does.
 *
 * Trap: the arrows belong to a field or a list of the dialog while the focus is in it.
 *
 * @example
 * ```tsx
 * <LookInside item={looking} shelf={shown} edits={edits} onLook={setLook} />
 * ```
 */
export default function LookInside({ item, shelf, edits, onLook }: LookInsideProps): ReactNode {
	// State
	/** What it shows while it closes. */
	const [last, setLast] = useState<LibraryItem | null>(item);

	// Hooks
	const words = useIntl();
	const goOn = useGoOn();

	// Constants
	const { t } = words;
	const open = item !== null;
	const shown = item ?? last;
	if (item !== null && item !== last) setLast(item);
	const place = shelf.findIndex(({ seriesId }) => seriesId === shown?.seriesId);

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onLook(null);
	}

	function step(by: 1 | -1): void {
		// Around the end, so one arrow is enough to see them all.
		const next = shelf[(place + by + shelf.length) % shelf.length];
		if (next && next.seriesId !== shown?.seriesId) onLook(next.seriesId);
	}

	function renderStep(by: 1 | -1): ReactNode {
		return (
			<button
				type="button"
				onClick={(): void => step(by)}
				aria-label={t(by === 1 ? "library.look.after" : "library.look.before")}
				className={cn(
					FOCUS_RING,
					"grid size-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/8 hover:text-foreground",
				)}
			>
				{by === 1 ? <ArrowRightIcon aria-hidden weight="bold" className="size-4.5" /> : <ArrowLeftIcon aria-hidden weight="bold" className="size-4.5" />}
			</button>
		);
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="xl" dismissible showCloseButton backdrop="blur">
				{shown && (
					// biome-ignore lint/a11y/noStaticElementInteractions: the arrows work from any control in it.
					<div
						data-look-inside={shown.seriesId}
						onKeyDown={(event): void => {
							// In a date the arrows go from the day to the month, and in a note from letter to letter.
							if (isTypingTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
							if (event.key.toLowerCase() === "p" && !event.repeat) {
								event.preventDefault();
								if (goOn(shown)) onLook(null);
								return;
							}
							if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
							event.preventDefault();
							step(event.key === "ArrowRight" ? 1 : -1);
						}}
						className="grid grid-cols-[11rem_minmax(0,1fr)] gap-6 max-sm:grid-cols-1"
					>
						<div className="flex flex-col gap-3 max-sm:order-last">
							<ShelfPicture item={shown} className="aspect-2/3 w-full rounded-[10px] max-sm:hidden" />
							{shelf.length > 1 && place >= 0 && (
								<div className="flex items-center justify-between text-[13px] text-muted-foreground tabular-nums">
									{renderStep(-1)}
									{`${place + 1} / ${shelf.length}`}
									{renderStep(1)}
								</div>
							)}
						</div>
						<div className="flex min-w-0 flex-col">
							<Title className="line-clamp-2 pr-10 pb-0.5 font-heading text-[27px] leading-tight font-bold">{shown.title}</Title>
							<Description className="mt-1 text-[13px] text-muted-foreground tabular-nums">
								{[factsText(shown, t), shown.studio, genresText(shown, t)].filter(Boolean).join(" · ")}
							</Description>
							<p className="mt-0.5 text-[13.5px] font-medium tabular-nums">{standText(shown, words)}</p>
							<GapsLink item={shown} className="mt-3" />
							<LookBody key={shown.seriesId} item={shown} />
							<NoteField titled key={`note-${shown.seriesId}`} note={shown.note} onSave={(note): void => edits.change(shown, { note })} className="mt-5" />
							<FinishField key={`finish-${shown.seriesId}`} item={shown} onSave={(finishBy): void => edits.change(shown, { finishBy })} className="mt-5" />
							<div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2">
								<GoOnButton keyed item={shown} onGo={(): void => onLook(null)} />
								<QueueButton item={shown} />
								<Link to={shelfPath(shown)} className={cn(LINK, "inline-flex items-center")}>
									{t("library.look.open")}
								</Link>
								<span className="ml-auto flex">
									<HeartButton title={shown.title} on={shown.favorite !== null} onChange={(on): void => edits.setFavorite(shown, on)} className="size-8" />
									<EditButton title={shown.title} onClick={(): void => edits.open(shown.seriesId)} className="size-8" />
									<ShareButton item={shown} onClick={(): void => edits.share(shown.seriesId)} className="size-8" />
								</span>
							</div>
						</div>
					</div>
				)}
			</Content>
		</Dialog>
	);
}
