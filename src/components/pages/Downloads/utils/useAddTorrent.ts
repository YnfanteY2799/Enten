import useTorrentAdd, { type TorrentAdd } from "@/utils/hooks/useTorrentAdd.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { open } from "@tauri-apps/plugin-dialog";

import type { TorrentSource } from "@/utils/functions/addTorrent.ts";
import type { SafetyReport } from "@/api/Safety/index.ts";
import type { Mode } from "@/types/common.ts";

type UseAddTorrentOptions = {
	mode: Mode;
	onAdded: () => void;
	/** The add dialog is done: the torrent was added, or moved on to the confirm step. */
	onClose: () => void;
	onReport: (report: SafetyReport) => void;
};

export type AddTorrent = Pick<TorrentAdd, "busy" | "error" | "pending" | "confirmError" | "cancelPending"> & {
	clearError: () => void;
	browse: () => Promise<void>;
	confirm: () => Promise<void>;
	begin: (source: TorrentSource) => Promise<void>;
};

/**
 * Adding a torrent from the Downloads page: the add dialog, its file picker, and the confirm step after it.
 *
 * @example
 * ```ts
 * const add = useAddTorrent({ mode, onAdded: refresh, onClose: closeDialog, onReport: applyReport });
 * void add.begin({ magnet });
 * ```
 */
export default function useAddTorrent({ mode, onAdded, onClose, onReport }: UseAddTorrentOptions): AddTorrent {
	// Hooks
	const t = useT();
	const { busy, error, pending, confirmError, setError, cancelPending, ...torrent } = useTorrentAdd(mode, onReport);

	// Functions
	async function begin(source: TorrentSource): Promise<void> {
		// The browser preview has no engine: the dialog only closes.
		const outcome = isTauriRuntime() ? await torrent.begin(source) : { kind: "added" };
		if (outcome.kind === "failed") return;
		if (outcome.kind === "added") onAdded();
		onClose();
	}

	async function confirm(): Promise<void> {
		if (!(await torrent.confirm())) return;
		onClose();
		onAdded();
	}

	async function browse(): Promise<void> {
		if (!isTauriRuntime()) {
			setError(t("downloads.add.needTauri"));
			return;
		}
		const picked = await open({
			multiple: false,
			filters: [{ name: "Torrent", extensions: ["torrent"] }],
		});
		if (typeof picked !== "string" || !picked) return;
		await begin({ torrentPath: picked });
	}

	return { busy, error, pending, confirmError, begin, browse, confirm, cancelPending, clearError: () => setError(null) };
}
