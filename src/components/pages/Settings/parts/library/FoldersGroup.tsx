import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import useLibraryFolders from "../../utils/useLibraryFolders.ts";
import { FolderPlusIcon, WarningIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import MoveQuestion from "@/components/ui/cards/folder/MoveQuestion.tsx";
import FolderRow from "./FolderRow.tsx";
import { AnimatePresence } from "motion/react";

import type { LibraryFolder } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";
import { useRef, useState, type ReactNode } from "react";

/** Beside the main one, as `library_folder_add` takes them. */
const MOST_MORE = 8;

/**
 * *Folders* (D-88): every folder of the library of this mode, *Change* for the main one, *Add a folder*, and taking one away.
 *
 * @example
 * ```tsx
 * <FoldersGroup key={mode} mode={mode} />
 * ```
 */
export default function FoldersGroup({ mode }: { mode: Mode }): ReactNode {
	// Refs
	const addRef = useRef<HTMLButtonElement>(null);

	// State
	/** The folder that was picked to be the main one: what about the files in the old one? */
	const [next, setNext] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const { folders, problem, fresh, busy, moving, add, remove, pick, setMain } = useLibraryFolders(mode);

	// Constants
	const full = (folders?.length ?? 0) > MOST_MORE;

	// The new one can be one of the others: then it leaves its place to the old one.
	const others = folders?.filter(({ main, path }) => !main && path !== next).length ?? 0;

	const trouble = problem !== null && (
		<p role="alert" className="mt-3 flex items-start gap-2 text-[13px] leading-snug">
			<WarningIcon aria-hidden weight="fill" className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" />
			{problem}
		</p>
	);

	// Functions
	function focusChange(): void {
		window.setTimeout(() => document.querySelector<HTMLElement>("[data-change-folder]")?.focus(), 50);
	}

	async function change(main: LibraryFolder): Promise<void> {
		const path = await pick();
		if (path === null || path === main.path) return;
		// Nothing to ask about an empty one.
		if (main.files === 0) await setMain(path, "move");
		else setNext(path);
	}

	async function answer(old: "move" | "keep"): Promise<void> {
		if (next !== null && (await setMain(next, old))) setNext(null);
		focusChange();
	}

	/** The row had the focus, and it is gone. */
	async function takeOut(folder: LibraryFolder): Promise<void> {
		await remove(folder);
		window.setTimeout(() => addRef.current?.focus(), 50);
	}

	return (
		<>
			<SettingGroupTitle>{t("settings.folders.title", { mode })}</SettingGroupTitle>
			<ul aria-busy={folders === undefined} aria-label={t("settings.folders.title", { mode })} data-folders>
				<AnimatePresence initial={false}>
					{folders?.map((folder) => (
						<FolderRow
							key={folder.path}
							folder={folder}
							alone={folders.length === 1}
							fresh={fresh === folder.path}
							busy={busy || moving}
							onRemove={takeOut}
							onChange={(): void => void change(folder)}
						>
							{folder.main && next !== null && (
								<>
									<MoveQuestion
										focus
										to={next}
										key={next}
										from={folder}
										busy={busy || moving}
										full={others >= MOST_MORE}
										onAnswer={(old): void => void answer(old)}
										onCancel={(): void => {
											setNext(null);
											focusChange();
										}}
									/>
									{trouble}
								</>
							)}
						</FolderRow>
					))}
				</AnimatePresence>
			</ul>
			<div className="border-b border-border/50 py-3.5 last:border-b-0">
				<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
					<p className="min-w-0 flex-1 basis-72 text-[12.5px] leading-snug text-muted-foreground">
						{moving ? t("settings.folders.job_running") : full ? t("settings.folders.full", { count: MOST_MORE }) : t("settings.folders.hint", { mode })}
					</p>
					<button
						type="button"
						ref={addRef}
						data-add-folder
						disabled={busy || moving || full || folders === undefined}
						onClick={(): void => void add()}
						className={cn(
							FOCUS_RING,
							"inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-border px-4 text-[13px] font-medium transition-colors hover:bg-foreground/5 disabled:opacity-50",
						)}
					>
						<FolderPlusIcon aria-hidden weight="bold" className="size-4" />
						{t("settings.folders.add")}
					</button>
				</div>
				{next === null && trouble}
			</div>
		</>
	);
}
