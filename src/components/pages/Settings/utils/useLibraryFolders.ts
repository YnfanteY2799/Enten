import { libraryFolderAdd, libraryFolderRemove, libraryFolderSet, libraryFoldersOptions, type LibraryFolder } from "@/api/Library/index.ts";
import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLibraryBusy } from "@/stores/libraryJobStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { open } from "@tauri-apps/plugin-dialog";
import { useState } from "react";

import type { Mode } from "@/types/common.ts";

type UseLibraryFolders = {
	/** The main one first. `undefined` until it is known. */
	folders: ReadonlyArray<LibraryFolder> | undefined;
	/** Why the list, or the last change, did not work. In words. */
	problem: string | null;
	/** The folder that was just added: what is in it is still being looked at. */
	fresh: string | null;
	busy: boolean;
	/** Asks for a folder, and adds it. */
	add: () => Promise<void>;
	/** Takes one away now, with an Undo that adds it again. */
	remove: (folder: LibraryFolder) => Promise<void>;
	/** Files are moving: until then nothing here can change. */
	moving: boolean;
	/** Asks for a folder. `null`: none was picked. */
	pick: () => Promise<string | null>;
	/** Another main folder. The files of the old one move, or it stays as one more. False when it did not work. */
	setMain: (path: string, old: "move" | "keep") => Promise<boolean>;
};

/** What `library_folder_add` and `library_folder_set` can say no with, and has words for. */
const ERRORS: ReadonlySet<string> = new Set(["folder_overlaps", "folder_refused", "folder_offline", "job_running", "disk_reserve"]);
/** A drive that comes back shows by itself. */
const LOOK_AGAIN_MS = 15_000;

/**
 * The folders of the library of one mode (D-88), and the changes to them.
 *
 * @example
 * ```ts
 * const { folders, add, remove } = useLibraryFolders("anime");
 * ```
 */
export default function useLibraryFolders(mode: Mode): UseLibraryFolders {
	// State
	const [problem, setProblem] = useState<string | null>(null);
	const [fresh, setFresh] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const moving = useLibraryBusy();
	const client = useQueryClient();
	const { queryKey } = libraryFoldersOptions(mode);
	const { data, error } = useQuery({ ...libraryFoldersOptions(mode), enabled: isTauriRuntime(), refetchInterval: LOOK_AGAIN_MS });
	const { mutateAsync, isPending } = useMutation({
		mutationFn: ({ path, on }: { path: string; on: boolean }) => (on ? libraryFolderAdd(mode, path) : libraryFolderRemove(mode, path)),
		onSuccess: (folders) => client.setQueryData(queryKey, folders),
	});

	const main = useMutation({
		mutationFn: ({ path, old }: { path: string; old: "move" | "keep" }) => libraryFolderSet(mode, path, old),
		onSuccess: () => client.invalidateQueries({ queryKey }),
	});

	// Functions
	function words(cause: unknown): string {
		const code = ipcCode(cause);
		return code !== null && ERRORS.has(code) ? t(`settings.folders.${code}`) : ipcMessage(cause, t("undo.failed"));
	}

	async function change(path: string, on: boolean, undoing = false): Promise<boolean> {
		setProblem(null);
		try {
			await mutateAsync({ path, on });
			setFresh(on ? path : null);
			return true;
		} catch (cause) {
			const why = words(cause);
			setProblem(why);
			// *Undo* can be pressed from another page.
			if (undoing) showToast({ key: "library-folder", tone: "error", text: why });
			return false;
		}
	}

	async function pick(): Promise<string | null> {
		setProblem(null);
		const path = await open({ directory: true, multiple: false, defaultPath: data?.[0]?.path, title: t("settings.folders.pick", { mode }) }).catch(() => null);
		return typeof path === "string" && path !== "" ? path : null;
	}

	async function add(): Promise<void> {
		const path = await pick();
		if (path !== null) await change(path, true);
	}

	async function setMain(path: string, old: "move" | "keep"): Promise<boolean> {
		setProblem(null);
		try {
			await main.mutateAsync({ path, old });
			return true;
		} catch (cause) {
			setProblem(words(cause));
			return false;
		}
	}

	async function remove({ path }: LibraryFolder): Promise<void> {
		if (!(await change(path, false))) return;
		showToast({ key: "library-folder", tone: "done", text: t("settings.folders.gone", { path }), undo: () => void change(path, true, true) });
	}

	return {
		folders: data,
		problem: problem ?? (error ? ipcMessage(error, t("undo.failed")) : null),
		fresh,
		busy: isPending || main.isPending,
		moving,
		add,
		remove,
		pick,
		setMain,
	};
}
