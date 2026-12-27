import CategoryPopover from "@/components/pages/Library/parts/categories/CategoryPopover.tsx";
import useCategories from "@/components/pages/Library/utils/useCategories.ts";
import { isIn } from "@/components/pages/Library/utils/categories.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { BooksIcon } from "@phosphor-icons/react";
import { PILL } from "./card.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

/**
 * The categories the series is in (D-88), and the list to change them. Nothing while it is not in the library.
 *
 * @example
 * ```tsx
 * <CategoriesButton page={page} />
 * ```
 */
export default function CategoriesButton({ page }: { page: SeriesPageModel }): ReactNode {
	// Hooks
	const t = useT();
	const { item, edits, detail } = page;
	const { categories } = useCategories(detail.mode);

	// Constants
	const names = item ? categories.filter(({ id }) => isIn(item, id)).map(({ name }) => name) : [];
	const [first] = names;

	if (!item) return null;
	return (
		<CategoryPopover
			mode={detail.mode}
			items={[item]}
			edits={edits}
			className={cn(FOCUS_RING, PILL)}
			label={first ? `${t("library.cat.title")}: ${names.join(", ")}` : t("library.cat.title")}
		>
			<BooksIcon aria-hidden weight={first ? "fill" : "bold"} className={cn("size-4.5", first && "text-primary")} />
			<span className="max-w-44 truncate">{first ?? t("library.cat.title")}</span>
			{names.length > 1 && <span className="tabular-nums opacity-70">+{names.length - 1}</span>}
		</CategoryPopover>
	);
}
