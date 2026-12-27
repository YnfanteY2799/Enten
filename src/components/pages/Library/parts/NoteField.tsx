import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

type NoteFieldProps = {
	note: string | null;
	onSave: (note: string | null) => void;
	/** Says under the field that nobody else sees it. */
	hint?: boolean;
	/** The name stands over the field. Else only screen readers get it. */
	titled?: boolean;
	className?: string;
};

/** As `library_set` takes it. */
const MOST_LETTERS = 2000;
/** From here on it says how many are left. */
const FEW_LEFT = 200;
/** It is saved once the typing stops for this long. */
const TYPING_MS = 600;

/**
 * The private note on a series (D-88). It grows with what is in it, and is saved while you type.
 *
 * Trap: what is typed stays in here until the field is left. The answer to a save is the note without the space at its end, and would take away the
 * space between two words.
 *
 * @example
 * ```tsx
 * <NoteField titled note={item.note} onSave={(note) => edits.change(item, { note })} />
 * ```
 */
export default function NoteField({ note, onSave, hint = false, titled = false, className }: NoteFieldProps): ReactNode {
	// Refs
	const timerRef = useRef<number | undefined>(undefined);
	/** What is typed and not saved yet. */
	const waitingRef = useRef<(() => void) | null>(null);

	// State
	const [draft, setDraft] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const id = useId();

	// Constants
	const text = draft ?? note ?? "";
	const left = MOST_LETTERS - text.length;

	// Functions
	function flush(): void {
		window.clearTimeout(timerRef.current);
		const save = waitingRef.current;
		waitingRef.current = null;
		save?.();
	}

	function type(next: string): void {
		const clean = next.trim() === "" ? null : next.trimEnd();
		setDraft(next);
		window.clearTimeout(timerRef.current);
		waitingRef.current = clean === note ? null : (): void => onSave(clean);
		timerRef.current = window.setTimeout(flush, TYPING_MS);
	}

	// Effects
	// A dialog can close, or go on to the next series, before the typing stopped.
	useEffect(
		() => (): void => {
			window.clearTimeout(timerRef.current);
			waitingRef.current?.();
			waitingRef.current = null;
		},
		[],
	);

	return (
		<div className={className}>
			<label htmlFor={id} className={titled ? "mb-1.5 block text-[13.5px] font-semibold" : "sr-only"}>
				{t("library.note.title")}
			</label>
			<textarea
				id={id}
				rows={2}
				value={text}
				data-note-field
				maxLength={MOST_LETTERS}
				placeholder={t("library.note.write")}
				aria-describedby={hint || left < FEW_LEFT ? `${id}-hint` : undefined}
				onChange={(event): void => type(event.target.value)}
				onBlur={(): void => {
					flush();
					setDraft(null);
				}}
				className={cn(
					FOCUS_RING,
					"block field-sizing-content max-h-56 min-h-18 w-full resize-none [scrollbar-width:thin] rounded-[16px] border border-border/70 bg-foreground/3 px-3.5 py-2.5 text-[14px] leading-relaxed placeholder:text-muted-foreground",
				)}
			/>
			{(hint || left < FEW_LEFT) && (
				<p id={`${id}-hint`} className="mt-1.5 text-[12.5px] text-muted-foreground tabular-nums">
					{left < FEW_LEFT ? t("library.note.left", { count: left }) : t("library.note.hint")}
				</p>
			)}
		</div>
	);
}
