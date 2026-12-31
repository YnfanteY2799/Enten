import { LIBRARY_KEY, libraryAdd, libraryAddLook, type AddGroup, type AddLook } from "@/api/Library/index.ts";
import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useLibraryBusy } from "@/stores/libraryJobStore.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useAddStore } from "@/stores/addStore.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { showToast } from "@/stores/undoStore.ts";
import { useState } from "react";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

export type AddHow = "copy" | "move";

/** Why it did not start that has words of its own. */
const ERRORS: ReadonlySet<string> = new Set(["job_running", "disk_reserve", "folder_offline", "too_many", "file_missing"]);

const other = (mode: Mode): Mode => (mode === "manga" ? "anime" : "manga");
/** A group is the same one while its first file is. */
const keyOf = ({ paths }: AddGroup): string => paths[0] ?? "";

type UseAdding = {
	mode: Mode;
	setMode: (mode: Mode) => void;
	look: AddLook | null;
	loading: boolean;
	/** What was dropped cannot be read at all. */
	unread: string | null;
	again: () => void;
	seriesOf: (group: AddGroup) => SeriesCard | null;
	pick: (group: AddGroup, series: SeriesCard | null) => void;
	isIn: (group: AddGroup) => boolean;
	toggle: (group: AddGroup) => void;
	how: AddHow;
	setHow: (how: AddHow) => void;
	/** Of what is ticked: files to bring in, their size, and files in the library that get another series. */
	files: number;
	bytes: number;
	changed: number;
	busy: boolean;
	problem: string | null;
	add: () => Promise<void>;
};

/**
 * *Drop to add* (D-88): what is in the drop, the series of each group, and starting it.
 *
 * Why a mode of its own: manga dropped while the app is on anime is looked at as manga at once, without turning the whole app.
 *
 * @example
 * ```ts
 * const { look, files, add } = useAdding(close);
 * ```
 */
export default function useAdding(onStarted: () => void): UseAdding {
	// State
	const [picks, setPicks] = useState<ReadonlyMap<string, SeriesCard | null>>(new Map());
	const [out, setOut] = useState<ReadonlySet<string>>(new Set());
	const [chosen, setChosen] = useState<Mode | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	const [sending, setSending] = useState<boolean>(false);
	const [how, setHow] = useState<AddHow>("copy");

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { mode: shown } = useLayout();
	const running = useLibraryBusy();
	const paths = useAddStore((state) => state.paths);
	const mode = chosen ?? shown;
	const { data, error, isFetching, refetch } = useQuery({
		queryKey: ["library-add", mode, paths],
		queryFn: () => libraryAddLook(mode, paths),
		enabled: isTauriRuntime() && paths.length > 0,
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: 0,
		retry: false,
	});

	// Constants
	const turns = chosen === null && data !== undefined && data.groups.length === 0 && data.otherMode > 0;
	if (turns) setChosen(other(mode));
	const groups = data?.groups ?? [];
	const fresh = groups.filter((group) => !group.inLibrary && !out.has(keyOf(group)));
	const moved = groups.filter((group) => group.inLibrary && picks.has(keyOf(group)));
	const sum = (some: ReadonlyArray<AddGroup>, of: "files" | "bytes"): number => some.reduce((total, group) => total + group[of], 0);

	// Functions
	const say = (cause: unknown): string => {
		const code = ipcCode(cause);
		return code && ERRORS.has(code) ? t(`library.add.${code}`) : ipcMessage(cause, t("undo.failed"));
	};

	const seriesOf = (group: AddGroup): SeriesCard | null => {
		const picked = picks.get(keyOf(group));
		return picked === undefined ? group.guess : picked;
	};

	function pick(group: AddGroup, series: SeriesCard | null): void {
		setPicks((now) => {
			const next = new Map(now);
			// The guess again is no change.
			if ((series && seriesKey(series)) === (group.guess && seriesKey(group.guess))) next.delete(keyOf(group));
			else next.set(keyOf(group), series);
			return next;
		});
	}

	function toggle(group: AddGroup): void {
		setOut((now) => {
			const next = new Set(now);
			if (!next.delete(keyOf(group))) next.add(keyOf(group));
			return next;
		});
	}

	async function add(): Promise<void> {
		setSending(true);
		setProblem(null);
		try {
			await libraryAdd(
				mode,
				[...fresh, ...moved].map((group) => ({ paths: group.paths, seriesRef: seriesOf(group)?.seriesRef ?? null })),
				how,
			);
			void client.invalidateQueries({ queryKey: [LIBRARY_KEY] });
			if (fresh.length === 0) showToast({ key: "library-add", tone: "done", text: t("library.add.saved", { count: sum(moved, "files") }) });
			onStarted();
		} catch (cause) {
			setProblem(say(cause));
		}
		setSending(false);
	}

	return {
		add,
		how,
		mode,
		pick,
		setHow,
		toggle,
		seriesOf,
		setMode: setChosen,
		look: data ?? null,
		files: sum(fresh, "files"),
		bytes: sum(fresh, "bytes"),
		changed: sum(moved, "files"),
		busy: sending || running,
		loading: isFetching || turns,
		again: (): void => void refetch(),
		unread: error ? say(error) : null,
		isIn: (group): boolean => !out.has(keyOf(group)),
		problem: problem ?? (running && !sending ? t("library.add.job_running") : null),
	};
}
