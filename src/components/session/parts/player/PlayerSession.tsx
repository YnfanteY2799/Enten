import { LIBRARY_KEY, libraryListOptions, queueOptions } from "@/api/Library/index.ts";
import { notePlayer, usePlayerStore } from "@/stores/playerStore.ts";
import { targetOfItem } from "@/components/pages/Library/utils/play.ts";
import { unitName } from "@/components/pages/Library/utils/words.ts";
import { unitLabel } from "@/components/pages/Series/utils/words.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQueryClient } from "@tanstack/react-query";
import { showToast } from "@/stores/undoStore.ts";
import usePlay from "../../utils/usePlay.ts";
import { firstOf, targetOfQueued } from "../../utils/useQueue.ts";
import useOpenVideo from "../../utils/useOpenVideo.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useEffect, useEffectEvent } from "react";

import FinishedDialog from "./FinishedDialog.tsx";
import LaunchDialog from "./LaunchDialog.tsx";
import MiniPlayer from "./MiniPlayer.tsx";
import PickDialog from "./PickDialog.tsx";

import { playerOpenedWith, type PlayerEvent } from "@/api/Player/index.ts";
import type { ReactNode } from "react";

/**
 * Everything the app says about the user's player, wherever they are: that it opens, which one to use, whether they finished, and what is next.
 * A video that Windows opened with Enten goes to the Watch page from here, after the unlock when Enten is locked.
 *
 * @example
 * ```tsx
 * <PlayerSession />
 * ```
 */
export default function PlayerSession(): ReactNode {
	// Hooks
	const t = useT();
	const play = usePlay();
	const video = useOpenVideo();
	const locked = useSessionStore((state) => state.locked);
	const client = useQueryClient();
	const launch = usePlayerStore((state) => state.launch);
	const picking = usePlayerStore((state) => state.picking);
	const question = usePlayerStore((state) => state.asking[0] ?? null);

	useTauriEvent<PlayerEvent>("enten:player", (event) => {
		notePlayer(event);
		if (event.state !== "ended") return;
		void client.invalidateQueries({ queryKey: [LIBRARY_KEY, "anime"] });
		// On the Watch page and in the mini-player the next one is a button, or plays already.
		if (event.watched && !usePlayerStore.getState().mini && !window.location.hash.startsWith("#/Watch")) void sayWatched(event);
	});

	const openAfterUnlock = useEffectEvent(openWaiting);

	// Windows opened a video with Enten: at the start, or while it runs.
	useTauriEvent("enten:open-video", () => void openWaiting());
	useEffect(() => {
		if (!locked && isTauriRuntime()) void openAfterUnlock();
	}, [locked]);

	// Functions
	async function openWaiting(): Promise<void> {
		const path = await playerOpenedWith().catch(() => null);
		if (path) video.play(path);
	}

	async function sayWatched({ seriesId, title, unit, fileId }: PlayerEvent): Promise<void> {
		if (!unit) return;
		// The play queue goes first (D-93).
		const queued = firstOf(await client.fetchQuery({ ...queueOptions, staleTime: 0 }).catch(() => []), fileId);
		const items = await client.fetchQuery({ ...libraryListOptions("anime"), staleTime: 0 }).catch(() => []);
		const item = items.find((one) => one.seriesId === seriesId);
		const target = queued ? targetOfQueued(queued) : item ? targetOfItem(item) : null;
		showToast({
			key: "player",
			tone: "done",
			seconds: target ? 12 : undefined,
			text: t("player.watched", { unit: unitLabel(unit, t), title: title ?? "" }),
			action: target?.unit
				? {
						label: t("player.watch", { unit: queued || item?.next?.of ? `${target.series} ${unitName(target.unit, t)}` : unitName(target.unit, t) }),
						run: () => play(target),
					}
				: undefined,
		});
	}

	return (
		<>
			<MiniPlayer />
			<LaunchDialog launch={launch} />
			<PickDialog picking={picking} />
			<FinishedDialog question={question} />
		</>
	);
}
