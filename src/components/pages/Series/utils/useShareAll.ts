import { LIBRARY_KEY, shareCancel, shareCreateMany, type ShareLink, type ShareProgress } from "@/api/Library/index.ts";
import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useEffect, useState } from "react";

import type { IntlState } from "@/utils/i18n/types.ts";

type Run = { id: number; fileIds: ReadonlyArray<number> };

type UseShareAll = {
	/** The link of this run, once it is made. */
	link: ShareLink | null;
	making: boolean;
	/** `null` until the first file is read. An original link reads none. */
	progress: ShareProgress | null;
	/** *Stop making it* ended the last one. */
	stopped: boolean;
	/** Why there is no link, in words. */
	problem: string | null;
	make: (fileIds: ReadonlyArray<number>) => void;
	stop: () => void;
	reset: () => void;
};

/** The series whose dialog is open here: it says itself how the link went. */
const watched = new Set<number>();

const OWN_WORDS: ReadonlySet<string> = new Set(["share_private", "file_missing"]);
const KNOWN: ReadonlySet<string> = new Set(["share_needs_dht", "share_failed", "guard_holding"]);

function reasonOf(cause: unknown, t: IntlState["t"]): string {
	const code = ipcCode(cause);
	if (code && OWN_WORDS.has(code)) return t(`series.share.all.${code}`);
	return code && KNOWN.has(code) ? t(`series.share.${code}`) : ipcMessage(cause, t("series.share.share_failed"));
}

/**
 * Makes one link for a whole series (D-87). It goes on when the dialog closes: opened again it finds it where it is, and closed it says so
 * in a message with *Copy*.
 *
 * @example
 * ```ts
 * const { make, making, progress, link } = useShareAll(seriesId, title);
 * ```
 */
export default function useShareAll(seriesId: number, name: string): UseShareAll {
	// Hooks
	const t = useT();
	const client = useQueryClient();
	const key = ["share-all", seriesId];
	const { mutate } = useMutation({
		mutationKey: key,
		mutationFn: ({ fileIds }: Run) => shareCreateMany(seriesId, fileIds),
		onSuccess: ({ magnet }) => {
			void client.invalidateQueries({ queryKey: [LIBRARY_KEY] });
			if (watched.has(seriesId)) return;
			const copy = { label: t("series.share.copy"), run: (): void => void navigator.clipboard.writeText(magnet).catch(() => undefined) };
			showToast({ key: `share-all-${seriesId}`, tone: "done", seconds: 12, text: t("series.share.all.done", { name }), action: copy });
		},
		onError: (cause) => {
			if (watched.has(seriesId) || ipcCode(cause) === "cancelled") return;
			const text = t("series.share.all.notDone", { name, reason: reasonOf(cause, t) });
			showToast({ key: `share-all-${seriesId}`, tone: "error", seconds: 12, wrap: true, text });
		},
	});
	const runs = useMutationState({
		filters: { mutationKey: key, exact: true },
		select: ({ state }) => ({ ...state, id: (state.variables as Run | undefined)?.id }),
	});

	// State
	/** The one this dialog is about: started here, or still going when it opened. */
	const [run, setRun] = useState<number | null>(() => runs.find(({ status }) => status === "pending")?.id ?? null);
	const [progress, setProgress] = useState<ShareProgress | null>(null);

	// Hooks
	useTauriEvent<ShareProgress>("enten:share-progress", (next) => {
		if (next.seriesId === seriesId) setProgress(next);
	});

	// Constants
	const now = runs.find(({ id }) => id !== undefined && id === run);
	const stopped = now?.status === "error" && ipcCode(now.error) === "cancelled";

	// Functions
	function make(fileIds: ReadonlyArray<number>): void {
		const id = Date.now();
		setProgress(null);
		setRun(id);
		mutate({ id, fileIds });
	}

	function stop(): void {
		void shareCancel(seriesId).catch((cause: unknown) => console.error("Stopping the link failed", cause));
	}

	// Effects
	useEffect(() => {
		watched.add(seriesId);
		return (): void => void watched.delete(seriesId);
	}, [seriesId]);

	return {
		make,
		stop,
		stopped,
		progress,
		making: now?.status === "pending",
		link: now?.status === "success" ? ((now.data as ShareLink | undefined) ?? null) : null,
		problem: now?.status === "error" && !stopped ? reasonOf(now.error, t) : null,
		reset: () => setRun(null),
	};
}
