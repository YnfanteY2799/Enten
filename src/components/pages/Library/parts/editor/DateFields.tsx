import { dayOf, momentOf } from "../../utils/days.ts";
import { FIELD_CLASS } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useId, useState, type ReactNode } from "react";

import type { LibraryChange, LibraryItem } from "@/api/Library/index.ts";

type Which = "startedAt" | "completedAt";

/**
 * When the series was started and finished. A date is saved when its field is left; one that cannot be is said, and is not saved.
 *
 * @example
 * ```tsx
 * <DateFields item={item} onSave={(change) => edits.change(item, change)} />
 * ```
 */
export default function DateFields({ item, onSave }: { item: LibraryItem; onSave: (change: LibraryChange) => void }): ReactNode {
	// State
	const [draft, setDraft] = useState<{ which: Which; day: string } | null>(null);
	const [wrong, setWrong] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const id = useId();

	// Functions
	function save(): void {
		if (draft === null) return;
		const { which, day } = draft;
		if (day === dayOf(item[which])) {
			setDraft(null);
			setWrong(false);
			return;
		}
		const picked = momentOf(day);
		if (picked === null) {
			setDraft(null);
			setWrong(false);
			if (day === "") onSave({ [which]: null });
			return;
		}
		const { startedAt, completedAt } = item;
		// Finished on the day it was started: not earlier than the hour it was started.
		const at = which === "completedAt" && startedAt !== null && day === dayOf(startedAt) ? Math.max(picked, startedAt) : picked;
		const [from, to] = which === "startedAt" ? [at, completedAt] : [startedAt, at];
		const backwards = from !== null && to !== null && to < from;
		setWrong(backwards);
		if (backwards) return;
		setDraft(null);
		onSave({ [which]: at });
	}

	function renderField(which: Which): ReactNode {
		return (
			<div className="min-w-0 flex-1 basis-40">
				<label htmlFor={`${id}-${which}`} className="mb-1.5 block text-[13.5px] font-semibold">
					{t(`library.editor.${which}`)}
				</label>
				<input
					type="date"
					onBlur={save}
					min="1970-01-01"
					id={`${id}-${which}`}
					max={dayOf(Date.now())}
					aria-invalid={wrong && draft?.which === which}
					aria-describedby={wrong ? `${id}-wrong` : undefined}
					value={draft?.which === which ? draft.day : dayOf(item[which])}
					onChange={(event): void => setDraft({ which, day: event.target.value })}
					onKeyDown={(event): void => {
						if (event.key === "Enter") save();
					}}
					className={cn(
						FIELD_CLASS,
						"h-10 w-full text-[13.5px] tabular-nums scheme-light dark:scheme-dark",
						wrong && draft?.which === which && "border-destructive",
					)}
				/>
			</div>
		);
	}

	return (
		<div>
			<div className="flex flex-wrap gap-3">
				{renderField("startedAt")}
				{renderField("completedAt")}
			</div>
			{wrong && (
				<p id={`${id}-wrong`} role="alert" className="mt-2 text-[13px] text-destructive">
					{t("library.editor.backwards")}
				</p>
			)}
		</div>
	);
}
