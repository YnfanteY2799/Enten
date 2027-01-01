import { ShareNetworkIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { PILL } from "./card.ts";

import type { LibraryFile, LibraryShare } from "@/api/Library/index.ts";
import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ShareFile } from "../utils/share.ts";
import type { ReactNode } from "react";

type ShareButtonProps = {
	page: SeriesPageModel;
	/** Every file of the series that is here. */
	files: ReadonlyArray<ShareFile>;
	/** What of it is shared now. */
	shares: ReadonlyArray<LibraryShare>;
	onShare: (file: LibraryFile) => void;
};

/**
 * *Share* in the hero. It opens with a file that is shared already, else with the one of the episode that is picked. Nothing when none is here.
 *
 * @example
 * ```tsx
 * <ShareButton page={page} files={files} shares={shares} onShare={share} />
 * ```
 */
export default function ShareButton({ page, files, shares, onShare }: ShareButtonProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const sharesNow = shares.length > 0;
	const first =
		files.find(({ file }) => shares.some(({ fileIds }) => fileIds.includes(file.id))) ??
		files.find(({ file }) => file.id === page.selected?.file?.id) ??
		files[0];

	return (
		first && (
			<button type="button" data-share onClick={(): void => onShare(first.file)} className={cn(FOCUS_RING, PILL)}>
				<ShareNetworkIcon aria-hidden weight={sharesNow ? "fill" : "bold"} className={cn("size-4.5", sharesNow && "text-primary")} />
				{t(sharesNow ? "series.share.now" : "series.share.action")}
			</button>
		)
	);
}
