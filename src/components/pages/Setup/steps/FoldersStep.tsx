import { commitSetupFolders, readSetupDraft, syncSetupFolders, writeSetupDraft, type SetupFolders } from "@/components/pages/Setup/utils/setup.ts";
import { libraryFolderSet, libraryFoldersOptions, type LibraryFolder } from "@/api/Library/index.ts";
import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import SetupStepHeader from "@/components/pages/Setup/parts/SetupStepHeader.tsx";
import MoveQuestion from "@/components/ui/cards/folder/MoveQuestion.tsx";
import FolderCard from "@/components/ui/cards/folder/index.tsx";
import { BookOpenTextIcon, TelevisionSimpleIcon } from "@phosphor-icons/react";
import { useEffect, useState, type ReactNode } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { settingsGet } from "@/api/Settings/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { open } from "@tauri-apps/plugin-dialog";

type FolderKind = keyof SetupFolders;

type FoldersStepProps = {
	/** Parent registers this so Continue can fill empty paths with defaults. */
	onRegisterCommit: (commit: () => void) => void;
	/** False while a folder with files in it has a new path and no answer about them. */
	onReadyChange: (ready: boolean) => void;
};

const EMPTY: SetupFolders = { anime: "", manga: "" };
const KINDS: ReadonlyArray<FolderKind> = ["anime", "manga"];
/** What `library_folder_set` can say no with, and has words for. */
const ERRORS: ReadonlySet<string> = new Set(["folder_overlaps", "folder_refused", "folder_offline", "job_running", "disk_reserve"]);
/** Beside the main one, as `library_folder_add` takes them. */
const MOST_MORE = 8;

const CARDS = {
	anime: { mark: "庫", Icon: TelevisionSimpleIcon, title: "setup.folders.anime", body: "setup.folders.animeBody" },
	manga: { mark: "棚", Icon: BookOpenTextIcon, title: "setup.folders.manga", body: "setup.folders.mangaBody" },
} as const;

/** Every folder of a mode whose main one has files in it. */
type Used = Partial<Record<FolderKind, ReadonlyArray<LibraryFolder>>>;

async function readUsed(client: QueryClient): Promise<Used> {
	if (!isTauriRuntime()) return {};
	const found: Used = {};
	for (const kind of KINDS) {
		const list = await client.fetchQuery({ ...libraryFoldersOptions(kind), staleTime: 0 }).catch(() => []);
		if (list.some(({ main, files }) => main && files > 0)) found[kind] = list;
	}
	writeSetupDraft({ foldersInUse: KINDS.filter((kind) => found[kind]) });
	return found;
}

/**
 * Setup step 2 — anime / manga library folders. Browse uses the system folder
 * dialog; empty fields keep an inline hint and fall back to defaults on Continue.
 *
 * Run again, a folder that has files in it asks what to do with them, as Settings does (D-88), and Continue waits for the answer.
 *
 * Trap: draft survives Back / reload via sessionStorage (memory if storage throws). A path that waits for its answer is never in it.
 *
 * @example
 * ```tsx
 * <FoldersStep onReadyChange={setFoldersReady} onRegisterCommit={(fn) => { foldersCommitRef.current = fn; }} />
 * ```
 */
