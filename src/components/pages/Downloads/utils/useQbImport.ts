import { qbDetect, qbImport, qbScan, type QbImportEvent, type QbImportResult, type QbItem } from "@/api/Qbittorrent/index.ts";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

type UseQbImportOptions = {
	open: boolean;
	onImported: () => void;
	knownHashes: ReadonlyArray<string>;
};

export type QbImportPhase = "loading" | "absent" | "list" | "importing" | "result";

/** One backup row with what the checklist needs to draw it. */
export type QbRow = { item: QbItem; importable: boolean; checked: boolean };

export type QbImportFlow = {
	rows: Array<QbRow>;
	phase: QbImportPhase;
	error: string | null;
	/** How many rows will be imported. */
	chosenCount: number;
	keepSeeding: boolean;
	/** The files join the library, each under its series, without being moved. */
	matchLibrary: boolean;
	result: QbImportResult | null;
	progress: QbImportEvent | null;
	selectReady: () => void;
	runImport: () => Promise<void>;
	setKeepSeeding: (on: boolean) => void;
	setMatchLibrary: (on: boolean) => void;
	toggle: (hash: string, on: boolean) => void;
};

function toKnownSet(hashes: ReadonlyArray<string>): Set<string> {
	return new Set(hashes.map((hash) => hash.toLowerCase()));
}

function isImportable(item: QbItem, known: ReadonlySet<string>): boolean {
	return item.state !== "missing" && !known.has(item.infohash.toLowerCase());
}

function importableHashes(items: ReadonlyArray<QbItem>, known: ReadonlySet<string>): Set<string> {
	return new Set(items.filter((item) => isImportable(item, known)).map((item) => item.infohash));
}

/**
 * The qBittorrent import steps: find the backup, pick torrents, import them. Starts over each time `open` turns true.
 *
 * With `matchLibrary`, Enten looks the series up after the import has answered, one name every two seconds; the library fills in as it goes.
 *
 * @example
 * ```ts
 * const flow = useQbImport({ open, knownHashes, onImported: refreshList });
 * ```
 */
export default function useQbImport({ open, knownHashes, onImported }: UseQbImportOptions): QbImportFlow {
	// State
	const [phase, setPhase] = useState<QbImportPhase>("loading");
	const [items, setItems] = useState<Array<QbItem>>([]);
	const [selected, setSelected] = useState<Set<string>>(new Set());
	const [keepSeeding, setKeepSeeding] = useState<boolean>(true);
	const [matchLibrary, setMatchLibrary] = useState<boolean>(true);
	const [error, setError] = useState<string | null>(null);
	const [progress, setProgress] = useState<QbImportEvent | null>(null);
	const [result, setResult] = useState<QbImportResult | null>(null);

	// Hooks
	const t = useT();

	// Memoized Constants
	const known = useMemo(() => toKnownSet(knownHashes), [knownHashes]);
	const rows = useMemo(
		(): Array<QbRow> =>
			items.map((item) => {
				const importable = isImportable(item, known);
				return { item, importable, checked: importable && selected.has(item.infohash) };
			}),
		[items, selected, known],
	);

	// Constants
	const chosen = rows.filter((row) => row.checked).map((row) => row.item.infohash);

	// Memoized Functions
	/** An event, so it ticks against the hashes known when the scan ends, not when it began. */
	const showList = useEffectEvent((next: Array<QbItem>): void => {
		setItems(next);
		setSelected(importableHashes(next, known));
		setPhase("list");
	});

	const loadBackup = useEffectEvent(async (isStale: () => boolean): Promise<void> => {
		try {
			const detected = await qbDetect();
			if (isStale()) return;
			if (!detected.found || !detected.path) {
				showAbsent(null);
				return;
			}
			const next = await qbScan(detected.path);
			if (isStale()) return;
			if (next.length === 0) {
				showAbsent(t("downloads.qb.empty"));
				return;
			}
			showList(next);
		} catch (cause) {
			if (!isStale()) showAbsent(ipcMessage(cause, t("downloads.qb.error")));
		}
	});

	useTauriEvent<QbImportEvent>("enten:qb-import", setProgress, open);

	// Functions
	function showAbsent(message: string | null): void {
		setError(message);
		setPhase("absent");
	}

	function toggle(hash: string, on: boolean): void {
		setSelected((prev) => {
			const next = new Set(prev);
			if (on) next.add(hash);
			else next.delete(hash);
			return next;
		});
	}

	function selectReady(): void {
		setSelected(importableHashes(items, known));
	}

	async function runImport(): Promise<void> {
		if (!isTauriRuntime() || chosen.length === 0) return;
		setPhase("importing");
		setError(null);
		setProgress({ done: 0, total: chosen.length });
		try {
			setResult(await qbImport({ infohashes: chosen, keepSeeding, matchLibrary }));
			setPhase("result");
			onImported();
		} catch (cause) {
			setError(ipcMessage(cause, t("downloads.qb.error")));
			setPhase("list");
		}
	}

	// Effects
	useEffect(() => {
		if (!open) return;
		let cancelled = false;
		setPhase("loading");
		setError(null);
		setResult(null);
		setProgress(null);
		setItems([]);
		setSelected(new Set());
		if (!isTauriRuntime()) {
			setPhase("absent");
			return;
		}
		void loadBackup(() => cancelled);
		return (): void => {
			cancelled = true;
		};
	}, [open]);

	return {
		rows,
		phase,
		error,
		result,
		progress,
		keepSeeding,
		matchLibrary,
		chosenCount: chosen.length,
		toggle,
		selectReady,
		runImport,
		setKeepSeeding,
		setMatchLibrary,
	};
}
