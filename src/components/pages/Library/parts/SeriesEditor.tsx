import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { libraryListOptions, type LibraryItem, type ListStatus } from "@/api/Library/index.ts";
import NumberStepper from "@/components/ui/settings/NumberStepper.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useMemo, useState, type ReactNode } from "react";
import { TrashIcon } from "@phosphor-icons/react";
import { anilistTitle } from "../utils/shelf.ts";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/utils/functions/helpers.ts";
import { countWords } from "../utils/filter.ts";
import DateFields from "./editor/DateFields.tsx";
import TitleField from "./editor/TitleField.tsx";
import CoverField from "./editor/CoverField.tsx";
import DoneField from "./editor/DoneField.tsx";
import RepeatsField from "./editor/RepeatsField.tsx";
import FinishField from "./editor/FinishField.tsx";
import CategoryPicks from "./categories/CategoryPicks.tsx";
import TagField from "./editor/TagField.tsx";
import ShelfPicture from "./ShelfPicture.tsx";
import HeartButton from "./HeartButton.tsx";
import StarScore from "./StarScore.tsx";
import NoteField from "./NoteField.tsx";

import type { LibraryEdits } from "../utils/useLibraryEdits.ts";

const STATUSES: ReadonlyArray<ListStatus> = ["current", "completed", "planning", "paused", "dropped", "repeating"];

type SeriesEditorProps = {
	/** `null` closes it. */
	item: LibraryItem | null;
	edits: LibraryEdits;
	onClose: () => void;
};

/** Everything in the panel, for one series: a new series starts with empty drafts. */
function EditorBody({ item, edits }: { item: LibraryItem; edits: LibraryEdits }): ReactNode {
	// Hooks
	const t = useT();
	const { data } = useQuery({ ...libraryListOptions(item.mode), enabled: false });

	// Memoized Constants
	const known = useMemo(() => countWords((data ?? []).flatMap(({ tags }) => tags)).map(({ value }) => value), [data]);

	// Constants
	const { mode, status, title, score } = item;

	return (
		<div className="flex flex-col gap-6">
			<CoverField item={item} onSave={(cover): void => edits.setCover(item, cover)} />
			<TitleField item={item} onSave={(next): void => edits.change(item, { title: next })} />
			<fieldset className="m-0 min-w-0 border-0 p-0">
				<legend className="mb-1.5 text-[13.5px] font-semibold">{t("library.editor.status")}</legend>
				<div className="grid grid-cols-3 gap-1.5 max-sm:grid-cols-2">
					{STATUSES.map((choice) => (
						<button
							key={choice}
							type="button"
							aria-pressed={choice === status}
							onClick={(): void => edits.setStatus(item, choice)}
							className={cn(
								FOCUS_RING,
								"h-9 min-w-0 truncate rounded-full border px-3 text-[13px] font-medium transition-colors",
								choice === status ? "border-foreground bg-foreground text-background" : "border-border hover:bg-foreground/5",
							)}
						>
							{t(`library.status.${choice}`, { mode })}
						</button>
					))}
				</div>
			</fieldset>
			<DoneField item={item} onSave={(done): void => edits.setDone(item, done)} />
			<RepeatsField item={item} onSave={(repeats): void => edits.change(item, { repeats })} />
			<FinishField item={item} onSave={(finishBy): void => edits.change(item, { finishBy })} />
			<div className="flex flex-wrap items-center justify-between gap-3">
				<p aria-hidden className="text-[13.5px] font-semibold">
					{t("library.score.label")}
				</p>
				<div className="flex items-center gap-2.5">
					<StarScore plain title={title} score={score} onChange={(next): void => edits.setScore(item, next)} />
					{/* Without a score there is no number to show: a zero would be one. */}
					{score !== null && (
						<NumberStepper
							min={0}
							max={10}
							step={0.5}
							value={score}
							ariaLabel={t("library.score.label")}
							onChange={(next): void => edits.setScore(item, next)}
						/>
					)}
				</div>
			</div>
			<div>
				<p aria-hidden className="mb-1.5 text-[13.5px] font-semibold">
					{t("library.cat.title")}
				</p>
				<CategoryPicks mode={mode} items={[item]} edits={edits} />
			</div>
			<TagField tags={item.tags} known={known} onSave={(tags): void => edits.change(item, { tags })} />
			<NoteField titled hint note={item.note} onSave={(note): void => edits.change(item, { note })} />
			{item.apart && (
				<div className="flex items-center justify-between gap-3">
					<p className="text-[13.5px] text-muted-foreground">{t("library.stack.isApart")}</p>
					<button
						type="button"
						onClick={(): void => edits.setApart(item, false)}
						className={cn(
							FOCUS_RING,
							"h-9 shrink-0 rounded-full border border-border px-3.5 text-[13px] font-semibold transition-colors hover:bg-foreground/5",
						)}
					>
						{t("library.stack.back")}
					</button>
				</div>
			)}
			<DateFields item={item} onSave={(change): void => edits.change(item, change)} />
		</div>
	);
}

