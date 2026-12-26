import { FolderOpenIcon, ShareNetworkIcon } from "@phosphor-icons/react";
import { MenuItem, MoreButton } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { LibraryFile } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/**
 * Files of the series that are no episode or chapter: openings, trailers, artbooks.
 *
 * @example
 * ```tsx
 * <ExtraFiles files={detail.extras} onShare={setSharing} />
 * ```
 */
export default function ExtraFiles({ files, onShare }: { files: ReadonlyArray<LibraryFile>; onShare: (file: LibraryFile) => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<ul className="m-0 flex list-none flex-col p-0">
			{files.map((file) => (
				<li key={file.id} className="flex items-center gap-3 rounded-[16px] py-1.5 pr-1 pl-3 hover:bg-foreground/5">
					<span title={file.path} className="min-w-0 flex-1 truncate text-[14px]">
						{file.name}
					</span>
					<span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">
						{file.missing ? t("series.file.missing") : formatSizeBytes(file.bytes)}
					</span>
					<MoreButton name={file.name} busy={file.missing}>
						<MenuItem icon={FolderOpenIcon} onClick={(): void => void revealFiles(file.path, t("series.file.gone"))}>
							{t("series.menu.show")}
						</MenuItem>
						<MenuItem icon={ShareNetworkIcon} onClick={(): void => onShare(file)}>
							{t("series.menu.share")}
						</MenuItem>
					</MoreButton>
				</li>
			))}
		</ul>
	);
}