export default function FoldersStep({ onRegisterCommit, onReadyChange }: FoldersStepProps): ReactNode {
	// State
	const [defaults, setDefaults] = useState<SetupFolders>(EMPTY);
	const [folders, setFolders] = useState<SetupFolders>(EMPTY);
	const [ready, setReady] = useState<boolean>(false);
	const [used, setUsed] = useState<Used>({});
	const [problem, setProblem] = useState<{ kind: FolderKind; text: string } | null>(null);
	const [busy, setBusy] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const client = useQueryClient();

	// Constants
	const asks = (kind: FolderKind): boolean => used[kind] !== undefined && folders[kind].trim() !== "" && folders[kind].trim() !== defaults[kind];
	const waits = KINDS.some(asks);

	// Functions
	function setKind(kind: FolderKind, value: string): void {
		const next = { ...folders, [kind]: value };
		setFolders(next);
		setProblem(null);
		if (used[kind]) return;
		const kept = { ...next, ...Object.fromEntries(KINDS.filter((one) => used[one]).map((one) => [one, defaults[one]])) };
		writeSetupDraft({ folders: kept });
		if (kept.anime.trim() !== "" && kept.manga.trim() !== "") syncSetupFolders(kept);
	}

	async function browse(kind: FolderKind): Promise<void> {
		if (!isTauriRuntime()) return;
		const selected = await open({
			directory: true,
			multiple: false,
			title: t(CARDS[kind].title),
			defaultPath: folders[kind].trim() || defaults[kind] || undefined,
		}).catch(() => null);
		if (typeof selected === "string" && selected !== "") setKind(kind, selected);
	}

	async function answer(kind: FolderKind, old: "move" | "keep"): Promise<void> {
		const path = folders[kind].trim();
		setBusy(true);
		setProblem(null);
		try {
			await libraryFolderSet(kind, path, old);
			const next = { ...defaults, [kind]: path };
			setDefaults(next);
			writeSetupDraft({ folderDefaults: next, folders: { ...readSetupDraft().folders, ...next } });
			setUsed(await readUsed(client));
		} catch (cause) {
			const code = ipcCode(cause);
			setProblem({ kind, text: code !== null && ERRORS.has(code) ? t(`settings.folders.${code}`) : ipcMessage(cause, t("undo.failed")) });
		} finally {
			setBusy(false);
		}
	}

	// Effects
	useEffect(() => onReadyChange(!waits), [onReadyChange, waits]);
	useEffect(() => (): void => onReadyChange(true), [onReadyChange]);

	useEffect(() => {
		onRegisterCommit(() => {
			commitSetupFolders();
		});
	}, [onRegisterCommit]);

	useEffect(() => {
		let cancelled = false;

		async function load(): Promise<void> {
			const draft = readSetupDraft();
			let loaded: SetupFolders = draft.folderDefaults ?? EMPTY;
			let now: SetupFolders | null = null;

			try {
				const settings = await settingsGet();
				now = settings.folders ?? null;
				if (now) loaded = { anime: now.anime, manga: now.manga };
			} catch {
				/* browser — keep draft / empty */
			}
			const found = await readUsed(client);
			if (cancelled) return;
			setUsed(found);

			// One with files in it is what the settings say: a draft can be older than a change there.
			const next: SetupFolders = {
				anime: found.anime ? loaded.anime : (draft.folders?.anime ?? loaded.anime),
				manga: found.manga ? loaded.manga : (draft.folders?.manga ?? loaded.manga),
			};
			setDefaults(loaded);
			setFolders(next);
			writeSetupDraft({ folderDefaults: loaded, folders: next });
			setReady(true);
		}

		void load();
		return () => {
			cancelled = true;
		};
	}, [client]);

	return (
		<div className="flex flex-col gap-5">
			<SetupStepHeader title={t("setup.folders.title")} body={t("setup.folders.body")} />

			<div className="flex flex-col gap-3">
				{KINDS.map((kind) => {
					const { mark, Icon, title, body } = CARDS[kind];
					const main = used[kind]?.find((folder) => folder.main);
					const path = folders[kind].trim();
					return (
						<FolderCard
							key={kind}
							ink={kind}
							mark={mark}
							Icon={Icon}
							title={t(title)}
							body={t(body)}
							value={folders[kind]}
							placeholder={defaults[kind] || t("setup.folders.placeholder")}
							empty={ready && path === ""}
							emptyHint={t("setup.folders.emptyHint")}
							browseLabel={t("setup.folders.browse")}
							onChange={(value: string): void => setKind(kind, value)}
							onBrowse={(): void => void browse(kind)}
						>
							{main && asks(kind) && (
								<MoveQuestion
									to={path}
									from={main}
									busy={busy}
									full={(used[kind]?.filter((folder) => !folder.main && folder.path !== path).length ?? 0) >= MOST_MORE}
									onAnswer={(old): void => void answer(kind, old)}
									onCancel={(): void => setKind(kind, defaults[kind])}
								/>
							)}
							{problem?.kind === kind && (
								<p role="alert" className="text-[13px] leading-relaxed text-destructive">
									{problem.text}
								</p>
							)}
						</FolderCard>
					);
				})}
			</div>

			<p className="text-[12.5px] leading-relaxed text-pretty text-muted-foreground">{t("setup.folders.hint")}</p>
		</div>
	);
}
