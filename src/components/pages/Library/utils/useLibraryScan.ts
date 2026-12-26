import { LIBRARY_KEY, libraryScan, type ScanSummary } from "@/api/Library/index.ts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";

import type { Mode } from "@/types/common.ts";

type LibraryScan = {
	scan: () => void;
	scanning: boolean;
	/** The last *Scan now* could not reach this mode's folder. Nothing in it was marked missing. */
	offline: boolean;
};

/**
 * *Scan now* for one mode, and what it found, in a toast.
 *
 * @example
 * ```ts
 * const { scan, scanning, offline } = useLibraryScan(mode);
 * ```
 */
export default function useLibraryScan(mode: Mode): LibraryScan {
	// Hooks
	const { t, intl } = useIntl();
	const client = useQueryClient();
	const { mutate, isPending, data, variables } = useMutation({
		mutationFn: (scanned: Mode) => libraryScan(scanned),
		onSuccess: (found, scanned) => {
			void client.invalidateQueries({ queryKey: [LIBRARY_KEY, scanned] });
			if (!found.offline.includes(scanned)) showToast({ key: "library-scan", tone: "done", text: summary(found) });
		},
		onError: (cause) => showToast({ key: "library-scan", tone: "error", text: ipcMessage(cause, t("library.scan.failed")) }),
	});

	// Functions
	function summary({ added, missing, unsorted }: ScanSummary): string {
		const parts = [
			added > 0 && t("library.scan.added", { count: added }),
			missing > 0 && t("library.scan.missing", { count: missing }),
			unsorted > 0 && t("library.unsorted.line", { count: unsorted }),
		].filter((part) => part !== false);
		return parts.length === 0 ? t("library.scan.same") : intl.formatList(parts, { type: "conjunction" });
	}

	return { scan: () => mutate(mode), scanning: isPending, offline: variables === mode && !isPending && (data?.offline.includes(mode) ?? false) };
}
