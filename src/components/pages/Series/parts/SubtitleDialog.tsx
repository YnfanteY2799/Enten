import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { canRetry, fileName, leftKey, SUBTITLE_LANGUAGES } from "../utils/subtitles.ts";
import { filesBin, LIBRARY_KEY, subtitleAdd } from "@/api/Library/index.ts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { languageName } from "@/components/pages/Watch/utils/words.ts";
import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useState, type ReactNode } from "react";
import { unitLabel } from "../utils/words.ts";
import Select from "@/components/ui/Select.tsx";

import type { NewSubtitle, SubtitleLeft } from "@/api/Library/index.ts";
import type { SeriesPageModel, Subtitling } from "../utils/useSeriesPage.ts";

const PILL = "h-9 rounded-full px-5 text-[13px]";

type FormProps = { title: string; asked: Subtitling; onClose: () => void };

function Form({ title, asked: { unit, file, picks }, onClose }: FormProps): ReactNode {
	// State
	const [files, setFiles] = useState<ReadonlyArray<NewSubtitle>>(picks);
	/** Those that did not go in the last time. */
	const [left, setLeft] = useState<ReadonlyArray<SubtitleLeft>>([]);

	// Hooks
	const { t, locale } = useIntl();
	const client = useQueryClient();
	const { mutate, isPending, error } = useMutation({
		mutationFn: () => subtitleAdd(file.id, files),
		onSuccess: ({ added, fileIds, left: stayed }) => {
			void client.invalidateQueries({ queryKey: [LIBRARY_KEY] });
			if (added > 0) {
				showToast({
					key: `subtitle-${String(fileIds[0])}`,
					tone: "done",
					text: t("series.subtitle.added", { count: added, name: `${title} ${unitLabel(unit, t)}` }),
					undo: () => void takeAway(fileIds),
				});
			}
			if (stayed.length === 0) onClose();
			setLeft(stayed);
			setFiles(files.filter(({ path }) => stayed.some((one) => one.path === path)));
		},
	});

	// Constants
	const languages = SUBTITLE_LANGUAGES.map((value) => ({ value, label: languageName(value, locale) })).sort((a, b) => a.label.localeCompare(b.label, locale));

	const hopeless = left.length > 0 && !left.some(({ reason }) => canRetry(reason));

	// Functions
	async function takeAway(fileIds: ReadonlyArray<number>): Promise<void> {
		try {
			await filesBin(fileIds);
			await client.invalidateQueries({ queryKey: [LIBRARY_KEY] });
		} catch (cause) {
			showToast({ key: "subtitle-undo", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	function setLanguage(path: string, lang: string | null): void {
		setFiles(files.map((one) => (one.path === path ? { path, lang } : one)));
	}

	return (
		<>
			<Header className="shrink-0 gap-0">
				<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">{t("series.subtitle.title", { count: files.length })}</Title>
				<Description className="mt-1 text-[13px] text-muted-foreground">{`${title} · ${unitLabel(unit, t)}`}</Description>
			</Header>
			<div className="mt-4 flex min-h-0 flex-col gap-4 overflow-y-auto pb-5">
				<FormError>{error && (ipcCode(error) === "file_missing" ? t("series.file.gone") : ipcMessage(error, t("undo.failed")))}</FormError>
				<ul className="m-0 flex list-none flex-col gap-2 p-0">
					{files.map(({ path, lang }) => {
						const name = fileName(path);
						const why = left.find((one) => one.path === path)?.reason;
						return (
							<li
								key={path}
								data-subtitle
								className="flex items-center gap-3 rounded-[14px] bg-foreground/4 py-2.5 pr-2.5 pl-4 max-sm:flex-col max-sm:items-stretch"
							>
								<div className="min-w-0 flex-1">
									<p title={path} className="line-clamp-2 text-[14px] font-medium wrap-anywhere">
										{name}
									</p>
									{why && (
										<p role="alert" className="mt-0.5 text-[13px] text-destructive">
											{t(leftKey(why))}
										</p>
									)}
								</div>
								<Select
									value={lang}
									options={languages}
									disabled={isPending || hopeless}
									className="shrink-0 bg-background"
									ariaLabel={t("series.subtitle.language", { name })}
									onChange={(next): void => setLanguage(path, next)}
									empty={{ label: t("series.subtitle.noLanguage"), onPick: (): void => setLanguage(path, null) }}
								/>
							</li>
						);
					})}
				</ul>
				<p className="text-[13.5px] text-pretty text-muted-foreground">{t("series.subtitle.body")}</p>
			</div>
			<Footer className="shrink-0 flex-row justify-end gap-2 border-t border-border/60 pt-4">
				<Close
					render={
						<Button type="button" variant="ghost" disabled={isPending} className={PILL}>
							{t(hopeless ? "dialog.close" : "series.cancel")}
						</Button>
					}
				/>
				{!hopeless && (
					<Button type="button" data-subtitle-add disabled={isPending} onClick={(): void => mutate()} className={PILL}>
						{t(isPending ? "series.subtitle.adding" : left.length > 0 ? "series.subtitle.retry" : "series.subtitle.add")}
					</Button>
				)}
			</Footer>
		</>
	);
}

/**
 * *Add a subtitle…*: the picked files with their languages, before they are copied beside the video of an episode. Opens once files were picked.
 *
 * @example
 * ```tsx
 * <SubtitleDialog page={page} />
 * ```
 */
export default function SubtitleDialog({ page }: { page: SeriesPageModel }): ReactNode {
	// Constants
	const { subtitling, closeSubtitles, detail } = page;
	const open = subtitling !== null;

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) closeSubtitles();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="lg" dismissible backdrop="blur" className="max-h-[min(720px,85dvh)]">
				{subtitling && <Form title={detail.series.title} asked={subtitling} onClose={closeSubtitles} />}
			</Content>
		</Dialog>
	);
}
