import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { ClosedCaptioningIcon, FolderOpenIcon, TrashIcon } from "@phosphor-icons/react";
import { fileDetailsOptions, filesBin, LIBRARY_KEY, type FileDetails, type MediaLine } from "@/api/Library/index.ts";
import { cn, formatSizeBytes, ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { lengthText, lineText, pictureText } from "../utils/fileFacts.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { languageName } from "@/components/pages/Watch/utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { unitLabel } from "../utils/words.ts";
import { EYEBROW } from "./card.ts";

import type { Inspected, SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";
import type { IntlState } from "@/utils/i18n/types.ts";

const PILL = "h-9 rounded-full px-5 text-[13px]";
const ROW = "flex items-baseline justify-between gap-4 border-b border-border/40 py-2 last:border-b-0";
const SMALL = cn(
	FOCUS_RING,
	"inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors hover:bg-foreground/8 disabled:opacity-60",
);

function Lines({ title, none, lines }: { title: string; none: string; lines: ReadonlyArray<MediaLine> }): ReactNode {
	// Hooks
	const words = useIntl();

	return (
		<section>
			<h3 className={EYEBROW}>{title}</h3>
			{lines.length === 0 && <p className="mt-1.5 text-[13.5px] text-muted-foreground">{none}</p>}
			<ul className="m-0 mt-1 list-none p-0 text-[13.5px]">
				{lines.map((line, at) => {
					const { name, more } = lineText(line, at, words);
					return (
						// biome-ignore lint/suspicious/noArrayIndexKey: two tracks can say the same, and their order never changes.
						<li key={at} className={ROW}>
							<span className="font-medium wrap-anywhere">{name}</span>
							<span className="min-w-0 text-right text-muted-foreground wrap-anywhere">{more}</span>
						</li>
					);
				})}
			</ul>
		</section>
	);
}

type BesideProps = { file: FileDetails; onAdd: () => void };

/** The subtitles that lie beside the video, which can go. */
function Beside({ file: { beside }, onAdd }: BesideProps): ReactNode {
	// Hooks
	const { t, locale } = useIntl();
	const client = useQueryClient();
	const { mutate, isPending, error } = useMutation({
		mutationFn: (id: number) => filesBin([id]),
		onSettled: () => client.invalidateQueries({ queryKey: [LIBRARY_KEY] }),
	});

	return (
		<section>
			<div className="flex items-center justify-between gap-3">
				<h3 className={EYEBROW}>{t("series.details.beside")}</h3>
				<button type="button" onClick={onAdd} className={cn(SMALL, "-mr-3")}>
					<ClosedCaptioningIcon aria-hidden weight="bold" className="size-4" />
					{t("series.subtitle.action")}
				</button>
			</div>
			<FormError>{error && ipcMessage(error, t("undo.failed"))}</FormError>
			{beside.length === 0 && <p className="mt-0.5 text-[13.5px] text-muted-foreground">{t("series.details.besideNone")}</p>}
			<ul className="m-0 list-none p-0 text-[13.5px]">
				{beside.map(({ id, name, lang }) => (
					<li key={name} data-beside className="flex items-center gap-3 border-b border-border/40 py-1.5 last:border-b-0">
						<div className="min-w-0 flex-1">
							<p className="font-medium">{lang ? languageName(lang, locale) : t("series.subtitle.noLanguage")}</p>
							<p title={name} className="truncate text-[12.5px] text-muted-foreground">
								{name}
							</p>
						</div>
						{id !== null && (
							<button
								type="button"
								disabled={isPending}
								onClick={(): void => mutate(id)}
								aria-label={t("series.details.removeOne", { name })}
								className={cn(SMALL, "-mr-3")}
							>
								<TrashIcon aria-hidden weight="bold" className="size-4" />
								{t("series.details.remove")}
							</button>
						)}
					</li>
				))}
			</ul>
		</section>
	);
}

function factsOf({ video, pages, bytes, group, addedAt }: FileDetails, { t, intl }: IntlState): ReadonlyArray<readonly [name: string, value: string | null]> {
	return [
		["picture", video && pictureText(video, t)],
		["length", video && lengthText(video)],
		["pages", pages === null ? null : intl.formatNumber(pages)],
		["size", formatSizeBytes(bytes)],
		["group", group],
		["added", addedAt === null ? null : intl.formatDate(addedAt, { dateStyle: "medium" })],
	];
}

type BodyProps = { page: SeriesPageModel; asked: Inspected };

function Body({ page, asked: { file, unit } }: BodyProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { t } = words;
	const { data, error, isPending } = useQuery(fileDetailsOptions(page.detail.mode, file.id));

	if (error) return <FormError>{ipcCode(error) === "file_missing" ? t("series.file.gone") : ipcMessage(error, t("undo.failed"))}</FormError>;
	if (isPending) return <p className="py-6 text-[14px] text-muted-foreground">{t("settings.list.looking")}</p>;

	// Constants
	const { video } = data;
	const anime = page.detail.mode === "anime";

	return (
		<div className="flex flex-col gap-5">
			<div>
				<dl className="m-0 text-[13.5px]">
					{factsOf(data, words).map(
						([name, value]) =>
							value && (
								<div key={name} className={ROW}>
									<dt className="shrink-0 text-muted-foreground">{t(`series.details.${name}`)}</dt>
									<dd className="m-0 min-w-0 text-right font-medium text-pretty wrap-anywhere tabular-nums">{value}</dd>
								</div>
							),
					)}
				</dl>
				<button
					type="button"
					onClick={(): void => void revealFiles(data.path, t("series.file.gone"))}
					className={cn(
						FOCUS_RING,
						"mt-2 flex w-full items-start gap-2.5 rounded-[14px] bg-foreground/5 px-3 py-2.5 text-left transition-colors hover:bg-foreground/10",
					)}
				>
					<FolderOpenIcon aria-hidden weight="bold" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
					<span className="sr-only">{t("series.menu.show")}: </span>
					<span className="min-w-0 font-mono text-[12px] leading-relaxed wrap-anywhere">{data.path}</span>
				</button>
			</div>
			{anime && !video && <p className="text-[13.5px] text-pretty text-muted-foreground">{t("series.details.notYet")}</p>}
			{video && <Lines title={t("series.details.audio")} none={t("series.details.audioNone")} lines={video.audio} />}
			{video && <Lines title={t("series.details.subs")} none={t("series.details.subsNone")} lines={video.subs} />}
			{anime && unit && <Beside file={data} onAdd={(): void => page.addSubtitles(unit, file)} />}
		</div>
	);
}

/**
 * *File details*: what one file is, what it speaks and has to read, where it is, and the subtitles that lie beside it.
 *
 * @example
 * ```tsx
 * <FileDialog page={page} />
 * ```
 */
export default function FileDialog({ page }: { page: SeriesPageModel }): ReactNode {
	// Hooks
	const { t } = useIntl();

	// Constants
	const { inspecting, inspect, detail } = page;
	const open = inspecting !== null;
	const { unit, file } = inspecting ?? {};

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) inspect(null);
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="lg" dismissible backdrop="blur" className="max-h-[min(720px,85dvh)]">
				<Header className="shrink-0 gap-0">
					<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">{t("series.details.title")}</Title>
					<Description className="mt-1 text-[13px] text-muted-foreground">
						{[detail.series.title, unit ? unitLabel(unit, t) : file?.name].filter(Boolean).join(" · ")}
					</Description>
				</Header>
				<div className="mt-3 -mr-4 min-h-0 overflow-x-hidden overflow-y-auto pr-4 pb-5 [scrollbar-width:thin]">
					{inspecting && <Body page={page} asked={inspecting} />}
				</div>
				<Footer className="shrink-0 flex-row justify-end border-t border-border/60 pt-4">
					<Close
						render={
							<Button type="button" variant="ghost" className={PILL}>
								{t("dialog.close")}
							</Button>
						}
					/>
				</Footer>
			</Content>
		</Dialog>
	);
}
