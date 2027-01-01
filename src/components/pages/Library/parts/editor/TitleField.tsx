import { anilistTitle } from "../../utils/shelf.ts";
import { FIELD_CLASS, FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useId, useState, type ReactNode } from "react";

import type { LibraryItem } from "@/api/Library/index.ts";

/** As `library_set` takes it. */
const MOST_LETTERS = 200;

/**
 * The user's own title. Empty is AniList's, which stands in the field in grey. Saved when the field is left.
 *
 * @example
 * ```tsx
 * <TitleField item={item} onSave={(title) => edits.change(item, { title })} />
 * ```
 */
export default function TitleField({ item, onSave }: { item: LibraryItem; onSave: (title: string | null) => void }): ReactNode {
	// State
	const [draft, setDraft] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const id = useId();

	// Constants
	const { titleUser } = item;
	const official = anilistTitle(item);

	// Functions
	function save(): void {
		if (draft === null) return;
		const typed = draft.trim();
		const next = typed === "" || typed === official ? null : typed;
		setDraft(null);
		if (next !== titleUser) onSave(next);
	}

	return (
		<div>
			<div className="mb-1.5 flex items-center justify-between gap-3">
				<label htmlFor={id} className="text-[13.5px] font-semibold">
					{t("library.editor.title")}
				</label>
				{titleUser !== null && (
					<button
						type="button"
						onClick={(): void => onSave(null)}
						className={cn(FOCUS_RING, "rounded-md text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline")}
					>
						{t("library.editor.title.back")}
					</button>
				)}
			</div>
			<input
				id={id}
				type="text"
				onBlur={save}
				autoComplete="off"
				placeholder={official}
				maxLength={MOST_LETTERS}
				aria-describedby={`${id}-hint`}
				value={draft ?? titleUser ?? ""}
				onChange={(event): void => setDraft(event.target.value)}
				onKeyDown={(event): void => {
					if (event.key === "Enter" && !event.nativeEvent.isComposing) save();
				}}
				className={cn(FIELD_CLASS, "h-10 w-full text-[14px]")}
			/>
			<p id={`${id}-hint`} className="mt-1.5 text-[12.5px] text-pretty text-muted-foreground">
				{t("library.editor.title.hint")}
			</p>
		</div>
	);
}
