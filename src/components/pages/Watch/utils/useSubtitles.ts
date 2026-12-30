import { languageOf, leftKey, pickSubtitles, wholePairs } from "@/components/pages/Series/utils/subtitles.ts";
import { playerAddSubtitles, playerDropSubtitles } from "@/api/Player/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useEffect, useEffectEvent, useState } from "react";
import { filesBin, LIBRARY_KEY } from "@/api/Library/index.ts";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { takeSubtitles } from "@/stores/addStore.ts";
import { showToast } from "@/stores/undoStore.ts";

import type { Live } from "./useLive.ts";

const TOAST = "watch-subtitles";

/**
 * *Add subtitles…* for what plays (F44), from the panel or dropped on the video. An episode of the Library gets a copy beside its video; for
 * another video they stay where they are, and Enten remembers where.
 *
 * @example
 * ```ts
 * const { pick, busy } = useSubtitles(watch);
 * ```
 */
export default function useSubtitles({ state, act }: Pick<Live, "state" | "act">): { pick: () => Promise<void>; busy: boolean } {
	// State
	const [busy, setBusy] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const client = useQueryClient();

	// Constants
	const plays = state !== null;

	// Functions
	function fail(cause: unknown): void {
		showToast({ key: TOAST, tone: "error", text: ipcMessage(cause, t("undo.failed")) });
	}

	async function add(picked: ReadonlyArray<string>): Promise<void> {
		if (busy || !state || picked.length === 0) return;
		const there = state.tracks.filter(({ kind }) => kind === "subs");
		// Without any there is nothing to go back to: *off* would count for the next episodes too.
		const before = there.length === 0 ? undefined : (there.find(({ selected }) => selected)?.id ?? null);
		setBusy(true);
		try {
			const files = wholePairs(picked).map((path) => ({ path, lang: languageOf(path) }));
			const { added, fileIds, paths, left } = await playerAddSubtitles(files);
			if (fileIds.length > 0) void client.invalidateQueries({ queryKey: [LIBRARY_KEY] });
			if (added > 0) {
				const text = t(state.fileId === null ? "watch.subs.added.video" : "watch.subs.added.library", { count: added });
				// Of its own: a second one with the same key would keep the *Undo* of the first.
				showToast({ key: `${TOAST}-${paths[0]}`, tone: "done", wrap: true, text, undo: () => void takeAway(paths, fileIds, before) });
			}
			const [first] = left;
			if (first) {
				const text = t("watch.subs.left", { count: left.length, why: t(leftKey(first.reason)) });
				showToast({ key: `${TOAST}-left`, tone: "error", seconds: 8, wrap: true, text });
			}
		} catch (cause) {
			fail(cause);
		} finally {
			setBusy(false);
		}
	}

	async function takeAway(paths: ReadonlyArray<string>, fileIds: ReadonlyArray<number>, before: number | null | undefined): Promise<void> {
		try {
			// By now another video can play, and its subtitles are no business of this.
			await playerDropSubtitles(paths).catch(() => undefined);
			if (fileIds.length > 0) {
				await filesBin(fileIds);
				await client.invalidateQueries({ queryKey: [LIBRARY_KEY] });
			}
			if (before !== undefined) act({ do: "subs", track: before });
		} catch (cause) {
			fail(cause);
		}
	}

	async function pick(): Promise<void> {
		if (!isTauriRuntime()) return;
		try {
			await add(await pickSubtitles(t("series.subtitle.pick"), t("series.subtitle.kind")));
		} catch (cause) {
			fail(cause);
		}
	}

	// Memoized Functions
	const takeDrop = useEffectEvent((paths: ReadonlyArray<string>): void => void add(paths));

	// Effects
	useEffect(() => (plays ? takeSubtitles((paths) => takeDrop(paths)) : undefined), [plays]);

	return { pick, busy };
}
