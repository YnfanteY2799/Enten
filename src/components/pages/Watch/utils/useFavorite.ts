import { favoriteSet, seriesDetailOptions } from "@/api/Library/index.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQueryClient } from "@tanstack/react-query";
import { showToast } from "@/stores/undoStore.ts";

/**
 * The heart of the series that plays. It is shown at once, and put back when Enten cannot write it.
 *
 * @example
 * ```ts
 * const setFavorite = useFavorite(state?.seriesId ?? null);
 * ```
 */
export default function useFavorite(seriesId: number | null): (on: boolean) => Promise<void> {
	// Hooks
	const t = useT();
	const client = useQueryClient();

	// Functions
	async function setFavorite(on: boolean): Promise<void> {
		if (!seriesId) return;
		const { queryKey } = seriesDetailOptions("anime", seriesId);
		client.setQueryData(queryKey, (prev) => prev && { ...prev, favorite: on });
		try {
			await favoriteSet("anime", seriesId, on);
		} catch (cause) {
			client.setQueryData(queryKey, (prev) => prev && { ...prev, favorite: !on });
			showToast({ key: "watch", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	return setFavorite;
}
