import { FIELD_CLASS } from "@/utils/consts/classes.ts";
import { useId, useState, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";

const FIELD = cn(FIELD_CLASS, "h-10 w-full text-[14px]");

/** A control with its name over it, and a hint under it. */
export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }): ReactNode {
	// Hooks
	const id = useId();

	return (
		<div className="flex min-w-0 flex-col gap-2">
			<label htmlFor={id} id={`${id}-label`} className="text-[13px] font-medium text-foreground/85">
				{label}
			</label>
			{children(id)}
			{hint && <p className="text-[12.5px] text-pretty text-muted-foreground">{hint}</p>}
		</div>
	);
}

/** Text saved when you leave it or press Enter, so a name is one change and not one per letter. */
export function TextField({ id, value, placeholder, onSave }: { id: string; value: string; placeholder?: string; onSave: (value: string) => void }): ReactNode {
	// State
	const [draft, setDraft] = useState<string | null>(null);

	return (
		<input
			id={id}
			type="text"
			maxLength={80}
			className={FIELD}
			placeholder={placeholder}
			value={draft ?? value}
			onChange={(event): void => setDraft(event.target.value)}
			onKeyDown={(event): void => {
				// Enter also picks a word while Japanese is being typed: that one is not the end.
				if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur();
			}}
			onBlur={(): void => {
				if (draft !== null && draft.trim() !== value) onSave(draft.trim());
				setDraft(null);
			}}
		/>
	);
}
