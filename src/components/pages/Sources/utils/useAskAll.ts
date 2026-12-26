import { sourcesTrySearch, type Source, type TrySearchResult } from "@/api/Sources/index.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { inTurns } from "./askAll.ts";
import { useRef, useState } from "react";

/** One question to the sources: the title, who was asked, and what came back so far. */
type Asking = { title: string; ids: ReadonlyArray<string>; results: Record<string, TrySearchResult>; running: boolean };

export type AskAll = {
	/** `null` before the first question, and after `clear`. */
	asking: Asking | null;
	/** Asks each source once, a few at a time. Ignored while one runs. */
	ask: (title: string, sources: ReadonlyArray<Source>) => Promise<void>;
	clear: () => void;
};

const NOT_ASKED: Omit<TrySearchResult, "error"> = { ok: false, ms: 0, total: 0, items: [], releases: [], resolutions: [], newestOnly: false };

/**
 * Asks every source for one title (`sources_try_search`, one call per source, so each row fills in as its answer arrives).
 *
 * Trap: it reaches the network, so it only runs when the user asks. Nothing is stored.
 *
 * @example
 * ```ts
 * const { asking, ask, clear } = useAskAll();
 * void ask("Frieren", sources);
 * ```
 */
export default function useAskAll(): AskAll {
	// Refs
	/** The question the answers belong to: late ones of a cleared question are dropped. */
	const turnRef = useRef<number>(0);

	// State
	const [asking, setAsking] = useState<Asking | null>(null);

	// Hooks
	const t = useT();

	// Functions
	async function ask(title: string, sources: ReadonlyArray<Source>): Promise<void> {
		if (asking?.running || !title || sources.length === 0) return;
		const turn = ++turnRef.current;
		const ids = sources.map((source) => source.id);
		setAsking({ title, ids, results: {}, running: true });
		await inTurns(ids, async (id) => {
			if (turnRef.current !== turn) return;
			const result = await sourcesTrySearch(id, title).catch(
				(cause: unknown): TrySearchResult => ({ ...NOT_ASKED, error: ipcMessage(cause, t("sources.sheet.try.error")) }),
			);
			if (turnRef.current === turn) setAsking((prev) => prev && { ...prev, results: { ...prev.results, [id]: result } });
		});
		if (turnRef.current === turn) setAsking((prev) => prev && { ...prev, running: false });
	}

	function clear(): void {
		turnRef.current++;
		setAsking(null);
	}

	return { asking, ask, clear };
}
