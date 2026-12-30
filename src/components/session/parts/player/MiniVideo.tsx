import { ArrowsClockwiseIcon, ArrowsOutSimpleIcon, PauseIcon, PlayIcon, XIcon } from "@phosphor-icons/react";
import { around, gapBefore, playable, type NextUp } from "@/components/pages/Watch/utils/episodes.ts";
import { playerStart, playerState, playerStop, type WatchState } from "@/api/Player/index.ts";
import useMediaSession from "@/components/pages/Watch/utils/useMediaSession.ts";
import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import RoundButton, { RING } from "@/components/pages/Watch/parts/RoundButton.tsx";
import useAutoPlay from "@/components/pages/Watch/utils/useAutoPlay.ts";
import { usePlayerStore, watchRoute, type Playing } from "@/stores/playerStore.ts";
import { ipcMessage, isTauriRuntime, cn } from "@/utils/functions/helpers.ts";
import { unitLabel } from "@/components/pages/Series/utils/words.ts";
import NextCard from "@/components/pages/Watch/parts/NextCard.tsx";
import useLive from "@/components/pages/Watch/utils/useLive.ts";
import useNext from "@/components/pages/Watch/utils/useNext.ts";
import useSkip from "@/components/pages/Watch/utils/useSkip.ts";
import useSleep from "@/components/pages/Watch/utils/useSleep.ts";
import { seriesDetailOptions } from "@/api/Library/index.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useQuery } from "@tanstack/react-query";
import { m, useTransform } from "motion/react";
import { useNavigate } from "react-router";

type MiniVideoProps = {
	playing: Playing;
	/** To the next corner, for whoever does not drag. */
	onMove: () => void;
};

/** The video that plays already, or the next episode, which nobody started yet. */
async function find(playing: Playing): Promise<WatchState | null> {
	const now = await playerState();
	if (now === null || !("fileId" in playing) || now.fileId === playing.fileId) return now;
	return playerStart(playing);
}

/**
 * What the mini-player shows of its video (F165): play and pause, back to the whole player, close, how far it is, and what comes next.
 * It goes on with the next episode as the Watch page does, and closes when there is none.
 *
 * @example
 * ```tsx
 * <MiniVideo key="12" playing={{ fileId: 12 }} onMove={move} />
 * ```
 */
