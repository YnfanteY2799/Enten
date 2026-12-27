import { seriesDetailOptions, type LibraryItem } from "@/api/Library/index.ts";
import ShareDialog from "@/components/pages/Series/parts/ShareDialog.tsx";
import { shareFiles } from "@/components/pages/Series/utils/share.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useEffect, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";

/** The dialog, once it is known which files there are. */
function ShareOf({ item, onClose }: { item: LibraryItem; onClose: () => void }): ReactNode {
	// Hooks
	const t = useT();
	const { data, error } = useQuery({ ...seriesDetailOptions(item.mode, item.seriesId), enabled: isTauriRuntime() });

	// Constants
	const files = data ? shareFiles(data, t) : [];
	// What is shared comes first, so that it can be stopped.
	const given = new Set(item.shares.flatMap(({ fileIds }) => fileIds));
	const first = files.find(({ file }) => given.has(file.id)) ?? files.find(({ file }) => file.id === item.next?.fileId) ?? files[0];

	// Effects
	useEffect(() => {
		if (!error) return;
		showToast({ key: "library-share", tone: "error", text: ipcMessage(error, t("series.share.share_failed")) });
		onClose();
	}, [error, onClose, t]);

	return (
		<ShareDialog seriesId={item.seriesId} name={item.title} files={files} shares={item.shares} first={data ? (first?.file.id ?? 0) : null} onClose={onClose} />
	);
}

/**
 * *Share* from the shelf (D-78): one file of the series, the next one first, or all of it (D-87).
 *
 * @example
 * ```tsx
 * <ShareSeries item={sharing} onClose={closeShare} />
 * ```
 */
export default function ShareSeries({ item, onClose }: { item: LibraryItem | null; onClose: () => void }): ReactNode {
	return item && <ShareOf key={item.seriesId} item={item} onClose={onClose} />;
}
