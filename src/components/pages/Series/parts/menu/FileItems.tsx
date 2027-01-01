import { ClosedCaptioningIcon, FolderOpenIcon, InfoIcon, ProhibitIcon, ShareNetworkIcon } from "@phosphor-icons/react";
import { MenuItem, MenuRule } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import useMarkBad from "@/components/ui/safety/utils/useMarkBad.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { SeriesPageModel } from "../../utils/useSeriesPage.ts";
import type { LibraryFile, Unit } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type FileItemsProps = {
	page: SeriesPageModel;
	unit: Unit;
	/** Its file, which is here. */
	file: LibraryFile;
	name: string;
	onShare: (file: LibraryFile) => void;
};

/**
 * The part of the menu of an episode, chapter or volume that is about its file.
 *
 * @example
 * ```tsx
 * <FileItems page={page} unit={unit} file={file} name="Frieren episode 9" onShare={setSharing} />
 * ```
 */
export default function FileItems({ page, unit, file, name, onShare }: FileItemsProps): ReactNode {
	// Hooks
	const t = useT();
	const { value: safety } = useSettingsSlice("safety");
	const markBad = useMarkBad();

	return (
		<>
			<MenuRule />
			<MenuItem icon={FolderOpenIcon} onClick={(): void => void revealFiles(file.path, t("series.file.gone"))}>
				{t("series.menu.show")}
			</MenuItem>
			{page.detail.mode === "anime" && (
				<MenuItem icon={ClosedCaptioningIcon} onClick={(): void => page.addSubtitles(unit, file)}>
					{t("series.subtitle.action")}
				</MenuItem>
			)}
			<MenuItem icon={ShareNetworkIcon} onClick={(): void => onShare(file)}>
				{t("series.menu.share")}
			</MenuItem>
			<MenuItem icon={InfoIcon} onClick={(): void => page.inspect({ file, unit })}>
				{t("series.details.title")}
			</MenuItem>
			{safety.hashList && (
				<MenuItem icon={ProhibitIcon} onClick={(): void => markBad({ fileId: file.id }, name, { key: `file-${file.id}` })}>
					{t("safety.bad.action")}
				</MenuItem>
			)}
		</>
	);
}
