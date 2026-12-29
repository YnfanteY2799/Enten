import { addInspectedTorrent, startReadTorrentAdd, type PendingTorrent, type TorrentSource } from "@/utils/functions/addTorrent.ts";
import { fileLinks, torrentReadOptions, type ReadTorrent } from "./torrentFiles.ts";
import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useSettingsSlice, type GetFrom } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQueryClient } from "@tanstack/react-query";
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
	/** `of` is the series its files are filed under, when it is not the one of the page. */
	start: (hit: SearchHit, key: string, of?: number) => Promise<void>;
};

/** Errors where the other link may still add it: the `.torrent` fetch failed, or no peer sent the file list. */
export const FALLBACK_CODES: ReadonlySet<string> = new Set(["torrent_url", "torrent_metadata"]);

/** The links to try, `downloads.getFrom` first. */
export function getLinks(hit: Pick<SearchHit, "magnet" | "torrentUrl">, getFrom: GetFrom): Array<TorrentSource> {
	const file: Array<TorrentSource> = hit.torrentUrl ? [{ torrentUrl: hit.torrentUrl }] : [];
	const magnet: Array<TorrentSource> = hit.magnet ? [{ magnet: hit.magnet }] : [];
	return getFrom === "magnet" ? [...magnet, ...file] : [...file, ...magnet];
}

/**
 * The links to add from once the torrent is read: `downloads.getFrom` first, unless the `.torrent` already failed and the peers
 * answered, then the magnet that worked.
 */
function addOrder(links: ReadonlyArray<TorrentSource>, from: TorrentSource): Array<TorrentSource> {
	if (links[0]?.torrentUrl && from.magnet) return [from, ...links.filter((link) => link.torrentUrl)];
	return [...links];
}

/**
 * The Get button of a search row: Safety first, then Downloads, with a confirm step when Safety has something to say.
 * It reads the torrent from the link `downloads.getFrom` names and falls back to the other one when that one fails.
 *
 * Why it shares the row's file list: both need the same read. A row opened before Get already holds it, so Get goes straight to Safety
 * (no second wait on the peers); a read still under way is joined, not started again; and a Get first leaves the list for the row.
 *
 * @example
 * ```ts
 * const get = useSearchGet(mode);
 * const get = useSearchGet(mode, seriesId); // on the Series page: its files are filed under that series
 * void get.start(hit, key);
 * ```
 */
export default function useSearchGet(mode: Mode, seriesId?: number): SearchGet {
	// State
	const [busy, setBusy] = useState<boolean>(false);
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState<PendingGet | null>(null);
	const [phases, setPhases] = useState<Record<string, GetPhase>>({});
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [notes, setNotes] = useState<Record<string, string>>({});

	// Hooks
	const t = useT();
	const client = useQueryClient();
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

	async function start(hit: SearchHit, key: string, of: number | undefined = seriesId): Promise<void> {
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

		function noteFor(link: TorrentSource | undefined, fallback: boolean): string {
			return t(link?.torrentUrl ? "search.row.fetching" : fallback ? "search.row.askingFallback" : "search.row.asking");
		}

		function fail(cause: unknown): void {
			setRowPhase(key, "error");
			setRowError(key, ipcMessage(cause, t("search.get.error")));
			setRowNote(key, null);
		}

		const options = torrentReadOptions(hit, links, (link, fallback) => setRowNote(key, noteFor(link, fallback)));
		if (client.getQueryData(options.queryKey) === undefined) {
			// A read already under way is the row's, in its own order: say what it waits on.
			const joining = client.getQueryState(options.queryKey)?.fetchStatus === "fetching";
			setRowNote(key, noteFor((joining ? fileLinks(hit) : links)[0], false));
		}

		let read: ReadTorrent;
		try {
			read = await client.fetchQuery(options);
		} catch (cause) {
			fail(cause);
			return;
		}
		setRowNote(key, null);

		const sources = addOrder(links, read.from);
		for (const [index, source] of sources.entries()) {
			try {
				const torrent = await startReadTorrentAdd({ ...source, sourceId: hit.sourceId, seriesId: of }, read.metadata, mode);
				if (torrent) setPending({ hit, key, torrent });
				setRowPhase(key, torrent ? "confirm" : "queued");
				return;
			} catch (cause) {
				const code = ipcCode(cause);
				if (index < sources.length - 1 && code !== null && FALLBACK_CODES.has(code)) continue;
				fail(cause);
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
