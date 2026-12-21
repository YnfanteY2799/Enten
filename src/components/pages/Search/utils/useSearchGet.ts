import { addInspectedTorrent, startTorrentAdd, type PendingTorrent } from "@/utils/functions/addTorrent.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState } from "react";

import type { SearchHit } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";
import type { GetPhase } from "./index.ts";

type PendingGet = { hit: SearchHit; key: string; torrent: PendingTorrent };

export type SearchGet = {
	/** The confirm dialog is adding its torrent. */
	busy: boolean;
	/** Shown in the confirm dialog. */
	error: string | null;
	/** Waiting for the user to accept its Safety report. */
	pending: PendingGet | null;
	/** Get button state by row key. */
	phases: Record<string, GetPhase>;
	reset: () => void;
	confirm: () => Promise<void>;
	cancelPending: () => void;
	start: (hit: SearchHit, key: string) => Promise<void>;
};

/**
 * The Get button of a search row: Safety first, then Downloads, with a confirm step when Safety has something to say.
 *
 * @param onError Gets the failures that have no dialog to show them in.
 *
 * @example
 * ```ts
 * const get = useSearchGet(mode, search.setError);
 * void get.start(hit, key);
 * ```
 */
export default function useSearchGet(mode: Mode, onError: (message: string) => void): SearchGet {
	// State
	const [busy, setBusy] = useState<boolean>(false);
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState<PendingGet | null>(null);
	const [phases, setPhases] = useState<Record<string, GetPhase>>({});

	// Hooks
	const t = useT();

	// Functions
	function setRowPhase(key: string, phase: GetPhase): void {
		setPhases((prev) => ({ ...prev, [key]: phase }));
	}

	async function start(hit: SearchHit, key: string): Promise<void> {
		if (!hit.magnet) {
			setRowPhase(key, "error");
			onError(t("search.row.noMagnet"));
			return;
		}

		setRowPhase(key, "loading");
		setError(null);

		if (!isTauriRuntime()) {
			setRowPhase(key, "queued");
			return;
		}

		try {
			const torrent = await startTorrentAdd({ magnet: hit.magnet }, mode);
			if (torrent) setPending({ hit, key, torrent });
			setRowPhase(key, torrent ? "confirm" : "queued");
		} catch (cause) {
			setRowPhase(key, "error");
			onError(ipcMessage(cause, t("search.get.error")));
		}
	}

	async function confirm(): Promise<void> {
		if (!pending || pending.torrent.report.blocked) return;
		setBusy(true);
		setError(null);
		try {
			await addInspectedTorrent(pending.torrent);
			setRowPhase(pending.key, "queued");
			setPending(null);
		} catch (cause) {
			setError(ipcMessage(cause, t("search.get.error")));
			setRowPhase(pending.key, "error");
		} finally {
			setBusy(false);
		}
	}

	function cancelPending(): void {
		if (pending) setRowPhase(pending.key, "idle");
		setPending(null);
		setError(null);
	}

	return { busy, error, pending, phases, start, confirm, cancelPending, reset: () => setPhases({}) };
}
