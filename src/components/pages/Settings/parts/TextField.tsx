import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";

import { FIELD_CLASS } from "@/utils/consts/classes.ts";

type TextFieldProps = {
	value: string;
	/** Fires on blur / Enter, only when the text changed — not on every keystroke. */
	onCommit: (value: string) => void;
	ariaLabel: string;
	type?: "text" | "password" | "url";
	placeholder?: string;
	disabled?: boolean;
	className?: string;
};

/**
 * Text input that edits a local draft and commits once. Settings writes restart the engine, so per-keystroke saves would thrash it.
 *
 * Trap: after a commit the field shows `value` again. A write-only field (a password) passes `value=""` and clears itself.
 *
 * @example
 * ```tsx
 * <TextField ariaLabel="Host" value={proxy.host} onCommit={(host): void => patch({ host })} />
 * ```
 */
export default function TextField({ value, onCommit, ariaLabel, type = "text", placeholder, disabled = false, className }: TextFieldProps): ReactNode {
	// State
	const [draft, setDraft] = useState<string | null>(null);

	// Functions
	function commit(): void {
		if (draft !== null && draft !== value) onCommit(draft);
		setDraft(null);
	}

	return (
		<input
			type={type}
			aria-label={ariaLabel}
			value={draft ?? value}
			placeholder={placeholder}
			disabled={disabled}
			autoComplete="off"
			spellCheck={false}
			className={cn(FIELD_CLASS, "w-56", className)}
			onChange={(event): void => setDraft(event.target.value)}
			onBlur={commit}
			onKeyDown={(event): void => {
				// Enter also picks a word while Japanese is being typed: that one is not the end.
				if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur();
			}}
		/>
	);
}
