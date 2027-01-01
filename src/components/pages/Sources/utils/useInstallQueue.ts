import { dropMessage } from "@/utils/functions/helpers.ts";
import useFileDrop from "@/utils/hooks/useFileDrop.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useState } from "react";

/** The files, and which of them is open. */
type Queue = { paths: ReadonlyArray<string>; at: number };

type InstallQueue = {
	/** The file whose install sheet is open. */
	path: string | null;
	at: number;
	count: number;
	/** A source file is dragged over the window. */
	dragging: boolean;
	add: (path: string) => void;
	next: (at: number) => void;
};

const NO_INSTALLS: Queue = { paths: [], at: 0 };

/**
 * §4a: the picked or dropped source files, one install sheet each. A new drop joins the end.
 *
 * Files dropped anywhere on the page open the sheet, one at a time. Dialogs with drop targets of their own win.
 *
 * @param takesDrops - While false, drops are left to whoever is below.
 *
 * @example
 * ```ts
 * const installs = useInstallQueue(true);
 * ```
 */
export default function useInstallQueue(takesDrops: boolean): InstallQueue {
	// State
	const [queue, setQueue] = useState<Queue>(NO_INSTALLS);

	// Hooks
	const t = useT();
	const dragging = useFileDrop({
		extensions: ["enten", "json"],
		multiple: true,
		enabled: takesDrops,
		onDrop: add,
		onError: (cause): void => {
			const skipped = (cause as { details?: { skipped?: number } }).details?.skipped;
			const text = skipped ? t("sources.file.dropSkipped", { count: skipped }) : dropMessage(cause, t("sources.file.dropKind"), t("sources.file.readError"));
			showToast({ key: "sources-drop", tone: "error", text });
		},
	});

	// Functions
	function add(path: string): void {
		setQueue((prev) => ({ ...prev, paths: [...prev.paths, path] }));
	}

	/**
	 * The sheet for `at` closed: on to the next file, or empty the queue after the last one.
	 *
	 * Trap: the close button reports the close twice (the sheet, then the dialog root); the second one must not skip a file.
	 */
	function next(at: number): void {
		setQueue((prev) => {
			if (prev.at !== at) return prev;
			return at + 1 < prev.paths.length ? { ...prev, at: at + 1 } : NO_INSTALLS;
		});
	}

	return { path: queue.paths[queue.at] ?? null, at: queue.at, count: queue.paths.length, dragging, add, next };
}
