import { addInspectedTorrent, startTorrentAdd, type PendingTorrent, type TorrentSource } from "@/utils/functions/addTorrent.ts";
import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useSettingsSlice, type GetFrom } from "@/stores/settingsStore.ts";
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
	/** What a row's Get is waiting on, by row key: the `.torrent` file or the peers. */
	notes: Record<string, string>;
	reset: () => void;
	confirm: () => Promise<void>;
	cancelPending: () => void;
	start: (hit: SearchHit, key: string) => Promise<void>;
};

/** Errors where the other link may still work: the `.torrent` fetch failed, or no peer sent the file list. */
const FALLBACK_CODES: ReadonlySet<string> = new Set(["torrent_url", "torrent_metadata"]);

/** The links to try, `downloads.getFrom` first. */
export function getLinks(hit: Pick<SearchHit, "magnet" | "torrentUrl">, getFrom: GetFrom): Array<TorrentSource> {
	const file: Array<TorrentSource> = hit.torrentUrl ? [{ torrentUrl: hit.torrentUrl }] : [];
	const magnet: Array<TorrentSource> = hit.magnet ? [{ magnet: hit.magnet }] : [];
	return getFrom === "magnet" ? [...magnet, ...file] : [...file, ...magnet];
}

/**
 * The Get button of a search row: Safety first, then Downloads, with a confirm step when Safety has something to say.
 * It starts from the link `downloads.getFrom` names and falls back to the other one when that one fails.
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
	const [notes, setNotes] = useState<Record<string, string>>({});

	// Hooks
	const t = useT();
	const { value: downloads } = useSettingsSlice("downloads");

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

	function setRowNote(key: string, note: string | null): void {
		setNotes((prev) => {
			const { [key]: _, ...rest } = prev;
			return note === null ? rest : { ...rest, [key]: note };
		});
	}

	async function start(hit: SearchHit, key: string): Promise<void> {
		const links = getLinks(hit, downloads.getFrom);
		if (links.length === 0) {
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

		for (const [index, link] of links.entries()) {
			const fallback = index > 0;
			setRowNote(key, t(link.torrentUrl ? "search.row.fetching" : fallback ? "search.row.askingFallback" : "search.row.asking"));
			try {
				const torrent = await startTorrentAdd(link, mode);
				if (torrent) setPending({ hit, key, torrent });
				setRowPhase(key, torrent ? "confirm" : "queued");
				setRowNote(key, null);
				return;
			} catch (cause) {
				const code = ipcCode(cause);
				if (index < links.length - 1 && code !== null && FALLBACK_CODES.has(code)) continue;
				setRowPhase(key, "error");
				setRowError(key, ipcMessage(cause, t("search.get.error")));
				setRowNote(key, null);
				return;
			}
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
		setNotes({});
	}

	return { busy, error, pending, phases, errors, notes, start, confirm, cancelPending, reset };
}
