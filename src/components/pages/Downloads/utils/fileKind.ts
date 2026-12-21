import { BookOpenIcon, FileIcon, FileTextIcon, FilmStripIcon, ImageIcon, MusicNotesIcon, SubtitlesIcon, TextAaIcon, type Icon } from "@phosphor-icons/react";

export type FileKind = "video" | "subtitles" | "audio" | "image" | "book" | "font" | "text" | "other";

const EXTENSIONS: Record<Exclude<FileKind, "other">, ReadonlyArray<string>> = {
	video: ["mkv", "mp4", "avi", "webm", "m4v", "ts", "m2ts", "mov", "wmv", "ogm"],
	subtitles: ["ass", "srt", "ssa", "sub", "idx", "sup", "vtt"],
	audio: ["flac", "mka", "mp3", "aac", "m4a", "opus", "ogg", "wav"],
	image: ["jpg", "jpeg", "png", "webp", "gif", "avif"],
	book: ["cbz", "cbr", "cb7", "epub", "pdf", "zip", "rar", "7z"],
	font: ["ttf", "otf", "ttc"],
	text: ["txt", "nfo", "md"],
};

export const KIND_ICON: Record<FileKind, Icon> = {
	video: FilmStripIcon,
	subtitles: SubtitlesIcon,
	audio: MusicNotesIcon,
	image: ImageIcon,
	book: BookOpenIcon,
	font: TextAaIcon,
	text: FileTextIcon,
	other: FileIcon,
};

/** Tags people put in release names, and how to write them. */
const VIDEO_TAGS: ReadonlyArray<readonly [RegExp, string]> = [
	[/\b(?:2160p|4k)\b/i, "2160p"],
	[/\b1080p\b/i, "1080p"],
	[/\b720p\b/i, "720p"],
	[/\b480p\b/i, "480p"],
	[/\b(?:hevc|[xh]\.?265)\b/i, "HEVC"],
	[/\b(?:avc|[xh]\.?264)\b/i, "H.264"],
	[/\bav1\b/i, "AV1"],
	[/\b(?:10.?bits?|hi10p?)\b/i, "10-bit"],
];

export function fileKind(path: string): FileKind {
	const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
	const kinds = Object.keys(EXTENSIONS) as Array<keyof typeof EXTENSIONS>;
	return kinds.find((kind) => EXTENSIONS[kind].includes(extension)) ?? "other";
}

/**
 * Quality and codec of a video, as far as the names give them away.
 *
 * @example
 * ```ts
 * videoTags("[SubsPlease] Dandadan - 19 (1080p) HEVC 10bit.mkv"); // ["1080p", "HEVC", "10-bit"]
 * ```
 */
export function videoTags(name: string): Array<string> {
	return VIDEO_TAGS.filter(([pattern]) => pattern.test(name.replace(/_/g, " "))).map(([, tag]) => tag);
}
