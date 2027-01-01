import { FOLDER_KINDS, type FolderKind, type SetupFoldersForm } from "@/components/pages/Setup/utils/useSetupFolders.ts";
import { commitSetupFolders } from "@/components/pages/Setup/utils/setup.ts";
import SetupStepHeader from "@/components/pages/Setup/parts/SetupStepHeader.tsx";
import MoveQuestion from "@/components/ui/cards/folder/MoveQuestion.tsx";
import FolderCard from "@/components/ui/cards/folder/index.tsx";
import { BookOpenTextIcon, TelevisionSimpleIcon } from "@phosphor-icons/react";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useEffect, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { open } from "@tauri-apps/plugin-dialog";

type FoldersStepProps = {
	/** Parent registers this so Continue can fill empty paths with defaults. */
	onRegisterCommit: (commit: () => void) => void;
	/** Held by the page, which waits for the same answer. */
	form: SetupFoldersForm;
};

/** Beside the main one, as `library_folder_add` takes them. */
const MOST_MORE = 8;

const CARDS = {
	anime: { mark: "庫", Icon: TelevisionSimpleIcon, title: "setup.folders.anime", body: "setup.folders.animeBody" },
	manga: { mark: "棚", Icon: BookOpenTextIcon, title: "setup.folders.manga", body: "setup.folders.mangaBody" },
} as const;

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
 * <FoldersStep form={foldersForm} onRegisterCommit={(fn) => { foldersCommitRef.current = fn; }} />
 * ```
 */
export default function FoldersStep({ onRegisterCommit, form }: FoldersStepProps): ReactNode {
	// Props
	const { defaults, folders, ready, used, problem, busy, asks, setKind, answer } = form;

	// Hooks
	const t = useT();

	// Functions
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

	// Effects
	useEffect(() => {
		onRegisterCommit(() => {
			commitSetupFolders();
		});
	}, [onRegisterCommit]);

	return (
		<div className="flex flex-col gap-5">
			<SetupStepHeader title={t("setup.folders.title")} body={t("setup.folders.body")} />

			<div className="flex flex-col gap-3">
				{FOLDER_KINDS.map((kind) => {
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
