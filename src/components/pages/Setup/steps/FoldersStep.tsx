import { commitSetupFolders, readSetupDraft, writeSetupDraft, type SetupFolders } from "@/components/pages/Setup/utils/setup.ts";
import FolderCard from "@/components/ui/cards/folder/index.tsx";
import { BookOpenTextIcon, TelevisionSimpleIcon } from "@phosphor-icons/react";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useEffect, useState, type ReactNode } from "react";
import { syncSettingsPatch } from "@/utils/uiPrefs.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";

type FolderKind = keyof SetupFolders;

/** Parent registers this so Continue can fill empty paths with defaults. */
type FoldersStepProps = { onRegisterCommit: (commit: () => void) => void };

const EMPTY: SetupFolders = { anime: "", manga: "" };

/**
 * Setup step 2 — anime / manga library folders. Browse uses the system folder
 * dialog; empty fields keep an inline hint and fall back to defaults on Continue.
 *
 * Trap: draft survives Back / reload via sessionStorage (memory if storage throws).
 *
 * @example
 * ```tsx
 * <FoldersStep onRegisterCommit={(fn) => { foldersCommitRef.current = fn; }} />
 * ```
 */
export default function FoldersStep({ onRegisterCommit }: FoldersStepProps): ReactNode {
	// State
	const [defaults, setDefaults] = useState<SetupFolders>(EMPTY);
	const [folders, setFolders] = useState<SetupFolders>(EMPTY);
	const [ready, setReady] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Constants
	const animeEmpty = ready && folders.anime.trim() === "";
	const mangaEmpty = ready && folders.manga.trim() === "";

	// Functions
	function persist(next: SetupFolders): void {
		setFolders(next);
		writeSetupDraft({ folders: next });
		if (next.anime.trim() !== "" && next.manga.trim() !== "") syncSettingsPatch({ folders: next });
	}

	function setKind(kind: FolderKind, value: string): void {
		persist({ ...folders, [kind]: value });
	}

	async function browse(kind: FolderKind): Promise<void> {
		if (!isTauriRuntime()) return;
		try {
			const current = folders[kind].trim() || defaults[kind] || undefined;
			const selected = await open({
				directory: true,
				multiple: false,
				defaultPath: current,
				title: t(kind === "anime" ? "setup.folders.anime" : "setup.folders.manga"),
			});
			if (typeof selected !== "string" || selected === "") return;
			setFolders((prev) => {
				const next = { ...prev, [kind]: selected };
				writeSetupDraft({ folders: next });
				syncSettingsPatch({ folders: next });
				return next;
			});
		} catch {
			/* user cancel / plugin missing — leave the field alone */
		}
	}

	// Effects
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

			try {
				const settings = await invoke<{ folders?: SetupFolders }>("settings_get");
				if (settings.folders) loaded = settings.folders;
			} catch {
				/* browser — keep draft / empty */
			}

			if (cancelled) return;

			const next: SetupFolders = {
				anime: draft.folders?.anime ?? loaded.anime,
				manga: draft.folders?.manga ?? loaded.manga,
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
	}, []);

	return (
		<div className="flex flex-col gap-5">
			<div>
				<h2 className="font-heading text-[28px] leading-[1.15] font-bold tracking-[-0.02em] text-balance">{t("setup.folders.title")}</h2>
				<p className="mt-2.5 max-w-[42ch] text-[14px] leading-relaxed text-pretty text-muted-foreground">{t("setup.folders.body")}</p>
			</div>

			<div className="flex flex-col gap-3">
				<FolderCard
					mark="庫"
					ink="anime"
					Icon={TelevisionSimpleIcon}
					title={t("setup.folders.anime")}
					body={t("setup.folders.animeBody")}
					value={folders.anime}
					placeholder={defaults.anime || t("setup.folders.placeholder")}
					empty={animeEmpty}
					emptyHint={t("setup.folders.emptyHint")}
					browseLabel={t("setup.folders.browse")}
					onChange={(value: string): void => setKind("anime", value)}
					onBrowse={(): void => void browse("anime")}
				/>
				<FolderCard
					mark="棚"
					ink="manga"
					Icon={BookOpenTextIcon}
					title={t("setup.folders.manga")}
					body={t("setup.folders.mangaBody")}
					value={folders.manga}
					placeholder={defaults.manga || t("setup.folders.placeholder")}
					empty={mangaEmpty}
					emptyHint={t("setup.folders.emptyHint")}
					browseLabel={t("setup.folders.browse")}
					onChange={(value: string): void => setKind("manga", value)}
					onBrowse={(): void => void browse("manga")}
				/>
			</div>

			<p className="text-[12.5px] leading-relaxed text-pretty text-muted-foreground">{t("setup.folders.hint")}</p>
		</div>
	);
}
