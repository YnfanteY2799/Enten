import NoteField from "@/components/pages/Library/parts/NoteField.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { NoteIcon } from "@phosphor-icons/react";
import { CARD } from "./card.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

/**
 * The private note on the series (D-88). Nothing while it is not in the library.
 *
 * @example
 * ```tsx
 * <NoteCard page={page} />
 * ```
 */
export default function NoteCard({ page }: { page: SeriesPageModel }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { item, edits } = page;

	if (!item) return null;
	return (
		<section aria-labelledby="series-note" className={cn(CARD, "p-4")}>
			<h2 id="series-note" className="mb-2.5 flex items-center gap-2.5 text-[14.5px] font-semibold">
				<NoteIcon aria-hidden weight="bold" className="size-4 text-muted-foreground" />
				{t("library.note.title")}
			</h2>
			<NoteField hint key={item.seriesId} note={item.note} onSave={(note): void => edits.change(item, { note })} />
		</section>
	);
}
