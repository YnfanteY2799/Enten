import { BookOpenIcon, FolderOpenIcon, InfoIcon, PlayIcon, ProhibitIcon, ShareNetworkIcon } from "@phosphor-icons/react";
import { MenuItem, MoreButton } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import usePlay from "@/components/session/utils/usePlay.ts";
import useRead from "@/components/session/utils/useRead.ts";
import { bookOf, targetOf } from "../utils/play.ts";
import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import useMarkBad from "@/components/ui/safety/utils/useMarkBad.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/**
 * Files of the series that are no episode or chapter: openings, trailers, artbooks.
 *
 * @example
 * ```tsx
 * <ExtraFiles page={page} onShare={setSharing} />
 * ```
 */
export default function ExtraFiles({ page, onShare }: { page: SeriesPageModel; onShare: (file: LibraryFile) => void }): ReactNode {
	// Hooks
	const t = useT();
	const play = usePlay();
	const read = useRead();
	const markBad = useMarkBad();
	const { value: safety } = useSettingsSlice("safety");

	// Constants
	const { detail } = page;

	// Functions
	function renderOpen(file: LibraryFile): ReactNode {
		const target = targetOf(detail, file, null);
		const book = bookOf(detail, file, null, t);
		if (book)
			return (
				<MenuItem icon={BookOpenIcon} onClick={(): void => read(book)}>
					{t("reader.action")}
				</MenuItem>
			);
		return (
			target && (
				<MenuItem icon={PlayIcon} onClick={(): void => play(target)}>
					{t("series.menu.watch")}
				</MenuItem>
			)
		);
	}

	return (
		<ul className="m-0 flex list-none flex-col p-0">
			{detail.extras.map((file) => (
				<li key={file.id} className="flex items-center gap-3 rounded-[16px] py-1.5 pr-1 pl-3 hover:bg-foreground/5">
					<span title={file.path} className="min-w-0 flex-1 truncate text-[14px]">
						{file.name}
					</span>
					<span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">
						{file.missing ? t("series.file.missing") : formatSizeBytes(file.bytes)}
					</span>
					<MoreButton name={file.name} busy={file.missing}>
						{renderOpen(file)}
						<MenuItem icon={FolderOpenIcon} onClick={(): void => void revealFiles(file.path, t("series.file.gone"))}>
							{t("series.menu.show")}
						</MenuItem>
						<MenuItem icon={ShareNetworkIcon} onClick={(): void => onShare(file)}>
							{t("series.menu.share")}
						</MenuItem>
						<MenuItem icon={InfoIcon} onClick={(): void => page.inspect({ file, unit: null })}>
							{t("series.details.title")}
						</MenuItem>
						{safety.hashList && (
							<MenuItem icon={ProhibitIcon} onClick={(): void => markBad({ fileId: file.id }, file.name, { key: `file-${file.id}` })}>
								{t("safety.bad.action")}
							</MenuItem>
						)}
					</MoreButton>
				</li>
			))}
		</ul>
	);
}
