import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { canRetry, leftKey } from "../utils/subtitles.ts";
import { filesBin, LIBRARY_KEY, subtitleAdd } from "@/api/Library/index.ts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Button from "@/components/ui/animated/form/button/index.tsx";
import SubtitleRow, { LanguageSelect } from "./SubtitleRow.tsx";
import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useState, type ReactNode } from "react";
import { unitLabel } from "../utils/words.ts";

import type { AddedSubtitles, SubtitleLeft, Unit } from "@/api/Library/index.ts";
import type { SeriesPageModel, Subtitling } from "../utils/useSeriesPage.ts";
import type { SubtitlePick } from "../utils/season.ts";

const PILL = "h-9 rounded-full px-5 text-[13px]";

type FormProps = { title: string; asked: Subtitling; units: ReadonlyArray<Unit>; onClose: () => void };

function Form({ title, asked: { unit, picks }, units, onClose }: FormProps): ReactNode {
	// State
	const [files, setFiles] = useState<ReadonlyArray<SubtitlePick>>(picks);
	/** Those that did not go in the last time. */
	const [left, setLeft] = useState<ReadonlyArray<SubtitleLeft>>([]);
	/** How many went through, while it works. */
	const [through, setThrough] = useState<number>(0);

	// Hooks
	const { t } = useIntl();
	const client = useQueryClient();
	const { mutate, isPending } = useMutation({
		mutationFn: () => addAll(ready),
		onSuccess: ({ added, fileIds, left: stayed }) => {
			void client.invalidateQueries({ queryKey: [LIBRARY_KEY] });
			if (added > 0) {
				showToast({
					key: `subtitle-${String(fileIds[0])}`,
					tone: "done",
					text: t("series.subtitle.added", { count: added, name: unit ? `${title} ${unitLabel(unit, t)}` : title }),
					undo: () => void takeAway(fileIds),
				});
			}
			if (stayed.length === 0) onClose();
			setLeft(stayed);
			setFiles(files.filter(({ path }) => !ready.some((one) => one.path === path) || stayed.some((one) => one.path === path)));
		},
	});

	// Constants
	const whyOf = (path: string): string | undefined => left.find((one) => one.path === path)?.reason;
	/** What goes in now: it has an episode, and nothing speaks against trying it. */
	const ready = files.filter(({ path, unitId }) => {
		const why = whyOf(path);
		return unitId !== null && (why === undefined || canRetry(why));
	});
	/** In a season another episode can still be chosen. */
	const hopeless = unit !== null && ready.length === 0;
	const lost = files.filter(({ unitId }) => unitId === null).length;
	const [first] = files;
	const same = files.every(({ lang }) => lang === first?.lang);

	// Functions
	/** One episode after the other. One that fails keeps nobody else out. */
	async function addAll(these: ReadonlyArray<SubtitlePick>): Promise<AddedSubtitles> {
		let added = 0;
		const fileIds: Array<number> = [];
		const stayed: Array<SubtitleLeft> = [];
		setThrough(0);
		for (const { id, file } of units) {
			const own = these.filter(({ unitId }) => unitId === id);
			if (own.length === 0 || !file) continue;
			const picked = own.map(({ path, lang }) => ({ path, lang }));
			try {
				const one = await subtitleAdd(file.id, picked);
				added += one.added;
				fileIds.push(...one.fileIds);
				stayed.push(...one.left);
			} catch (cause) {
				const reason = ipcCode(cause) === "file_missing" ? "no_video" : "other";
				stayed.push(...own.map(({ path }) => ({ path, reason })));
			}
			setThrough((now) => now + own.length);
		}
		return { added, fileIds, left: stayed };
	}

	async function takeAway(fileIds: ReadonlyArray<number>): Promise<void> {
		try {
			await filesBin(fileIds);
			await client.invalidateQueries({ queryKey: [LIBRARY_KEY] });
		} catch (cause) {
			showToast({ key: "subtitle-undo", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	function change(next: SubtitlePick): void {
		const before = files.find(({ path }) => path === next.path);
		// Elsewhere it may be welcome.
		if (before?.unitId !== next.unitId) setLeft(left.filter(({ path }) => path !== next.path));
		setFiles(files.map((one) => (one.path === next.path ? next : one)));
	}

	function goText(): string {
		if (isPending) return ready.length > 1 ? t("series.subtitle.addingOf", { n: through + 1, count: ready.length }) : t("series.subtitle.adding");
		if (left.some(({ reason }) => canRetry(reason))) return t("series.subtitle.retry");
		return unit ? t("series.subtitle.add") : t("series.subtitle.addCount", { count: ready.length });
	}

	return (
		<>
			<Header className="shrink-0 gap-0">
				<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">
					{unit ? t("series.subtitle.title", { count: files.length }) : t("series.subtitle.season")}
				</Title>
				<Description className="mt-1 text-[13px] text-muted-foreground">{unit ? `${title} · ${unitLabel(unit, t)}` : title}</Description>
			</Header>
			{!unit && (
				<div className="mt-4 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
					<p role="status" className="min-w-0 flex-1 basis-60 text-[13.5px] text-pretty text-muted-foreground">
						{lost > 0 ? t("series.subtitle.lost", { count: lost }) : t("series.subtitle.matched", { count: files.length })}
					</p>
					{files.length > 1 && (
						<div className="flex items-center gap-2.5 pr-2.5 text-[13px]">
							<span aria-hidden>{t("series.subtitle.allLanguage")}</span>
							<LanguageSelect
								value={same ? (first?.lang ?? null) : null}
								none={same ? undefined : t("series.subtitle.severalLanguages")}
								disabled={isPending}
								label={t("series.subtitle.allLanguage")}
								onChange={(lang): void => setFiles(files.map((one) => ({ ...one, lang })))}
							/>
						</div>
					)}
				</div>
			)}
			<div className="mt-4 flex min-h-0 flex-col gap-4 overflow-y-auto pb-5">
				<ul className="m-0 flex list-none flex-col gap-2 p-0">
					{files.map((pick) => {
						const why = whyOf(pick.path);
						return (
							<SubtitleRow
								key={pick.path}
								pick={pick}
								onChange={change}
								units={unit ? [] : units}
								why={why ? t(leftKey(why)) : null}
								disabled={isPending || hopeless}
							/>
						);
					})}
				</ul>
				<p className="text-[13.5px] text-pretty text-muted-foreground">{t("series.subtitle.body")}</p>
			</div>
			<Footer className="shrink-0 flex-row justify-end gap-2 border-t border-border/60 pt-4">
				<Close
					render={
						<Button type="button" variant="ghost" disabled={isPending} className={PILL}>
							{t(left.length > 0 ? "dialog.close" : "series.cancel")}
						</Button>
					}
				/>
				{!hopeless && (
					<Button type="button" data-subtitle-add disabled={isPending || ready.length === 0} onClick={(): void => mutate()} className={PILL}>
						{goText()}
					</Button>
				)}
			</Footer>
		</>
	);
}

/**
 * *Add a subtitle…* and *Add subtitles for the season…*: the picked files with their languages, and for a season with their episodes, before
 * they are copied beside the videos. Opens once files were picked.
 *
 * @example
 * ```tsx
 * <SubtitleDialog page={page} />
 * ```
 */
export default function SubtitleDialog({ page }: { page: SeriesPageModel }): ReactNode {
	// Constants
	const { subtitling, closeSubtitles, detail, units, specials } = page;
	const open = subtitling !== null;
	const there = [...units, ...specials].filter(({ file }) => file && !file.missing);

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) closeSubtitles();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="lg" dismissible backdrop="blur" className="max-h-[min(720px,85dvh)]">
				{subtitling && (
					<Form
						asked={subtitling}
						onClose={closeSubtitles}
						title={detail.series.title}
						units={subtitling.unit ? [{ ...subtitling.unit, file: subtitling.file }] : there}
					/>
				)}
			</Content>
		</Dialog>
	);
}
