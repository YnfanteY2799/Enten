import { torrentList, torrentSetOptions, type TorrentEvent } from "@/api/Torrents/index.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQueryClient } from "@tanstack/react-query";
import { LIBRARY_KEY } from "@/api/Library/index.ts";
import { useState } from "react";

type UseSharing = {
	busy: boolean;
	/** Why the last one did not work, in words. */
	problem: string | null;
	/** Stops it now, so nobody can download it from here any more, or shares it again with the same link. The files stay. */
	setShared: (torrentIds: ReadonlyArray<number>, share: boolean) => Promise<void>;
};

/**
 * Stops sharing files of the library and shares them again, and keeps what the page says about it fresh.
 *
 * Why no undo toast: both places that stop a share are dialogs, and a toast lies under them. They offer *Share again* themselves.
 *
 * @example
 * ```ts
 * const { setShared, busy, problem } = useSharing();
 * void setShared([12], false);
 * ```
 */
export default function useSharing(): UseSharing {
	// State
	const [busy, setBusy] = useState<boolean>(false);
	const [problem, setProblem] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	// A goal that was reached, a file that is gone, or *Stop* in Downloads.
	useTauriEvent<TorrentEvent>("enten:torrent-event", ({ torrent }) => {
		if (torrent.completedAt !== null) void client.invalidateQueries({ queryKey: [LIBRARY_KEY] });
	});

	// Functions
	async function setShared(torrentIds: ReadonlyArray<number>, share: boolean): Promise<void> {
		const wanted = new Set(torrentIds);
		setBusy(true);
		setProblem(null);
		const failed = (cause: unknown): void => setProblem(ipcMessage(cause, t("library.shared.failed")));
		try {
			const torrents = (await torrentList()).filter(({ id }) => wanted.has(id));
			// One after the other: each frees its place in the session. One that fails does not hold back the rest.
			for (const { id, options } of torrents) await torrentSetOptions(id, { ...options, share }).catch(failed);
		} catch (cause) {
			failed(cause);
		} finally {
			await client.invalidateQueries({ queryKey: [LIBRARY_KEY] });
			setBusy(false);
		}
	}

	return { busy, problem, setShared };
}