/**
 * *Edit* (D-79): what the user says about one series, in a panel at the side. The shelf stays in sight and changes with it.
 *
 * Trap: a field saves when it is left. Escape closes the panel without leaving the field, so the panel takes the focus away first.
 *
 * @example
 * ```tsx
 * <SeriesEditor item={editing} edits={edits} onClose={close} />
 * ```
 */
export default function SeriesEditor({ item, edits, onClose }: SeriesEditorProps): ReactNode {
	// State
	/** What it shows while it slides away. */
	const [last, setLast] = useState<LibraryItem | null>(item);

	// Hooks
	const t = useT();

	// Constants
	const open = item !== null;
	const shown = item ?? last;
	if (item !== null && item !== last) setLast(item);

	// Functions
	function onOpenChange(next: boolean): void {
		if (next) return;
		if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
		onClose();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="default"
				open={open}
				dismissible
				showCloseButton
				position="right"
				backdrop="transparent"
				onOpenChange={onOpenChange}
				className="flex max-h-dvh flex-col shadow-2xl"
			>
				{shown && (
					<>
						<Header>
							<div className="flex items-center gap-4 pr-10">
								<ShelfPicture item={shown} className="aspect-2/3 w-14 shrink-0 rounded-[9px] ring-1 ring-foreground/10" />
								<div className="min-w-0">
									<Title className="line-clamp-2 pb-0.5 font-heading text-[21px] leading-tight font-bold tracking-tight">{shown.title}</Title>
									<Description className="mt-1 truncate text-[13px] text-muted-foreground">
										{shown.titleUser === null ? (shown.titleNative ?? shown.titleRomaji) : anilistTitle(shown)}
									</Description>
								</div>
							</div>
						</Header>
						<div data-series-editor={shown.seriesId} className="-mx-2 mt-5 min-h-0 flex-1 overflow-y-auto px-2 pb-5">
							<EditorBody key={shown.seriesId} item={shown} edits={edits} />
						</div>
						<Footer className="flex-row items-center justify-between gap-2 border-t border-border/60 pt-4">
							<span className="inline-flex items-center gap-1 text-[13.5px] font-medium">
								<HeartButton title={shown.title} on={shown.favorite !== null} onChange={(on): void => edits.setFavorite(shown, on)} className="size-9" />
								<span aria-hidden>{t("library.editor.favorite")}</span>
							</span>
							<Button
								type="button"
								variant="ghost"
								onClick={(): void => {
									onOpenChange(false);
									edits.remove(shown);
								}}
								className="h-9 rounded-full px-4 text-[13px] text-destructive"
							>
								<TrashIcon aria-hidden weight="bold" className="size-4" />
								{t("library.remove.action")}
							</Button>
						</Footer>
					</>
				)}
			</Content>
		</Dialog>
	);
}
