import CleanupDialog from "@/components/pages/Library/parts/cleanup/CleanupDialog.tsx";
import TidyDialog from "@/components/pages/Library/parts/tidy/TidyDialog.tsx";
import MoveDialog from "@/components/pages/Library/parts/MoveDialog.tsx";
import PartDialog, { type PartKind } from "../joining/PartDialog.tsx";
import EntryDialog from "../joining/EntryDialog.tsx";
import HistoryDialog from "../HistoryDialog.tsx";

import type { SeriesPageModel } from "../../utils/useSeriesPage.ts";
import type { LibraryFile } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/** What of *More* asks in a dialog. */
export type HeroAsk = PartKind | "move" | "tidy" | "history" | "cleanup" | "entry";

type HeroDialogsProps = {
	page: SeriesPageModel;
	/** A file of the series that is here. */
	file: LibraryFile | null;
	/** The one that is open. */
	asked: HeroAsk | null;
	onClose: () => void;
};

/**
 * The dialogs of *More*. Each stays mounted while it is closed, so it can go away as it came.
 *
 * @example
 * ```tsx
 * <HeroDialogs page={page} file={file} asked={asked} onClose={() => setAsked(null)} />
 * ```
 */
export default function HeroDialogs({ page, file, asked, onClose }: HeroDialogsProps): ReactNode {
	// Constants
	const { mode, series } = page.detail;
	const { seriesId, title } = series;

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onClose();
	}

	return (
		<>
			{seriesId && <TidyDialog mode={mode} open={asked === "tidy"} seriesIds={[seriesId]} onClose={onClose} />}
			{seriesId && <HistoryDialog mode={mode} title={title} open={asked === "history"} seriesId={seriesId} onOpenChange={onOpenChange} />}
			{seriesId && <CleanupDialog mode={mode} open={asked === "cleanup"} onOpenChange={onOpenChange} only={{ seriesId, collectionId: null, name: title }} />}
			<EntryDialog detail={page.detail} open={asked === "entry"} onClose={onClose} />
			<PartDialog page={page} kind={asked === "join" || asked === "split" ? asked : null} onClose={onClose} />
			<MoveDialog mode={mode} folder={file?.path ?? null} items={asked === "move" && page.item ? [page.item] : null} onClose={onClose} />
		</>
	);
}
