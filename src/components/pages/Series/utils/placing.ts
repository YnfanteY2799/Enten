import { LIBRARY_KEY, placementSet } from "@/api/Library/index.ts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { unitName } from "@/components/pages/Library/utils/words.ts";

import type { UseMutationResult } from "@tanstack/react-query";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { UnitKind } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

export type Placing = {
	hostId: number;
	piece: { unitId: number } | { guestId: number };
	name: string;
	/** `null`: out of its place. */
	after: number | null;
	/** Where it was, for *Undo*. */
	was: { hostId: number; after: number } | null;
	kind: UnitKind;
};

/** "after E12", "before the first one". */
export function placeName(after: number, kind: UnitKind, t: IntlState["t"]): string {
	return after === 0 ? t("series.place.first") : t("series.place.after", { unit: unitName({ kind, number: after }, t) });
}

/**
 * Gives something its place, or takes it out, and says so with an *Undo*.
 *
 * @example
 * ```ts
 * const { mutate } = usePlacing("anime", onClose);
 * ```
 */
export default function usePlacing(mode: Mode, onDone?: () => void): UseMutationResult<void, unknown, Placing> {
	// Hooks
	const t = useT();
	const client = useQueryClient();

	// Functions
	function reload(): Promise<void> {
		return client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
	}

	function failed(cause: unknown): void {
		showToast({ key: "series-place", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
	}

	return useMutation({
		mutationFn: ({ hostId, piece, after }: Placing) => placementSet(hostId, piece, after),
		onError: failed,
		onSuccess: (_, { hostId, piece, name, after, was, kind }) => {
			onDone?.();
			showToast({
				key: "series-place",
				tone: "done",
				text: after === null ? t("series.place.out", { name }) : t("series.place.did", { name, place: placeName(after, kind, t) }),
				undo: () =>
					void placementSet(was?.hostId ?? hostId, piece, was?.after ?? null)
						.catch(failed)
						.then(reload),
			});
			return reload();
		},
	});
}
