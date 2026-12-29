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
