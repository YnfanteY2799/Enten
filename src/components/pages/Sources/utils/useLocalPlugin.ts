import { sourcesAddLocalRepo, sourcesImportManifest, sourcesWatchLocal } from "@/api/Sources/index.ts";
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

async function installLocal(pick: LocalPick, path: string, mode: Mode): Promise<void> {
	if (pick === "manifest" && !isRepoIndexFile(path)) {
		await sourcesImportManifest(path, mode);
		return;
	}
	const folder = pick === "manifest" ? parentDir(path) : path;
	await sourcesAddLocalRepo(folder, true);
	// Best-effort hot reload while writing the plugin; ignore if unavailable.
	try {
		await sourcesWatchLocal(folder, true);
	} catch {
		/* ponytail: watch is desktop/dev; install already succeeded. */
	}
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
export default function useLocalPlugin(mode: Mode, onInstalled: () => void): LocalPlugin {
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
					? await open({ multiple: false, filters: [{ name: "Plugin manifest", extensions: ["json"] }] })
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
		setBusy(true);
		setError(null);
		try {
			if (isTauriRuntime()) await installLocal(pick, path, mode);
			onInstalled();
		} catch (cause) {
			setError(ipcMessage(cause, t("sources.add.localError")));
		} finally {
			setBusy(false);
		}
	}

	return { pick, busy, path, error, reset, clear, browse, install, changePath, selectPick };
}
