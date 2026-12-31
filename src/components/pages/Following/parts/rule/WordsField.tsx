import { FIELD_CLASS, FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";
import { XIcon } from "@phosphor-icons/react";

type WordsFieldProps = {
	words: ReadonlyArray<string>;
	onChange: (words: Array<string>) => void;
	/** Also the field's accessible name. */
	label: string;
	hint?: string;
	placeholder: string;
};

/**
 * Words or names, one at a time: Enter adds what is typed, and so does leaving the field.
 *
 * @example
 * ```tsx
 * <WordsField label="Not with" placeholder="Add a word" words={prefs.wordsOut} onChange={(wordsOut) => patch({ wordsOut })} />
 * ```
 */
export default function WordsField({ words, onChange, label, hint, placeholder }: WordsFieldProps): ReactNode {
	// State
	const [draft, setDraft] = useState<string>("");

	// Hooks
	const t = useT();

	// Functions
	function add(): void {
		const clean = draft.trim();
		if (clean !== "" && !words.includes(clean)) onChange([...words, clean]);
		setDraft("");
	}

	return (
		<div className="border-b border-border/50 py-3.5 last:border-b-0">
			<p aria-hidden className="text-[13.5px] font-medium">
				{label}
			</p>
			{hint && <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{hint}</p>}
			<div className="mt-2 flex flex-wrap items-center gap-2">
				{words.map((word) => (
					<span key={word} className="inline-flex h-8 max-w-full items-center gap-1 rounded-full bg-foreground/6 pr-1 pl-3 text-[13px] font-medium">
						<span className="truncate">{word}</span>
						<button
							type="button"
							aria-label={t("rules.remove", { name: word })}
							onClick={(): void => onChange(words.filter((one) => one !== word))}
							className={cn(FOCUS_RING, "grid size-6 shrink-0 place-items-center rounded-full text-foreground/60 hover:bg-foreground/10 hover:text-foreground")}
						>
							<XIcon aria-hidden weight="bold" className="size-3" />
						</button>
					</span>
				))}
				<input
					type="text"
					value={draft}
					maxLength={120}
					onBlur={add}
					autoComplete="off"
					spellCheck={false}
					aria-label={label}
					placeholder={placeholder}
					className={cn(FIELD_CLASS, "w-52")}
					onChange={(event): void => setDraft(event.target.value)}
					onKeyDown={(event): void => {
						if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
						// The form around it is not finished.
						event.preventDefault();
						add();
					}}
				/>
			</div>
		</div>
	);
}
