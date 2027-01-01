import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { SourcePrefs } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

type SourceCategoriesProps = {
	prefs: SourcePrefs;
	disabled: boolean;
	onChange: (categories: Array<string>) => void;
};

/**
 * Which of the source's categories are asked. Nothing for a source with one, or none.
 *
 * @example
 * ```tsx
 * <SourceCategories prefs={prefs} disabled={false} onChange={(categories) => patch({ categories })} />
 * ```
 */
export default function SourceCategories({ prefs, disabled, onChange }: SourceCategoriesProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const choices = prefs.categoryChoices ?? [];
	const chosen = new Set(prefs.categories);
	/** What Search asks while nothing is picked: the manifest's default, else its first. */
	const fallback = choices.find((choice) => choice.default) ?? choices[0];

	// Functions
	function toggleCategory(id: string): void {
		const picked = new Set(chosen);
		if (!picked.delete(id)) picked.add(id);
		// Kept in the manifest's order, like the backend stores them.
		onChange(choices.map((choice) => choice.id).filter((one) => picked.has(one)));
	}

	if (choices.length < 2) return null;
	return (
		<div data-test="sheet-categories">
			<div className="mb-1.5 text-[14px] font-medium">{t("sources.sheet.prefs.categories")}</div>
			<div className="flex flex-wrap gap-1.5">
				{choices.map((choice) => {
					const on = chosen.has(choice.id);
					return (
						<button
							key={choice.id}
							type="button"
							disabled={disabled}
							aria-pressed={on}
							onClick={(): void => toggleCategory(choice.id)}
							className={cn(
								"h-8 rounded-full px-3 text-[12.5px] font-medium ring-1 transition-colors disabled:opacity-50",
								on ? "bg-primary text-primary-foreground ring-primary" : "bg-foreground/[0.03] text-foreground/80 ring-border/70 hover:bg-foreground/[0.06]",
							)}
						>
							{choice.label}
						</button>
					);
				})}
			</div>
			<p className="mt-1.5 text-[12.5px] text-muted-foreground">
				{prefs.categories.length === 0
					? t("sources.sheet.prefs.categoriesNone", { label: fallback?.label ?? "" })
					: t("sources.sheet.prefs.categoriesSome", { count: prefs.categories.length })}
			</p>
		</div>
	);
}
