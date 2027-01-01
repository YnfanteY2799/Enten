import { playerOpen, playerStop, type PlayerKind } from "@/api/Player/index.ts";
import { usePlayerStore, type PlayTarget } from "@/stores/playerStore.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useLocation, useNavigate } from "react-router";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";

import type { WhatPlays } from "./useWhatPlays.ts";
import type { NextUp } from "./episodes.ts";
import type { Watch } from "./useWatch.ts";

type Ways = {
	/** Another episode, in this page. */
	openUnit: (unit: NextUp) => void;
	/** In another player, from where it is now. */
	openIn: (kind: PlayerKind) => Promise<void>;
	minimize: () => void;
	close: () => void;
	/** To where watching began. */
	back: () => void;
};

/**
 * The ways out of the video that plays: another episode, another player, the mini-player, and back.
 *
 * @example
 * ```ts
 * const { openUnit, back } = useWays(watch, asked, plays);
 * ```
 */
export default function useWays(watch: Watch, asked: PlayTarget | null, { title, cover, unit }: WhatPlays): Ways {
	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const location = useLocation();

	// Constants
	const { state, position } = watch;

	// Functions
	function openUnit({ file, title: name, kind, number, of }: NextUp): void {
		if (file.id === state?.fileId) return;
		usePlayerStore.setState({
			watching: {
				fileId: file.id,
				seriesId: of?.seriesId ?? state?.seriesId ?? null,
				series: of?.title ?? title,
				cover: of ? of.cover : cover,
				unit: { kind, number },
				name,
				path: file.path,
			},
		});
		// Back leads to where watching began, not through every episode.
		void navigate(`/Watch/${String(file.id)}`, { replace: true });
	}

	/** To the corner of the window, also while it is paused. */
	function minimize(): void {
		watch.leaves("mini");
		back();
	}

	function close(): void {
		watch.leaves("closed");
		back();
	}

	function back(): void {
		if (location.key !== "default") void navigate(-1);
		else void navigate(state?.seriesId ? `/Series/${String(state.seriesId)}` : "/", { replace: true });
	}

	async function openIn(kind: PlayerKind): Promise<void> {
		const id = state?.fileId;
		if (id === undefined || id === null) return;
		const startS = position.get();
		const shownAs = asked ?? {
			fileId: id,
			seriesId: state?.seriesId ?? null,
			series: title,
			cover,
			unit,
			name: unit?.title ?? null,
			path: unit?.file.path ?? null,
		};
		try {
			// This one closes first, so only one of them writes how far it got.
			await playerStop();
			const { player } = await playerOpen(id, startS, kind);
			usePlayerStore.setState({ launch: { target: shownAs, player } });
			close();
		} catch (cause) {
			showToast({ key: "player", tone: "error", seconds: 8, text: ipcMessage(cause, t("player.error.player_failed")) });
			watch.again();
		}
	}

	return { openUnit, openIn, minimize, close, back };
}
