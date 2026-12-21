import { addInspectedTorrent, startTorrentAdd, type PendingTorrent, type TorrentSource } from "@/utils/functions/addTorrent.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { open } from "@tauri-apps/plugin-dialog";
import { useState } from "react";

import type { SafetyReport } from "@/api/Safety/index.ts";
import type { Mode } from "@/types/common.ts";

type UseAddTorrentOptions = {
	mode: Mode;
	onAdded: () => void;
	/** The add dialog is done: the torrent was added, or moved on to the confirm step. */
	onClose: () => void;
	onReport: (report: SafetyReport) => void;
};

export type AddTorrent = {
	busy: boolean;
	error: string | null;
	/** Waiting for the user to accept its Safety report. */
	pending: PendingTorrent | null;
	clearError: () => void;
	browse: () => Promise<void>;
	confirm: () => Promise<void>;
	cancelPending: () => void;
	begin: (source: TorrentSource) => Promise<void>;
};

/**
 * Adding a torrent from Downloads: inspect and run Safety, then add it or wait for a confirm.
 *
 * @example
 * ```ts
 * const add = useAddTorrent({ mode, onAdded: refresh, onClose: closeDialog, onReport: applyReport });
 * void add.begin({ magnet });
 * ```
 */
export default function useAddTorrent({ mode, onAdded, onClose, onReport }: UseAddTorrentOptions): AddTorrent {
	// State
	const [busy, setBusy] = useState<boolean>(false);
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState<PendingTorrent | null>(null);

	// Hooks
	const t = useT();

	// Functions
	async function run(work: () => Promise<void>): Promise<void> {
		setBusy(true);
		setError(null);
		try {
			await work();
		} catch (cause) {
			setError(ipcMessage(cause, t("downloads.add.error")));
		} finally {
			setBusy(false);
		}
	}

	function begin(source: TorrentSource): Promise<void> {
		return run(async () => {
			const needsConfirm = isTauriRuntime() ? await startTorrentAdd(source, mode, onReport) : null;
			if (needsConfirm) setPending(needsConfirm);
			else onAdded();
			onClose();
		});
	}

	async function confirm(): Promise<void> {
		if (!pending || pending.report.blocked) return;
		await run(async () => {
			await addInspectedTorrent(pending);
			setPending(null);
			onClose();
			onAdded();
		});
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

	return { busy, error, pending, begin, browse, confirm, clearError: () => setError(null), cancelPending: () => setPending(null) };
}
