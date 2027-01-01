import { BookOpenIcon, DownloadSimpleIcon, FolderOpenIcon, PlayIcon, SpinnerGapIcon, WaveformIcon, type Icon } from "@phosphor-icons/react";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import useOnDisk from "@/components/pages/Home/utils/useOnDisk.ts";
import usePlay from "@/components/session/utils/usePlay.ts";
import useRead from "@/components/session/utils/useRead.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { bookOf, targetOf } from "../utils/play.ts";
import { unitOf } from "../utils/owned.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { SearchGet } from "@/components/pages/Search/utils/useSearchGet.ts";
import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile } from "@/api/Library/index.ts";
import type { Release } from "../utils/releases.ts";
import type { ReactNode } from "react";

const BUTTON = "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-semibold transition-colors";

/** Get, and what became of it. */
function GetButton({ release, get }: { release: Release; get: SearchGet }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { key, hit } = release;
	const phase = get.phases[key] ?? "idle";
	const still = phase === "loading" || phase === "queued";
	const label = t(`search.row.${phase === "loading" ? "getting" : phase === "queued" ? "queued" : phase === "error" ? "retry" : "get"}`);

	return (
		<button
			type="button"
			aria-disabled={still}
			aria-label={`${label}: ${hit.title}`}
			onClick={(): void => {
				if (!still) void get.start(hit, key, release.of);
			}}
			className={cn(FOCUS_RING, BUTTON, phase === "queued" ? "bg-primary/12 text-primary" : "bg-foreground/8 hover:bg-foreground/15")}
		>
			{phase === "loading" ? (
				<SpinnerGapIcon aria-hidden weight="bold" className="size-4 motion-safe:animate-spin" />
			) : (
				phase !== "queued" && <DownloadSimpleIcon aria-hidden weight="bold" className="size-4" />
			)}
			{label}
		</button>
	);
}

/** What the button for a file that is here says, and its icon. */
function lookOf({ isVideo, isBook, on }: Record<"isVideo" | "isBook" | "on", boolean>): { text: string; glyph: Icon } {
	if (isVideo) return on ? { text: "series.releases.playing", glyph: WaveformIcon } : { text: "series.releases.play", glyph: PlayIcon };
	return isBook ? { text: "reader.action", glyph: BookOpenIcon } : { text: "series.releases.show", glyph: FolderOpenIcon };
}

/** *Play* or *Read* for the release that is here. What is neither shows its folder. */
export function MineButton({ page, name, file }: { page: SeriesPageModel; name: string; file: LibraryFile }): ReactNode {
	// Hooks
	const t = useT();
	const play = usePlay();
	const read = useRead();
	const on = usePlayerStore((state) => state.open.has(file.id));
	const starting = usePlayerStore((state) => state.starting === file.id);

	// Constants
	const unit = unitOf(page.detail, file);
	const target = targetOf(page.detail, file, unit);
	const book = bookOf(page.detail, file, unit, t);
	const look = lookOf({ isVideo: target !== null, isBook: book !== null, on });
	const label = t(look.text);
	const Glyph = starting ? SpinnerGapIcon : look.glyph;

	// Functions
	function open(): void {
		if (target) play(target);
		// This release, whoever's chapters are usually read.
		else if (book) read({ ...book, exact: true });
		else void revealFiles(file.path, t("series.file.gone"));
	}

	return (
		<button
			type="button"
			data-release-play
			aria-disabled={starting}
			aria-label={`${label}: ${name}`}
			onClick={open}
			className={cn(FOCUS_RING, BUTTON, "bg-primary text-primary-foreground hover:bg-primary/90")}
		>
			<Glyph aria-hidden weight={(target || book) && !on && !starting ? "fill" : "bold"} className={cn("size-4", starting && "motion-safe:animate-spin")} />
			{label}
		</button>
	);
}

/**
 * What to do with a release: *Play* when it is here (`file`), how far it is while it comes, else *Get*.
 *
 * @example
 * ```tsx
 * <ReleaseAction page={page} release={release} file={mine.get(release.key)} />
 * ```
 */
export default function ReleaseAction({ page, release, file }: { page: SeriesPageModel; release: Release; file: LibraryFile | undefined }): ReactNode {
	// Hooks
	const t = useT();
	const coming = useOnDisk(release.hit);

	if (file) return <MineButton page={page} name={release.hit.title} file={file} />;
	if (coming && coming.state !== "here" && coming.state !== "stopped" && coming.pct < 100) {
		return (
			<Link
				to={`/Downloads?t=${String(coming.torrentId)}`}
				aria-label={t("series.releases.coming", { percent: coming.pct })}
				className={cn(FOCUS_RING, BUTTON, "bg-primary/12 text-primary tabular-nums hover:bg-primary/20")}
			>
				<DownloadSimpleIcon aria-hidden weight="bold" className="size-4" />
				{coming.pct}%
			</Link>
		);
	}
	return <GetButton release={release} get={page.get} />;
}
