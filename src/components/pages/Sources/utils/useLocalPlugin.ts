import { reposRemove, sourcesAddLocalRepo, sourcesImportManifest, sourcesWatchLocal, type Repo } from "@/api/Sources/index.ts";
import { showToast } from "@/stores/undoStore.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { open } from "@tauri-apps/plugin-dialog";
import { useState } from "react";

import type { Mode } from "@/types/common.ts";

export type LocalPick = "manifest" | "folder";

export type LocalPlugin = {
	pick: LocalPick;
	busy: boolean;
	/** `null` until something is picked or typed. */
	path: string | null;
	error: string | null;
	/** §4a: a picked file goes to the install sheet, which reads it first. */
	looksInside: boolean;
	/** Back to an empty form. */
	reset: () => void;
	/** Drop the path and error, keep the pick. */
	clear: () => void;
	browse: () => Promise<void>;
	install: () => Promise<void>;
	changePath: (value: string) => void;
	selectPick: (next: LocalPick) => void;
};

function isRepoIndexFile(path: string): boolean {
	const name = path.replace(/\\/g, "/").split("/").pop()?.toLowerCase() ?? "";
	return name === "index.min.json" || name === "index.json";
}

function parentDir(path: string): string {
	const normalized = path.replace(/\\/g, "/");
	const cut = normalized.lastIndexOf("/");
	return cut <= 0 ? path : path.slice(0, cut);
}

/** Installs the manifest, or adds the folder as a repository and resolves it. */
async function installLocal(pick: LocalPick, path: string, mode: Mode): Promise<Repo | null> {
	if (pick === "manifest" && !isRepoIndexFile(path)) {
		await sourcesImportManifest(path, mode);
		return null;
	}
	const folder = pick === "manifest" ? parentDir(path) : path;
	const repo = await sourcesAddLocalRepo(folder, true);
	// Best-effort hot reload while writing the plugin; ignore if unavailable.
	try {
		await sourcesWatchLocal(folder, true);
	} catch {
		/* ponytail: watch is desktop/dev; install already succeeded. */
	}
	return repo;
}

/**
 * The "install a plugin from this machine" form: a manifest file or a folder, picked or typed.
 *
 * Trap: picking a repository's `index.json` installs the folder around it, not the file.
 *
 * @example
 * ```ts
 * const local = useLocalPlugin(feedMode, close);
 * ```
 */
export default function useLocalPlugin(mode: Mode, onInstalled: () => void, onLookInside?: (path: string) => void): LocalPlugin {
	// State
	const [busy, setBusy] = useState<boolean>(false);
	const [error, setError] = useState<string | null>(null);
	const [path, setPath] = useState<string | null>(null);
	const [pick, setPick] = useState<LocalPick>("manifest");

	// Hooks
	const t = useT();

	// Functions
	function clear(): void {
		setError(null);
		setPath(null);
	}

	function reset(): void {
		clear();
		setPick("manifest");
		setBusy(false);
	}

	function changePath(value: string): void {
		setError(null);
		setPath(value.trim() === "" ? null : value);
	}

	function selectPick(next: LocalPick): void {
		setError(null);
		if (pick !== next) setPath(null);
		setPick(next);
	}

	async function browse(): Promise<void> {
		setError(null);
		if (!isTauriRuntime()) {
			setPath(pick === "manifest" ? "~/Downloads/enten-plugin.json" : "~/Projects/my-plugin");
			return;
		}
		try {
			const selected =
				pick === "manifest"
					? await open({ multiple: false, filters: [{ name: "Source file", extensions: onLookInside ? ["enten", "json"] : ["json"] }] })
					: await open({ directory: true, multiple: false });
			if (selected) setPath(selected);
		} catch (cause) {
			setError(ipcMessage(cause, t("sources.add.localError")));
		}
	}

	async function install(): Promise<void> {
		if (!path) {
			setError(t("sources.add.localNeedPick"));
			return;
		}
		if (pick === "manifest" && onLookInside) {
			onLookInside(path);
			reset();
			return;
		}
		setBusy(true);
		setError(null);
		try {
			const repo = isTauriRuntime() ? await installLocal(pick, path, mode) : null;
			onInstalled();
			// F89: adding a folder installs nothing from it, so Undo is removing it again.
			if (repo) {
				showToast({
					key: `repo-added-${repo.url}`,
					text: t("undo.added", { name: repo.name || repo.url }),
					undo: () => {
						void sourcesWatchLocal(repo.url, false)
							.catch(() => undefined)
							.then(() => reposRemove(repo.url))
							.catch((cause: unknown) => showToast({ key: `repo-added-${repo.url}`, tone: "error", text: ipcMessage(cause, t("sources.repos.removeError")) }))
							.finally(onInstalled);
					},
				});
			}
		} catch (cause) {
			setError(ipcMessage(cause, t("sources.add.localError")));
		} finally {
			setBusy(false);
		}
	}

	return { pick, busy, path, error, looksInside: onLookInside !== undefined && pick === "manifest", reset, clear, browse, install, changePath, selectPick };
}
