import { readSetupDraft, syncSetupFolders, writeSetupDraft, type SetupFolders } from "./setup.ts";
import { libraryFolderSet, libraryFoldersOptions, type LibraryFolder } from "@/api/Library/index.ts";
import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { settingsGet } from "@/api/Settings/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useState } from "react";

export type FolderKind = keyof SetupFolders;

/** Every folder of a mode whose main one has files in it. */
type Used = Partial<Record<FolderKind, ReadonlyArray<LibraryFolder>>>;

type Visit = {
	/** Counts the visits to the step. What comes back for an earlier one is dropped. */
	id: number;
	defaults: SetupFolders;
	folders: SetupFolders;
	/** The folders are read. */
	ready: boolean;
	used: Used;
	problem: { kind: FolderKind; text: string } | null;
	busy: boolean;
};

export type SetupFoldersForm = Omit<Visit, "id"> & {
	/** This folder has files in it and a new path, and no answer about them. */
	asks: (kind: FolderKind) => boolean;
	/** One of them asks: Continue waits. */
	waits: boolean;
	setKind: (kind: FolderKind, value: string) => void;
	answer: (kind: FolderKind, old: "move" | "keep") => Promise<void>;
};

const EMPTY: SetupFolders = { anime: "", manga: "" };
export const FOLDER_KINDS: ReadonlyArray<FolderKind> = ["anime", "manga"];
/** What `library_folder_set` can say no with, and has words for. */
const ERRORS: ReadonlySet<string> = new Set(["folder_overlaps", "folder_refused", "folder_offline", "job_running", "disk_reserve"]);

function newVisit(id: number): Visit {
	return { id, defaults: EMPTY, folders: EMPTY, ready: false, used: {}, problem: null, busy: false };
}

async function readUsed(client: QueryClient): Promise<Used> {
	if (!isTauriRuntime()) return {};
	const found: Used = {};
	await Promise.all(
		FOLDER_KINDS.map(async (kind) => {
			const list = await client.fetchQuery({ ...libraryFoldersOptions(kind), staleTime: 0 }).catch(() => []);
			if (list.some(({ main, files }) => main && files > 0)) found[kind] = list;
		}),
	);
	writeSetupDraft({ foldersInUse: FOLDER_KINDS.filter((kind) => found[kind]) });
	return found;
}

/**
 * The folders of Setup step 2. The page holds them, as its Continue button waits for the same answer the step asks for.
 *
 * Trap: every visit to the step (`active`) starts again from the draft and the settings. A path that waits for its answer is in neither.
 *
 * @example
 * ```tsx
 * const folders = useSetupFolders(step === SETUP_FOLDERS_STEP);
 * ```
 */
export default function useSetupFolders(active: boolean): SetupFoldersForm {
	// State
	const [visit, setVisit] = useState<Visit>(() => newVisit(0));
	const [wasActive, setWasActive] = useState<boolean>(active);
	if (wasActive !== active) {
		setWasActive(active);
		setVisit(newVisit(visit.id + 1));
	}

	// Hooks
	const t = useT();
	const client = useQueryClient();

	// Constants
	const { id, ...form } = visit;
	const { defaults, folders, used } = form;
	const asks = (kind: FolderKind): boolean => used[kind] !== undefined && folders[kind].trim() !== "" && folders[kind].trim() !== defaults[kind];

	// Functions
	function patch(next: Partial<Visit>): void {
		setVisit((now) => (now.id === id ? { ...now, ...next } : now));
	}

	function setKind(kind: FolderKind, value: string): void {
		const next = { ...folders, [kind]: value };
		patch({ folders: next, problem: null });
		if (used[kind]) return;
		const kept = { ...next, ...Object.fromEntries(FOLDER_KINDS.filter((one) => used[one]).map((one) => [one, defaults[one]])) };
		writeSetupDraft({ folders: kept });
		if (kept.anime.trim() !== "" && kept.manga.trim() !== "") syncSetupFolders(kept);
	}

	async function answer(kind: FolderKind, old: "move" | "keep"): Promise<void> {
		const path = folders[kind].trim();
		patch({ busy: true, problem: null });
		try {
			await libraryFolderSet(kind, path, old);
			const next = { ...defaults, [kind]: path };
			patch({ defaults: next });
			writeSetupDraft({ folderDefaults: next, folders: { ...readSetupDraft().folders, ...next } });
			patch({ used: await readUsed(client) });
		} catch (cause) {
			const code = ipcCode(cause);
			patch({ problem: { kind, text: code !== null && ERRORS.has(code) ? t(`settings.folders.${code}`) : ipcMessage(cause, t("undo.failed")) } });
		} finally {
			patch({ busy: false });
		}
	}

	// Effects
	useEffect(() => {
		if (!active) return;
		let cancelled = false;

		async function load(): Promise<void> {
			const draft = readSetupDraft();
			let loaded: SetupFolders = draft.folderDefaults ?? EMPTY;

			try {
				const { folders: now } = await settingsGet();
				if (now) loaded = { anime: now.anime, manga: now.manga };
			} catch {
				/* browser — keep draft / empty */
			}
			const found = await readUsed(client);
			if (cancelled) return;

			// One with files in it is what the settings say: a draft can be older than a change there.
			const next: SetupFolders = {
				anime: found.anime ? loaded.anime : (draft.folders?.anime ?? loaded.anime),
				manga: found.manga ? loaded.manga : (draft.folders?.manga ?? loaded.manga),
			};
			setVisit((now) => ({ ...now, used: found, defaults: loaded, folders: next, ready: true }));
			writeSetupDraft({ folderDefaults: loaded, folders: next });
		}

		void load();
		return () => {
			cancelled = true;
		};
	}, [active, client]);

	return { ...form, asks, waits: FOLDER_KINDS.some(asks), setKind, answer };
}
