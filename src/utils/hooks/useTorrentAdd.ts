import { addInspectedTorrent, startTorrentAdd, type PendingTorrent, type TorrentSource } from "@/utils/functions/addTorrent.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState } from "react";

import type { SafetyReport } from "@/api/Safety/index.ts";
import type { Mode } from "@/types/common.ts";

/** What came of `begin`. `confirm` means its Safety report waits for the user, in `pending`. */
export type AddOutcome = { kind: "added" } | { kind: "confirm" } | { kind: "failed"; message: string };

export type TorrentAdd = {
	busy: boolean;
	/** Why `begin` failed. */
	error: string | null;
	/** Waiting for the user to accept its Safety report. */
	pending: PendingTorrent | null;
	/** Why `confirm` failed. Apart from `error`, so the confirm dialog never shows what went wrong with another torrent. */
	confirmError: string | null;
	setError: (message: string | null) => void;
	begin: (source: TorrentSource) => Promise<AddOutcome>;
	/** `true` when it was added. */
	confirm: () => Promise<boolean>;
	cancelPending: () => void;
};

/**
 * Adding one torrent, from anywhere: inspect and run Safety, then add it or hold it for `GetConfirmDialog`.
 *
 * Search has its own (`useSearchGet`), because there every row has a state and more than one link to try.
 *
 * @example
 * ```ts
 * const torrent = useTorrentAdd(mode);
 * const outcome = await torrent.begin({ magnet });
 * if (outcome.kind === "failed") showError(outcome.message);
 * ```
 */
export default function useTorrentAdd(mode: Mode, onReport?: (report: SafetyReport) => void): TorrentAdd {
	// State
	const [busy, setBusy] = useState<boolean>(false);
	const [error, setError] = useState<string | null>(null);
	const [confirmError, setConfirmError] = useState<string | null>(null);
	const [pending, setPending] = useState<PendingTorrent | null>(null);

	// Hooks
	const t = useT();

	// Functions
	async function begin(source: TorrentSource): Promise<AddOutcome> {
		setBusy(true);
		setError(null);
		try {
			const next = await startTorrentAdd(source, mode, onReport);
			setPending(next);
			setConfirmError(null);
			return { kind: next ? "confirm" : "added" };
		} catch (cause) {
			const message = ipcMessage(cause, t("downloads.add.error"));
			setError(message);
			return { kind: "failed", message };
		} finally {
			setBusy(false);
		}
	}

	async function confirm(): Promise<boolean> {
		if (!pending || pending.report.blocked) return false;
		setBusy(true);
		setConfirmError(null);
		try {
			await addInspectedTorrent(pending);
			setPending(null);
			return true;
		} catch (cause) {
			setConfirmError(ipcMessage(cause, t("downloads.add.error")));
			return false;
		} finally {
			setBusy(false);
		}
	}

	function cancelPending(): void {
		setPending(null);
		setConfirmError(null);
	}

	return { busy, error, pending, confirmError, setError, begin, confirm, cancelPending };
}
