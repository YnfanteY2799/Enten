import { MOST_CATEGORIES, share } from "../../utils/categories.ts";
import { FIELD_CLASS, FOCUS_RING } from "@/utils/consts/classes.ts";
import { useState, type ReactNode, type SyntheticEvent } from "react";
import { CheckIcon, MinusIcon } from "@phosphor-icons/react";
import useCategories from "../../utils/useCategories.ts";
import { SHELF_NAME_MAX } from "../../utils/choices.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { LibraryEdits } from "../../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

export type CategoryPicksProps = {
	mode: Mode;
	/** Whose categories these are. With several, a box says when only some are in. */
	items: ReadonlyArray<LibraryItem>;
	edits: Pick<LibraryEdits, "putIn">;
};

/**
 * The categories as boxes to tick, for one series or for several at once, and a field for a new one that they go in at once.
 *
 * @example
 * ```tsx
 * <CategoryPicks mode="anime" items={[item]} edits={edits} />
 * ```
 */
export default function CategoryPicks({ mode, items, edits }: CategoryPicksProps): ReactNode {
	// State
	const [draft, setDraft] = useState<string>("");
	const [problem, setProblem] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const { categories, create } = useCategories(mode);

	// Constants
	const typed = draft.trim();

	// Functions
	async function onSubmit(event: SyntheticEvent<HTMLFormElement>): Promise<void> {
		event.preventDefault();
		if (typed === "") return;
		// Typed with other capitals it is still the one there is.
		const made = categories.find(({ name }) => name.toLowerCase() === typed.toLowerCase()) ?? (await create(typed));
		if (typeof made === "string") {
			setProblem(made);
			return;
		}
		setDraft("");
		edits.putIn(items, made, true);
	}

	return (
		<div data-category-picks>
			{categories.length > 0 && (
				<fieldset aria-label={t("library.cat.title")} className="m-0 mb-2.5 flex max-h-60 min-w-0 flex-col overflow-y-auto border-0 p-0.5">
					{categories.map((category) => {
						const state = share(items, category.id);
						return (
							<label
								key={category.id}
								className="flex h-8.5 shrink-0 cursor-pointer items-center gap-2.5 rounded-xl px-2 text-[13.5px] font-medium hover:bg-foreground/7 has-focus-visible:ring-2 has-focus-visible:ring-ring"
							>
								<input
									type="checkbox"
									checked={state === true}
									ref={(box): void => {
										if (box) box.indeterminate = state === "some";
									}}
									onChange={(): void => edits.putIn(items, category, state !== true)}
									className="sr-only"
								/>
								<span
									aria-hidden
									className={cn(
										"grid size-4.5 shrink-0 place-items-center rounded-[6px] border transition-colors",
										state === false ? "border-foreground/35" : "border-primary bg-primary text-primary-foreground",
									)}
								>
									{state === true && <CheckIcon weight="bold" className="size-3" />}
									{state === "some" && <MinusIcon weight="bold" className="size-3" />}
								</span>
								<span className="min-w-0 truncate">{category.name}</span>
							</label>
						);
					})}
				</fieldset>
			)}
			{categories.length < MOST_CATEGORIES && (
				<form onSubmit={(event): void => void onSubmit(event)} className="flex gap-2">
					<input
						type="text"
						value={draft}
						autoComplete="off"
						maxLength={SHELF_NAME_MAX}
						aria-label={t("library.cat.new")}
						placeholder={t("library.cat.new")}
						onChange={(event): void => {
							setDraft(event.target.value);
							setProblem(null);
						}}
						className={cn(FIELD_CLASS, "min-w-0 flex-1")}
					/>
					<button
						type="submit"
						disabled={typed === ""}
						className={cn(FOCUS_RING, "h-8 rounded-full bg-foreground px-3.5 text-[13px] font-semibold text-background disabled:opacity-40")}
					>
						{t("library.cat.add")}
					</button>
				</form>
			)}
			{problem && (
				<p role="alert" className="mt-2 text-[12.5px] text-destructive">
					{problem}
				</p>
			)}
		</div>
	);
}
