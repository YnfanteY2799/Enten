import { LIBRARY_KEY, cleanupSet, type CleanupRule, type CleanupScope } from "@/api/Library/index.ts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";

import type { UseMutationResult } from "@tanstack/react-query";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { Mode } from "@/types/common.ts";

/** What a rule is for, with its name. The one for all has none. */
export type CleanupTarget = CleanupScope & { name: string | null };

export const EVERYTHING: CleanupTarget = { seriesId: null, collectionId: null, name: null };

/** What a new rule starts with. */
export const USUAL: CleanupRule = { never: false, days: 7, keep: 2 };

export function sameScope(a: CleanupScope, b: CleanupScope): boolean {
	return a.seriesId === b.seriesId && a.collectionId === b.collectionId;
}

/** "7 days after you watched them, the last 2 stay", "Nothing goes". */
export function ruleText({ never, days, keep }: CleanupRule, mode: Mode, t: IntlState["t"]): string {
	return never ? t("library.cleanup.never.line") : t("library.cleanup.rule", { mode, days, keep });
}

export type CleanupChange = { target: CleanupTarget; rule: CleanupRule | null; was: CleanupRule | null };

/**
 * Saves a rule or takes it away, and says so with an *Undo*. The first files go two minutes later, so *Undo* is always in time.
 *
 * @example
 * ```ts
 * const { mutate } = useCleanupSet("anime", back);
 * ```
 */
export default function useCleanupSet(mode: Mode, onDone: () => void): UseMutationResult<null, unknown, CleanupChange> {
	// Hooks
	const t = useT();
	const client = useQueryClient();

	// Functions
	function reload(): Promise<void> {
		return client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode, "cleanup"] });
	}

	function failed(cause: unknown): void {
		showToast({ key: "cleanup", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
	}

	return useMutation({
		mutationFn: ({ target: { seriesId, collectionId }, rule }: CleanupChange) => cleanupSet(mode, { seriesId, collectionId }, rule),
		onError: failed,
		onSuccess: (_, { target: { seriesId, collectionId, name }, rule, was }) => {
			onDone();
			showToast({
				key: "cleanup",
				tone: "done",
				text: t(rule ? "library.cleanup.saved" : "library.cleanup.removed", { name: name ?? t("library.cleanup.all", { mode }) }),
				undo: () => void cleanupSet(mode, { seriesId, collectionId }, was).catch(failed).then(reload),
			});
			return reload();
		},
	});
}
