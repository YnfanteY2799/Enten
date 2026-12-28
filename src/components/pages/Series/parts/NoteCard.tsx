import NoteField from "@/components/pages/Library/parts/NoteField.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { NoteIcon } from "@phosphor-icons/react";
import FoldCard from "./FoldCard.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { SideColumn } from "../utils/useSideColumn.ts";
import type { ReactNode } from "react";

/**
 * The private note on the series (D-88). Nothing while it is not in the library.
 *
 * @example
 * ```tsx
 * <NoteCard page={page} side={side} />
 * ```
 */
export default function NoteCard({ page, side }: { page: SeriesPageModel; side: SideColumn }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { item, edits } = page;

	if (!item) return null;
	return (
		<FoldCard id="note" side={side} icon={NoteIcon} title={t("library.note.title")} summary={item.note ?? undefined}>
			<NoteField hint key={item.seriesId} note={item.note} onSave={(note): void => edits.change(item, { note })} />
		</FoldCard>
	);
}
