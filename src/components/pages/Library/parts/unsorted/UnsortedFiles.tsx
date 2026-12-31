import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { BookOpenIcon, FolderOpenIcon, PlayIcon } from "@phosphor-icons/react";
import usePlay from "@/components/session/utils/usePlay.ts";
import useRead from "@/components/session/utils/useRead.ts";
import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { folderOf } from "../../utils/unsorted.ts";
import { useState, type ReactNode } from "react";

import type { UnsortedFile } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

/** Files shown before the rest are asked for. */
const MOST = 6;

const TOOL = `${FOCUS_RING} grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground`;

/**
 * The files that go by one name, each with a way to look at it: a name can say nothing, and a minute of the video says what it is.
 *
 * @example
 * ```tsx
 * <UnsortedFiles mode="anime" title="Frieren" files={group.files} />
 * ```
 */
export default function UnsortedFiles({ mode, title, files }: { mode: Mode; title: string; files: ReadonlyArray<UnsortedFile> }): ReactNode {
	// State
	const [all, setAll] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const play = usePlay();
	const read = useRead();

	// Constants
	const Open = mode === "manga" ? BookOpenIcon : PlayIcon;

	// Functions
	function open({ file }: UnsortedFile): void {
		if (mode === "manga") read({ fileId: file.id, name: file.name });
		else play({ fileId: file.id, seriesId: null, series: title, cover: null, unit: null, name: file.name, path: null });
	}

	return (
		<>
			<ul className="m-0 list-none p-0">
				{(all ? files : files.slice(0, MOST)).map((entry) => {
					const { id, name, path, bytes } = entry.file;
					const [look, show] = [t("library.unsorted.look", { mode, name }), t("library.unsorted.reveal", { name })];
					return (
						<li key={id} className="flex items-center gap-1 py-1">
							<span className="min-w-0 flex-1 pr-2">
								<span title={path} className="block truncate text-[13.5px]">
									{name}
								</span>
								<span className="block truncate text-[12.5px] text-muted-foreground tabular-nums">
									{[folderOf(path), formatSizeBytes(bytes)].filter(Boolean).join(" · ")}
								</span>
							</span>
							<button type="button" data-look title={look} aria-label={look} onClick={(): void => open(entry)} className={TOOL}>
								<Open aria-hidden weight="bold" className="size-4" />
							</button>
							<button
								type="button"
								data-reveal
								title={show}
								aria-label={show}
								onClick={(): void => void revealFiles(path, t("downloads.folder.missing"))}
								className={TOOL}
							>
								<FolderOpenIcon aria-hidden weight="bold" className="size-4" />
							</button>
						</li>
					);
				})}
			</ul>
			{files.length > MOST && (
				<button
					type="button"
					aria-expanded={all}
					onClick={(): void => setAll(!all)}
					className={`${FOCUS_RING} mt-2 rounded-sm text-[13px] font-medium underline decoration-foreground/40 underline-offset-4 hover:decoration-primary`}
				>
					{all ? t("library.unsorted.files.fewer") : t("library.unsorted.files.all", { count: files.length })}
				</button>
			)}
		</>
	);
}
