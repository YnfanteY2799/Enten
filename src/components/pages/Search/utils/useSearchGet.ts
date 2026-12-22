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
	/** Why a row's Get failed, by row key. Shown on the row: the search status line is the search's. */
	errors: Record<string, string>;
	reset: () => void;
	confirm: () => Promise<void>;
	cancelPending: () => void;
	start: (hit: SearchHit, key: string) => Promise<void>;
};

/**
 * The Get button of a search row: Safety first, then Downloads, with a confirm step when Safety has something to say.
 *
 *
 * @example
 * ```ts
 * const get = useSearchGet(mode);
 * void get.start(hit, key);
 * ```
 */
export default function useSearchGet(mode: Mode): SearchGet {
	// State
	const [busy, setBusy] = useState<boolean>(false);
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState<PendingGet | null>(null);
	const [phases, setPhases] = useState<Record<string, GetPhase>>({});
	const [errors, setErrors] = useState<Record<string, string>>({});

	// Hooks
	const t = useT();

	// Functions
	function setRowPhase(key: string, phase: GetPhase): void {
		setPhases((prev) => ({ ...prev, [key]: phase }));
	}

	function setRowError(key: string, message: string | null): void {
		setErrors((prev) => {
			const { [key]: _, ...rest } = prev;
			return message === null ? rest : { ...rest, [key]: message };
		});
	}

	async function start(hit: SearchHit, key: string): Promise<void> {
		if (!hit.magnet) {
			setRowPhase(key, "error");
			setRowError(key, t("search.row.noMagnet"));
			return;
		}

		setRowPhase(key, "loading");
		setRowError(key, null);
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
			setRowError(key, ipcMessage(cause, t("search.get.error")));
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

	function reset(): void {
		setPhases({});
		setErrors({});
	}

	return { busy, error, pending, phases, errors, start, confirm, cancelPending, reset };
}