export default function MiniVideo({ playing, onMove }: MiniVideoProps): ReactNode {
	// State
	const [over, setOver] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const locked = useSessionStore((session) => session.locked);
	const launched = usePlayerStore((store) => store.launch !== null);

	// Functions
	function close(): void {
		usePlayerStore.setState({ mini: null });
		if (isTauriRuntime()) void playerStop().catch(() => undefined);
	}

	function open({ file }: Pick<NextUp, "file">): void {
		usePlayerStore.setState({ mini: { fileId: file.id } });
	}

	// Dependant Hooks
	const live = useLive(close);
	const { state, position, act, take } = live;
	const { data: detail } = useQuery({ ...seriesDetailOptions("anime", state?.seriesId ?? 0), enabled: typeof state?.seriesId === "number" });
	const part = useTransform(position, (now) => (state?.durationS ? Math.min(1, now / state.durationS) : 0));

	// Constants
	const fileId = state?.fileId ?? null;
	const units = playable(detail);
	const unit = units.find(({ id }) => id === state?.unitId) ?? null;
	const next = useNext(units, fileId, detail);
	const series = detail?.series.title ?? state?.name ?? "";
	const label = unit ? unitLabel(unit, t) : null;

	// Dependant Hooks
	const { card, takesEnding, play, cancel, present } = useAutoPlay(live, next, gapBefore(units, fileId, next, detail?.units), open);
	useSkip(live, takesEnding);
	useSleep(live);
	useMediaSession(
		state && !locked ? { title: series, subtitle: label ?? undefined, art: detail?.series.cover ?? null, playing: !state.paused } : null,
		(key) => {
			if (key === "play" || key === "pause") act({ do: key });
			else if (key === "stop") close();
			else {
				const there = key === "next" ? next : around(units, fileId).previous;
				if (there) open(there);
			}
		},
	);

	// Constants
	const shown = over || state?.paused === true;
	const done = state?.ended === true && card === null && (detail !== undefined || state.seriesId === null);

	// Functions
	function toggle(): void {
		if (state) act({ do: state.paused ? "play" : "pause" });
	}

	function back(): void {
		void navigate(watchRoute(playing));
	}

	// Memoized Functions
	const begin = useEffectEvent(async (isStale: () => boolean): Promise<void> => {
		if (!isTauriRuntime()) return;
		try {
			const now = await find(playing);
			if (isStale()) return;
			if (now) take(now);
			else close();
		} catch (cause) {
			if (isStale()) return;
			close();
			showToast({ key: "player", tone: "error", seconds: 8, text: ipcMessage(cause, t("watch.error.player_failed")) });
		}
	});
	const finish = useEffectEvent(close);
	const someone = useEffectEvent(present);

	// Effects
	useEffect(() => {
		// StrictMode mounts twice, so it waits for the next task.
		let stale = false;
		const timer = window.setTimeout(() => void begin(() => stale), 0);
		return (): void => {
			stale = true;
			window.clearTimeout(timer);
		};
	}, []);

	useEffect(() => {
		// Another player opened, or it is over and nothing follows.
		if (launched || done) finish();
	}, [launched, done]);

	useEffect(() => {
		// Whoever uses the rest of Enten is still there.
		const here = (): void => someone();
		window.addEventListener("pointerdown", here);
		window.addEventListener("keydown", here);
		return (): void => {
			window.removeEventListener("pointerdown", here);
			window.removeEventListener("keydown", here);
		};
	}, []);

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: it only shows the buttons, which the keyboard reaches by itself.
		<div
			className="absolute inset-0"
			onPointerEnter={(): void => setOver(true)}
			onPointerLeave={(): void => setOver(false)}
			onFocus={(): void => setOver(true)}
			onBlur={(event): void => setOver(event.currentTarget.contains(event.relatedTarget))}
		>
			<p className="sr-only" aria-live="polite">
				{state && t("watch.status", { state: state.paused ? "paused" : "playing", title: series, unit: label ?? "" })}
			</p>
			<m.div onTap={toggle} onDoubleClick={back} className="absolute inset-0 cursor-grab active:cursor-grabbing" />
			<div
				className={cn(
					"pointer-events-none absolute inset-0 bg-linear-to-t from-black/80 via-transparent to-black/40 transition-opacity duration-150 *:pointer-events-auto motion-reduce:transition-none",
					!shown && "opacity-0",
				)}
			>
				<div className="absolute top-2 right-2 flex gap-1">
					<RoundButton icon={ArrowsClockwiseIcon} label={t("watch.mini.corner")} onClick={onMove} className="size-8 bg-black/50" />
					<RoundButton icon={ArrowsOutSimpleIcon} label={t("watch.mini.back")} onClick={back} className="size-8 bg-black/50" />
					<RoundButton icon={XIcon} label={t("watch.mini.close")} onClick={close} className="size-8 bg-black/50" />
				</div>
				{!card && (
					<>
						<button
							type="button"
							onClick={toggle}
							title={t(state?.paused ? "watch.play" : "watch.pause")}
							aria-label={t(state?.paused ? "watch.play" : "watch.pause")}
							className={`${RING} absolute bottom-3 left-2 grid size-9 place-items-center rounded-full bg-white text-black`}
						>
							{state?.paused ? <PlayIcon aria-hidden weight="fill" /> : <PauseIcon aria-hidden weight="fill" />}
						</button>
						<p className="pointer-events-none! absolute right-3 bottom-5 left-14 m-0 truncate text-[12.5px] font-semibold">
							{[series, label].filter(Boolean).join(" · ")}
						</p>
					</>
				)}
			</div>
			{card && (
				<NextCard
					small
					{...card}
					seriesId={state?.seriesId ?? null}
					onPlay={play}
					onCancel={card.asks ? close : cancel}
					className="absolute inset-x-2 bottom-2.5"
				/>
			)}
			<div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-white/25">
				<m.div style={{ scaleX: part }} className="h-full origin-left bg-primary" />
			</div>
		</div>
	);
}
