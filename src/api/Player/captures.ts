import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

import type { UnitKind } from "@/api/Library/index.ts";

/** Something the user took in Enten's own player (F45). */
export type Capture = {
	/** `null`: of a video outside the Library, which has no gallery. */
	id: number | null;
	seriesId: number | null;
	unit: { kind: UnitKind; number: number } | null;
	kind: "still" | "clip" | "gif";
	path: string;
	positionS: number;
	/** `null` for a still. */
	durationS: number | null;
	note: string | null;
	createdAt: number;
	/** Its file was moved or deleted. */
	missing: boolean;
	/** The address of a small picture of it. */
	picture: string | null;
};

export const CAPTURES_KEY = "captures";

/** Lists leave it out while its removal can be undone. */
export function hiddenCaptureKey(id: number | null): string {
	return `capture-${String(id)}`;
}

/** What was captured of a series, the newest first. */
export function capturesOptions(seriesId: number) {
	return queryOptions({
		queryKey: [CAPTURES_KEY, seriesId] as const,
		queryFn: () => invoke<Array<Capture>>("captures_list", { seriesId }),
	});
}

/** The picture of the moment, saved and, as the settings say, copied. */
export function captureStill(): Promise<Capture> {
	return invoke<Capture>("capture_still");
}

/** Settles once the file is whole. Longer than its kind may be, it is cut at the end. `capture_busy`: one at a time. */
export function captureClip(gif: boolean, fromS: number, toS: number): Promise<Capture> {
	return invoke<Capture>("capture_clip", { gif, fromS, toS });
}

/** An empty note is none. */
export function captureNote(id: number, note: string): Promise<null> {
	return invoke<null>("capture_note", { id, note });
}

/** Its file goes to the recycle bin. */
export function captureRemove(id: number): Promise<null> {
	return invoke<null>("capture_remove", { id });
}
