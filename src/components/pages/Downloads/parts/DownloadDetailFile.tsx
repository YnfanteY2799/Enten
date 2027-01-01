import SafetyBadgeChip from "@/components/ui/safety/SafetyBadgeChip.tsx";
import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import { fileKind, KIND_ICON, videoTags } from "@/utils/functions/fileKind.ts";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { reasonKey } from "@/components/ui/safety/utils/reasons.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { BookOpenIcon, PlayIcon } from "@phosphor-icons/react";
import RoundButton from "./RoundButton.tsx";
import DitherProgress from "./DitherProgress.tsx";
import { useId, type ReactNode } from "react";

import type { OpensAs } from "../utils/useCanWatch.ts";
import type { FileReport } from "@/api/Safety/index.ts";
import type { MetaFile } from "@/api/Torrents/index.ts";
import type { Mode, SafetyBadge } from "@/types/common.ts";

type DownloadDetailFileProps = {
	file: MetaFile;
	/** The torrent's name, for the main file: that one often leaves the quality out of its own. */
	release: string;
	/** The box cannot be changed. */
	locked: boolean;
	/** `null` when it is not known. */
	doneBytes: number | null;
	moving: boolean;
	badge: SafetyBadge;
	report: FileReport | undefined;
	mode: Mode;
	onToggle: (selected: boolean) => void;
	/** `null`: it cannot be watched or read yet, or from somewhere else. */
	opens: OpensAs | null;
	onWatch: (as: OpensAs) => void;
};

/** What the file is in a few words: `Video · 1080p · HEVC`. */
function FileFacts({ file, release, badge }: Pick<DownloadDetailFileProps, "file" | "release" | "badge">): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const kind = fileKind(file.path);
	const Glyph = KIND_ICON[kind];
	const tags = kind === "video" ? videoTags(`${file.path} ${release}`) : [];

	return (
		<p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted-foreground">
			<Glyph aria-hidden className="size-3.5 shrink-0" />
			{[t(`downloads.files.kind.${kind}`), ...tags].join(" · ")}
			{badge !== "unchecked" && <SafetyBadgeChip badge={badge} />}
		</p>
	);
}

/** The line of ink of a wanted file, while only a part of it is here. */
function FileInk({ file, label, fraction, moving }: Pick<DownloadDetailFileProps, "file" | "moving"> & { label: string; fraction: number | null }): ReactNode {
	if (!file.selected || fraction === null || fraction <= 0 || fraction >= 1) return null;

	return (
		<DitherProgress
			rows={4}
			fraction={fraction}
			label={label}
			motion={moving ? "flow" : "still"}
			className={cn("mt-1", moving ? "text-primary" : "text-muted-foreground")}
		/>
	);
}

/**
 * One file of a torrent: pick box, what it is, the Safety verdict, and how much of it is here.
 *
 * @example
 * ```tsx
 * <DownloadDetailFile moving file={file} release={torrent.name} badge="clean" report={fileReport} mode="anime" doneBytes={0} locked={false} onToggle={pick} opens={null} onWatch={watch} />
 * ```
 */
export default function DownloadDetailFile(props: DownloadDetailFileProps): ReactNode {
	// Props
	const { file, release, locked, badge, report, mode, moving, doneBytes, opens, onToggle, onWatch } = props;

	// Hooks
	const t = useT();
	const boxId = useId();

	// Constants
	const cut = file.path.replace(/\\/g, "/").lastIndexOf("/") + 1;
	const fraction = doneBytes === null || file.sizeBytes <= 0 ? null : Math.min(1, doneBytes / file.sizeBytes);

	return (
		<li className={cn("relative flex items-start gap-3.5 px-4 py-3.5 transition-colors", !locked && "hover:bg-foreground/3")}>
			<Checkbox id={boxId} value={file.selected} disabled={locked} onChange={onToggle} className="relative z-10 mt-0.5" />
			<div className="flex min-w-0 flex-1 flex-col gap-1">
				<label
					htmlFor={boxId}
					className={cn("font-mono text-[12.5px] leading-snug break-all after:absolute after:inset-0", !file.selected && "text-foreground/55")}
				>
					{cut > 0 && <span className="text-muted-foreground">{file.path.slice(0, cut)}</span>}
					{file.path.slice(cut)}
				</label>
				<FileFacts file={file} release={release} badge={badge} />
				{report?.reason && (
					<p className="text-[12.5px] text-amber-800 dark:text-amber-200/90">{t(`search.get.why.${reasonKey(report.reason)}`, { mode, why: "" })}</p>
				)}
				<FileInk file={file} label={file.path.slice(cut)} fraction={fraction} moving={moving} />
			</div>
			<div className="shrink-0 text-end text-[12.5px] tabular-nums">
				<p className="font-medium">{formatSizeBytes(file.sizeBytes)}</p>
				{file.selected && fraction !== null && <p className="text-muted-foreground">{Math.floor(fraction * 100)}%</p>}
			</div>
			{opens && (
				<div className="relative z-10 shrink-0">
					<RoundButton
						busy={false}
						name={file.path.slice(cut)}
						onClick={(): void => onWatch(opens)}
						label={t(`downloads.menu.${opens}`)}
						icon={opens === "read" ? BookOpenIcon : PlayIcon}
					/>
				</div>
			)}
		</li>
	);
}
