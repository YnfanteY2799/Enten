import { leftOutWord, mergeLeftOut, MOST_LEFT_OUT, splitLeftOut } from "../utils/leftOut.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { XIcon } from "@phosphor-icons/react";
import { useState, type KeyboardEvent, type ReactNode } from "react";

type LeaveOutProps = {
	words: ReadonlyArray<string>;
	onChange: (next: Array<string>) => void;
};

/**
 * What the results leave out (F188): a chip for each, and a box to add one. `-720p` typed in the search box ends up here too.
 *
 * @example
 * ```tsx
 * <LeaveOut words={filters.exclude ?? []} onChange={(exclude) => onChange({ ...filters, exclude })} />
 * ```
 */
export default function LeaveOut({ words, onChange }: LeaveOutProps): ReactNode {
	// State
	const [draft, setDraft] = useState<string>("");

	// Hooks
	const t = useT();

	// Functions
	function add(): void {
		const { words: rest, leftOut } = splitLeftOut(draft);
		const next = mergeLeftOut(words, [...leftOut, leftOutWord(leftOut.length > 0 ? rest : draft)]);
		setDraft("");
		if (next.length !== words.length) onChange(next);
	}

	function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
		if (event.nativeEvent.isComposing) return;
		if (event.key === "Enter" || event.key === ",") {
			event.preventDefault();
			add();
		} else if (event.key === "Backspace" && draft === "" && words.length > 0) {
			onChange(words.slice(0, -1));
		}
	}

	return (
		<fieldset aria-label={t("search.leaveOut")} className="m-0 flex min-w-0 flex-wrap items-center gap-1.5 border-0 p-0">
			{words.map((word) => (
				<span
					key={word}
					className="inline-flex h-8 max-w-48 items-center rounded-full border border-primary/35 bg-primary/12 text-[13px] font-medium text-foreground"
				>
					<span title={word} className="truncate pl-3">
						−{word}
					</span>
					<button
						type="button"
						aria-label={t("search.leaveOut.remove", { word })}
						onClick={(): void => onChange(words.filter((one) => one !== word))}
						className="grid h-full shrink-0 place-items-center rounded-r-full pr-2.5 pl-1.5 text-foreground/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
					>
						<XIcon aria-hidden weight="bold" className="size-3" />
					</button>
				</span>
			))}
			{words.length < MOST_LEFT_OUT && (
				<input
					value={draft}
					spellCheck={false}
					autoComplete="off"
					aria-label={t("search.leaveOut")}
					title={t("search.leaveOut.hint")}
					placeholder={t("search.leaveOut.short")}
					onKeyDown={onKeyDown}
					onBlur={add}
					onChange={(event): void => setDraft(event.target.value)}
					className={cn(
						"h-8 w-28 rounded-full border bg-card/75 px-3 text-[13px] text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
						draft.trim() ? "border-primary/35 bg-primary/12" : "border-border/80",
					)}
				/>
			)}
		</fieldset>
	);
}
