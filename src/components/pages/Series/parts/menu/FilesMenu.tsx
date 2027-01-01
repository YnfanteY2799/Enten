import { SubtitlesIcon, BroomIcon, FolderOpenIcon, FolderSimpleIcon, TextAaIcon } from "@phosphor-icons/react";
import { MenuItem, SubMenu } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { SeriesPageModel } from "../../utils/useSeriesPage.ts";
import type { LibraryFile } from "@/api/Library/index.ts";
import type { HeroAsk } from "./HeroDialogs.tsx";
import type { ReactNode } from "react";

type FilesMenuProps = {
	page: SeriesPageModel;
	file: LibraryFile | null;
	/** There is another folder of the library to move to. */
	canMove: boolean;
	onAsk: (what: HeroAsk) => void;
};

/**
 * *Files*: what is done with the files of a series. Nothing when there are none, and it is not in the library.
 *
 * @example
 * ```tsx
 * <FilesMenu page={page} file={file} canMove onAsk={setAsked} />
 * ```
 */
export default function FilesMenu({ page, file, canMove, onAsk }: FilesMenuProps): ReactNode {
	// Hooks
	const t = useT();

	if (!file && !page.item) return null;
	return (
		<SubMenu icon={FolderSimpleIcon} label={t("series.more.files")}>
			{file && (
				<MenuItem icon={FolderOpenIcon} onClick={(): void => void revealFiles(file.path, t("series.file.gone"))}>
					{t("series.more.folder")}
				</MenuItem>
			)}
			{page.addSeason && (
				<MenuItem icon={SubtitlesIcon} onClick={page.addSeason}>
					{t("series.subtitle.seasonAction")}
				</MenuItem>
			)}
			{file && page.detail.series.seriesId && (
				<MenuItem icon={TextAaIcon} onClick={(): void => onAsk("tidy")}>
					{t("library.tidy.title")}
				</MenuItem>
			)}
			{file && page.item && canMove && (
				<MenuItem icon={FolderSimpleIcon} onClick={(): void => onAsk("move")}>
					{t("library.move.action")}
				</MenuItem>
			)}
			{page.item && (
				<MenuItem icon={BroomIcon} onClick={(): void => onAsk("cleanup")}>
					{t("library.cleanup.action")}
				</MenuItem>
			)}
		</SubMenu>
	);
}
