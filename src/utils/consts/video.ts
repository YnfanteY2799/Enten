/** The videos Enten's own player opens (`src-tauri/src/player/watch/kinds.rs`). */
export const VIDEO_KINDS: ReadonlyArray<string> = [
	"mkv",
	"mp4",
	"m4v",
	"mov",
	"webm",
	"avi",
	"m2ts",
	"mts",
	"ts",
	"wmv",
	"flv",
	"mpg",
	"mpeg",
	"vob",
	"ogv",
	"ogm",
	"3gp",
];

export function isVideoPath(path: string): boolean {
	return VIDEO_KINDS.includes((/\.([^.\\/]+)$/.exec(path)?.[1] ?? "").toLowerCase());
}

/** What Enten takes for a subtitle (`src-tauri/src/library/layout.rs`). */
export const SUBTITLE_KINDS: ReadonlyArray<string> = ["srt", "ass", "ssa", "sub", "idx", "mks", "vtt", "sup"];

export function isSubtitlePath(path: string): boolean {
	return SUBTITLE_KINDS.includes((/\.([^.\\/]+)$/.exec(path)?.[1] ?? "").toLowerCase());
}
