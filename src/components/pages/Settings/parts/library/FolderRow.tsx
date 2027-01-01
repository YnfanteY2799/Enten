import { FolderOpenIcon, HardDriveIcon, PlugsIcon, XIcon } from "@phosphor-icons/react";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import FoldBox from "@/components/pages/Search/parts/FoldBox.tsx";

import type { LibraryFolder } from "@/api/Library/index.ts";

type FolderRowProps = {
	folder: LibraryFolder;
	/** The only one: it needs no name for what it is. */
	alone: boolean;
	/** Just added. */
	fresh: boolean;
	busy: boolean;
	onRemove: (folder: LibraryFolder) => Promise<void>;
	/** Picks another folder. Only the main one. */
	onChange: () => void;
	/** What is asked about that change, below the row. */
	children?: ReactNode;
};

const EASE = [0.2, 0.8, 0.2, 1] as const;
const COMES_AND_GOES = { duration: 0.24, ease: EASE } as const;
const ASKS = { duration: 0.2, ease: EASE } as const;

/** Longer than this, a path may not fit on its line. */
const LONG = 40;
const FRONT = 14;
const ICON_BUTTON = cn(
	FOCUS_RING,
	"grid size-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground disabled:opacity-40",
);
const PILL = cn(FOCUS_RING, "h-8 rounded-full px-4 text-[13px] font-medium transition-colors disabled:opacity-50");

/** A long path is cut in the middle: the end of it is the name of the folder. */
function FolderPath({ path }: { path: string }): ReactNode {
	// Constants
	const cut = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"), 0);
	/** The front takes no room worth sharing: then all the rest is for the name. */
	const short = cut <= FRONT;

	return (
		<span title={path} className="flex min-w-0 text-[14px] font-medium">
			<span className={cn("truncate whitespace-pre", short && "shrink-0")}>{path.slice(0, cut)}</span>
			<span className={cn("truncate whitespace-pre", !short && "shrink-0", !short && path.length > LONG && "max-w-[70%]")}>{path.slice(cut)}</span>
		</span>
	);
}

/**
 * One folder of the library: where it is, what is in it, and whether it can be reached. Taking it away first says what leaves with it.
 *
 * Trap: the main one has no such button. It has *Change*, and is never taken away.
 *
 * @example
 * ```tsx
 * <FolderRow folder={folder} alone={false} fresh={false} busy={false} onRemove={remove} onChange={pick} />
 * ```
 */
export default function FolderRow({ folder, alone, fresh, busy, onRemove, onChange, children }: FolderRowProps): ReactNode {
	// Refs
	const removeRef = useRef<HTMLButtonElement>(null);
	const keepRef = useRef<HTMLButtonElement>(null);

	// State
	const [asking, setAsking] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Constants
	const { path, main, online, files, series, bytes, freeBytes } = folder;
	const Icon = online ? HardDriveIcon : PlugsIcon;
	const inside =
		files === 0
			? t(fresh ? "settings.folders.reading" : "settings.folders.empty")
			: t("settings.folders.inside", { files, series, size: formatSizeBytes(bytes) });
	const facts = [inside, freeBytes !== null && t("settings.folders.free", { size: formatSizeBytes(freeBytes) })].filter(Boolean).join(" · ");

	// Functions
	function show(): void {
		void revealFiles(path, t("settings.folders.folder_offline"));
	}

	function keep(): void {
		setAsking(false);
		window.setTimeout(() => removeRef.current?.focus(), 0);
	}

	// Effects
	// The question is read from here, and Esc answers it.
	useEffect(() => {
		if (asking) keepRef.current?.focus();
	}, [asking]);

	return (
		<FoldBox
			as="li"
			leave={COMES_AND_GOES}
			transition={COMES_AND_GOES}
			data-folder={main ? "main" : "more"}
			className="overflow-clip border-b border-border/50 [overflow-clip-margin:4px]"
		>
			<div className="flex items-center gap-3.5 py-3">
				<Icon aria-hidden weight="duotone" className={cn("size-6 shrink-0", online ? "text-primary" : "text-amber-700 dark:text-amber-400")} />
				<div className="min-w-0 flex-1">
					<div className="flex items-center gap-2.5">
						<FolderPath path={path} />
						{main && !alone && <span className="shrink-0 text-[12.5px] font-semibold text-primary">{t("settings.folders.main")}</span>}
					</div>
					<p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground tabular-nums">{facts}</p>
					{!online && <p className="mt-0.5 text-[12.5px] leading-snug text-amber-800 dark:text-amber-300">{t("settings.folders.away")}</p>}
				</div>
				<div className="flex shrink-0 items-center">
					<button
						type="button"
						onClick={show}
						disabled={!online}
						className={ICON_BUTTON}
						aria-label={t("settings.folders.show", { path })}
						title={t("settings.folders.showShort")}
					>
						<FolderOpenIcon aria-hidden weight="bold" className="size-4" />
					</button>
					{main && (
						<button
							type="button"
							disabled={busy}
							onClick={onChange}
							data-change-folder
							aria-label={t("settings.folders.changeLabel", { path })}
							className={cn(PILL, "ml-1 border border-border hover:bg-foreground/5")}
						>
							{t("settings.folders.change")}
						</button>
					)}
					{!main && (
						<button
							type="button"
							ref={removeRef}
							disabled={busy}
							data-remove-folder
							aria-expanded={asking}
							className={ICON_BUTTON}
							onClick={(): void => setAsking(!asking)}
							title={t("settings.folders.removeShort")}
							aria-label={t("settings.folders.remove", { path })}
						>
							<XIcon aria-hidden weight="bold" className="size-4" />
						</button>
					)}
				</div>
			</div>
			{asking && (
				<FoldBox
					role="group"
					transition={ASKS}
					aria-label={t("settings.folders.remove", { path })}
					onKeyDown={(event): void => {
						if (event.key === "Escape") keep();
					}}
					className="overflow-clip pl-9.5 [overflow-clip-margin:4px]"
				>
					<p className="max-w-[60ch] text-[13px] leading-relaxed">{t("settings.folders.leave", { files, series })}</p>
					<div className="mt-3 mb-4 flex flex-wrap gap-2">
						<button
							type="button"
							disabled={busy}
							onClick={(): void => void onRemove(folder)}
							className={cn(PILL, "bg-foreground text-background hover:bg-foreground/85")}
						>
							{t("settings.folders.removeNow")}
						</button>
						<button type="button" ref={keepRef} onClick={keep} className={cn(PILL, "border border-border hover:bg-foreground/5")}>
							{t("settings.folders.keep")}
						</button>
					</div>
				</FoldBox>
			)}
			{children && <div className="pb-4 pl-9.5">{children}</div>}
		</FoldBox>
	);
}
