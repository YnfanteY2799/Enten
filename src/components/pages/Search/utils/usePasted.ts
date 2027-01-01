import { dismissToast, showToast } from "@/stores/undoStore.ts";
import useOpenSeries from "@/components/pages/Series/utils/useOpenSeries.ts";
import useTorrentAdd, { type TorrentAdd } from "@/utils/hooks/useTorrentAdd.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { readPasted, type Pasted } from "./pasted.ts";
import { useNavigate } from "react-router";
import { useMemo, useState } from "react";

import type { Mode } from "@/types/common.ts";

const TOAST = "search-pasted";

export type PastedRun = {
	/** `null`: what is in the box is a search. */
	pasted: Pasted | null;
	busy: boolean;
	/** Why it could not be added. */
	error: string | null;
	/** Adds it to Downloads, or opens the series. */
	act: () => void;
	/** For `GetConfirmDialog`. */
	torrent: TorrentAdd;
	confirm: () => Promise<void>;
};

/**
 * What to do with a magnet, a `.torrent` address or a link to a series in the search box (F188). Nobody is asked and nothing is opened before
 * `act`. A torrent goes through Safety like every other.
 *
 * @example
 * ```ts
 * const paste = usePasted(mode, query, clearQuery);
 * if (paste.pasted) paste.act();
 * ```
 */
export default function usePasted(mode: Mode, query: string, onAdded: () => void): PastedRun {
	// State
	/** The text that was added last: why it failed is not said of the next one. */
	const [tried, setTried] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const torrent = useTorrentAdd(mode);
	const { open, opening } = useOpenSeries();

	// Memoized Constants
	const pasted = useMemo(() => readPasted(query), [query]);

	// Functions
	function added(): void {
		showToast({ key: TOAST, tone: "done", text: t("drop.added"), action: { label: t("drop.open"), run: () => void navigate("/Downloads") } });
		onAdded();
	}

	async function add(from: Extract<Pasted, { kind: "torrent" }>): Promise<void> {
		if (!isTauriRuntime()) {
			torrent.setError(t("downloads.add.needTauri"));
			return;
		}
		showToast({ key: TOAST, tone: "busy", text: t("drop.adding"), seconds: null });
		const outcome = await torrent.begin(from.source);
		if (outcome.kind === "added") added();
		else dismissToast(TOAST);
	}

	function act(): void {
		if (pasted === null || torrent.busy || opening !== null) return;
		setTried(query);
		if (pasted.kind === "torrent") void add(pasted);
		else void open({ seriesRef: pasted.seriesRef, seriesId: null }, pasted.mode);
	}

	async function confirm(): Promise<void> {
		if (await torrent.confirm()) added();
	}

	return { pasted, busy: torrent.busy || opening !== null, error: tried === query ? torrent.error : null, act, torrent, confirm };
}
