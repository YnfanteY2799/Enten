import { hiddenOptions, type Category } from "@/api/Library/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQueryClient } from "@tanstack/react-query";
import { showToast } from "@/stores/undoStore.ts";

import type { Mode } from "@/types/common.ts";

/**
 * Hides a category behind the lock, or stops hiding it (D-93), and says where it went.
 *
 * `leave`: called when the category on screen is about to go out of sight.
 *
 * @example
 * ```ts
 * const veil = useVeil(mode, cats.change, () => open("all"));
 * await veil(category, true);
 * ```
 */
export default function useVeil(
	mode: Mode,
	change: (category: Category, next: { hidden: boolean }) => Promise<void>,
	leave: () => void,
): (category: Category, hidden: boolean) => Promise<void> {
	// Hooks
	const t = useT();
	const client = useQueryClient();

	return async (category, hidden) => {
		const { name } = category;
		const status = await client.fetchQuery(hiddenOptions(mode)).catch(() => null);
		// Shown already: it stays where it is until Enten locks.
		const goes = hidden && status !== null && !status.shown;
		if (goes) leave();
		await change(category, { hidden });
		const text = hidden ? (goes ? "library.hidden.gone" : status?.pin ? "library.hidden.later" : "library.hidden.noPin") : "library.hidden.not";
		showToast({ key: `category-hidden-${String(category.id)}`, text: t(text, { name }), undo: () => void change(category, { hidden: !hidden }) });
	};
}
