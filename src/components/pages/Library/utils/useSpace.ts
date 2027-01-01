import { filesBin, LIBRARY_KEY, libraryListOptions, spaceOptions, type LibraryItem, type SeenFiles } from "@/api/Library/index.ts";
import { formatSizeBytes, ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useMemo, useState } from "react";

import type { Mode } from "@/types/common.ts";

const ERRORS: ReadonlySet<string> = new Set(["folder_offline", "trash_failed"]);

export type SpaceLine = { item: LibraryItem; seen: SeenFiles };

type UseSpace = {
	/** The list is there. */
	ready: boolean;
	/** The most bytes first. */
	lines: ReadonlyArray<SpaceLine>;
	/** Only series that are finished. */
	onlyDone: boolean;
	setOnlyDone: (on: boolean) => void;
	/** How many there are of each kind. */
	done: number;
	all: number;
	marked: ReadonlySet<number>;
	toggle: (seriesId: number) => void;
	/** Every one in the list but the favorites, or none. */
	markAll: (on: boolean) => void;
	busy: boolean;
	said: string | null;
	problem: string | null;
	bin: () => Promise<void>;
};

/**
 * What *Free up space* lists (D-93), and the recycle bin for it. Nothing is marked to begin with, and *Mark all* leaves the favorites out.
 *
 * @example
 * ```ts
 * const { lines, marked, toggle, bin } = useSpace("anime");
 * ```
 */
export default function useSpace(mode: Mode): UseSpace {
	// State
	const [marked, setMarked] = useState<ReadonlySet<number>>(new Set());
	const [wanted, setWanted] = useState<boolean>(true);
	const [busy, setBusy] = useState<boolean>(false);
	const [said, setSaid] = useState<string | null>(null);
	const [problem, setProblem] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { data: items } = useQuery({ ...libraryListOptions(mode), enabled: isTauriRuntime() });
	const { data } = useQuery({ ...spaceOptions(mode), enabled: isTauriRuntime() });

	// Memoized Constants
	const every = useMemo(() => {
		const known = new Map((items ?? []).map((item) => [item.seriesId, item]));
		return (data ?? []).flatMap((seen): Array<SpaceLine> => {
			const item = known.get(seen.seriesId);
			return item ? [{ item, seen }] : [];
		});
	}, [data, items]);

	// Constants
	const finished = every.filter(({ item }) => item.status === "completed");
	// With nothing finished there is nothing to choose between.
	const onlyDone = wanted && finished.length > 0;
	const lines = onlyDone ? finished : every;
	const picked = lines.filter(({ item }) => marked.has(item.seriesId));

	// Functions
	function toggle(seriesId: number): void {
		setMarked((prev) => {
			const next = new Set(prev);
			if (!next.delete(seriesId)) next.add(seriesId);
			return next;
		});
	}

	async function bin(): Promise<void> {
		setBusy(true);
		setSaid(null);
		setProblem(null);
		try {
			const { removed, freed } = await filesBin(picked.flatMap(({ seen }) => seen.fileIds));
			setSaid(t("library.health.binned", { count: removed, size: formatSizeBytes(freed) }));
			setMarked(new Set());
		} catch (cause) {
			setProblem(ERRORS.has(ipcCode(cause) ?? "") ? t(`library.health.error.${ipcCode(cause) ?? ""}`) : ipcMessage(cause, t("undo.failed")));
		}
		try {
			await client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
		} finally {
			setBusy(false);
		}
	}

	return {
		ready: data !== undefined && items !== undefined,
		lines,
		onlyDone,
		setOnlyDone: setWanted,
		done: finished.length,
		all: every.length,
		marked: new Set(picked.map(({ item }) => item.seriesId)),
		toggle,
		markAll: (on) => setMarked(new Set(on ? lines.filter(({ item }) => item.favorite === null).map(({ item }) => item.seriesId) : [])),
		busy,
		said,
		problem,
		bin,
	};
}
