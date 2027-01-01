import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import { AnimatePresence, m, useMotionValue, useMotionValueEvent, useReducedMotion } from "motion/react";
import { useParams } from "react-router";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { clockText } from "@/components/session/utils/players.ts";
import { createPortal } from "react-dom";

import useMediaSession from "./utils/useMediaSession.ts";
import useWatch, { type WatchTarget } from "./utils/useWatch.ts";
import { gapBefore } from "./utils/episodes.ts";
import useAnime4k from "./utils/useAnime4k.ts";
import useAutoPlay from "./utils/useAutoPlay.ts";
import useAwake from "./utils/useAwake.ts";
import useCapture from "./utils/useCapture.ts";
import useFavorite from "./utils/useFavorite.ts";
import useHold from "./utils/useHold.ts";
import useWatchKeys from "./utils/useWatchKeys.ts";
import useSaid from "./utils/useSaid.ts";
import useSkip from "./utils/useSkip.ts";
import useSleep from "./utils/useSleep.ts";
import useSound from "./utils/useSound.ts";
import useSteps from "./utils/useSteps.ts";
import useSubtitles from "./utils/useSubtitles.ts";
import useWays from "./utils/useWays.ts";
import useWhatPlays from "./utils/useWhatPlays.ts";
import useWheel from "./utils/useWheel.ts";
import useWindowSize from "./utils/useWindowSize.ts";

import NextCard from "./parts/NextCard.tsx";
import PipView from "./parts/PipView.tsx";
import SkipOffer from "./parts/SkipOffer.tsx";
import WatchControls, { type PanelId } from "./parts/WatchControls.tsx";
import WatchPanels from "./parts/WatchPanels.tsx";
import WatchProblem from "./parts/WatchProblem.tsx";
import WatchSaid from "./parts/WatchSaid.tsx";
import WatchStands from "./parts/WatchStands.tsx";
import WatchTop from "./parts/WatchTop.tsx";
import WatchWait from "./parts/WatchWait.tsx";
import { FACES } from "./utils/words.ts";

/**
 * Enten's own player (M18, F37), laid out like RC-19's: the video fills the window, and everything here lies over it.
 *
 * `/Watch/:fileId` plays a file of the Library. `/Watch` plays the video in `playerStore.video`, which joins nothing.
 * `/Watch/Arriving/:torrentId/:index` plays a download that still arrives (F120), and goes on when it becomes a file of the Library.
 *
 * Trap: the video is no part of the page. It is a window of its own under a page that is see-through while this one is open
 * (`html[data-watching]` in `app.css`), so nothing here may paint the whole area once it plays, and nothing can blur it.
 *
 * @example
 * ```tsx
 * { path: "/Watch/:fileId", element: <WatchPage /> }
 * ```
 */
export default function WatchPage(): ReactNode {
	const params = useParams();

	// Refs
	/** How far this video was played. */
	const reached = useRef<number>(0);

	// State
	/** From when it came in: a page that is going already has the next address. */
	const [fileId] = useState<number | null>(() => (params.fileId ? Number(params.fileId) : null));
	const [download] = useState<{ torrentId: number; index?: number } | null>(() =>
		params.torrentId ? { torrentId: Number(params.torrentId), ...(params.index ? { index: Number(params.index) } : {}) } : null,
	);
	const [panel, setPanel] = useState<PanelId | null>(null);

	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());
	const video = usePlayerStore((store) => store.video);
	const asked = usePlayerStore((store) => (store.watching?.fileId === fileId ? store.watching : null));
	const coming = usePlayerStore((store) => (store.arriving?.torrentId === download?.torrentId ? store.arriving : null));
	const locked = useSessionStore((session) => session.locked);
	/** The position as the controls draw it. It stands still while they are hidden: every step of it is a frame of the whole page. */
	const drawn = useMotionValue<number>(0);
	const { awake, wake } = useAwake();
	const { said, say } = useSaid();

	// Constants
	const target: WatchTarget | null = fileId !== null ? { fileId, startS: asked?.startS } : (download ?? video);

	// Dependant Hooks
	const watch = useWatch(target);
	const { state, problem, position, act, seek } = watch;
	const hold = useHold(watch);
	const captures = useCapture(watch);
	const added = useSubtitles(watch);
	const { fullscreen, setFull, pip, setSmall } = useWindowSize(state !== null, () => setPanel(null));
	const { setVolume, louder, setDialogue, nextDialogue } = useSound(watch, say);
	const steps = useSteps(watch, say);
	const { setAnime4k, toggleAnime4k } = useAnime4k(state);
	const setFavorite = useFavorite(state?.seriesId ?? null);
	const plays = useWhatPlays(state, asked, coming);
	const { detail, units, unit, previous, next, title, subtitle, cover, shielded } = plays;
	const { openUnit, openIn, minimize, close, back } = useWays(watch, asked, plays);

	// Constants
	const shown = awake || panel !== null || state === null || state.paused;

	// Functions
	function toggle(): void {
		if (state) act({ do: state.paused ? "play" : "pause" });
	}

	function letGo(): void {
		if (hold.release()) toggle();
	}

	function jump(by: number): void {
		if (state) seek(position.get() + by);
	}

	function leave(): void {
		if (pip) void setSmall(false);
		else if (panel) setPanel(null);
		else if (typeof autoPlay.card?.leftS === "number") autoPlay.cancel();
		else if (fullscreen) void setFull(false);
		else back();
	}

	// Dependant Hooks
	const autoPlay = useAutoPlay(watch, next, gapBefore(units, state?.fileId ?? null, next, detail?.units), openUnit);
	const { mark, skip, refuse } = useSkip(watch, autoPlay.takesEnding);
	useSleep(watch);
	const turnWheel = useWheel((up, turning) => {
		if (!state || state.sound.untouched) return;
		say(t("watch.volume.now", { percent: Math.round(louder(up ? 5 : -5, turning)) }));
		autoPlay.present();
		wake();
	});

	// Functions
	/** With the card up it is over: the episode counts as watched. */
	function goOn(): void {
		if (autoPlay.card) autoPlay.play();
		else if (next) openUnit(next);
	}

	// Memoized Functions
	const unshrink = useEffectEvent((): void => {
		if (pip) void setSmall(false);
	});
	const catchUp = useEffectEvent((): void => drawn.set(position.get()));

	// Dependant Hooks
	useMotionValueEvent(position, "change", (now) => {
		reached.current = Math.max(reached.current, now);
		if (shown) drawn.set(now);
	});
	useWatchKeys({
		press: hold.press,
		release: letGo,
		jump,
		louder,
		mute: () => state && act({ do: "mute", on: !state.muted }),
		voices: nextDialogue,
		subtitles: steps.subtitles,
		lines: () => setPanel((now) => (now === "lines" ? null : "lines")),
		fullscreen: () => void setFull(!fullscreen),
		next: goOn,
		pip: () => void setSmall(!pip),
		anime4k: toggleAnime4k,
		fill: steps.fill,
		faster: steps.speed,
		chapter: steps.chapter,
		frame: (forward) => act({ do: "frame", forward }),
		later: steps.later,
		loop: steps.loop,
		still: captures.still,
		mark: (end) => {
			captures.mark(end);
			say(t(`watch.capture.said.${end}`, { at: clockText(position.get()) }));
		},
		help: () => setPanel((now) => (now === "keys" ? null : "keys")),
		escape: leave,
		wake: () => {
			autoPlay.present();
			wake();
		},
	});
	useMediaSession(state && !locked ? { title, subtitle: subtitle ?? undefined, art: cover, playing: !state.paused } : null, (key) => {
		if (key === "play" || key === "pause") act({ do: key });
		else if (key === "stop") close();
		else {
			if (key === "next") goOn();
			else if (previous) openUnit(previous);
		}
	});

	// Effects
	useEffect(() => {
		if (shown) catchUp();
	}, [shown]);

	useEffect(() => {
		// The lock, and what went wrong, need the whole window.
		if (locked || problem) unshrink();
	}, [locked, problem]);

	return createPortal(
		// biome-ignore lint/a11y/noStaticElementInteractions: the pointer only brings the controls back; every action has its button and its key.
		<div
			data-watch
			data-mode="anime"
			onWheel={turnWheel}
			onPointerMove={wake}
			onPointerDown={(): void => {
				autoPlay.present();
				wake();
			}}
			onFocus={wake}
			className={cn("dark fixed inset-0 z-50 overflow-hidden text-white select-none", !state && "bg-black", !shown && "cursor-none")}
		>
			<p className="sr-only" aria-live="polite">
				{state
					? t("watch.status", { state: state.paused ? "paused" : "playing", title, unit: subtitle ?? "" })
					: problem || target === null
						? ""
						: t(watch.waits ? `watch.waits.${watch.waits.waits}` : "watch.opening")}
			</p>
			{state && pip && (
				<PipView
					title={title}
					shown={shown}
					onJump={jump}
					onClose={close}
					position={position}
					onToggle={toggle}
					paused={state.paused}
					durationS={state.durationS}
					onWhole={(): void => void setSmall(false)}
				/>
			)}
			{state && !pip && (
				// biome-ignore lint/a11y/noStaticElementInteractions: Space and F do the same everywhere on the page.
				<div
					data-watch-picture
					className="absolute inset-0"
					onPointerLeave={hold.release}
					onPointerCancel={hold.release}
					onDoubleClick={(): void => void setFull(!fullscreen)}
					onPointerDown={({ button }): void => (button === 0 ? hold.press() : undefined)}
					onPointerUp={({ button }): void => (button === 0 ? letGo() : undefined)}
				/>
			)}
			{!state && !problem && (
				<div className="absolute inset-0 grid place-items-center text-[14px] text-white/75">
					{target === null ? <KaomojiEmpty kind="watch" faces={FACES} line={t("watch.nothing")} /> : <WatchWait waits={watch.waits} />}
				</div>
			)}
			{problem && <WatchProblem line={problem} onAgain={watch.again} onBack={back} />}
			<m.div
				initial={false}
				hidden={pip}
				inert={!shown || pip}
				data-watch-controls
				// Hidden all the way: nothing of it is drawn while the video plays alone.
				animate={shown ? { opacity: 1, visibility: "visible" } : { opacity: 0, transitionEnd: { visibility: "hidden" } }}
				transition={{ duration: reduce ? 0 : 0.2 }}
				className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between *:pointer-events-auto"
			>
				<div className="bg-linear-to-b from-black/80 to-transparent">
					<WatchTop
						title={title}
						cover={cover}
						onBack={back}
						subtitle={subtitle}
						arriving={state?.arriving ?? null}
						onArriving={(): void => setPanel((now) => (now === "info" ? null : "info"))}
						favorite={state?.seriesId ? (detail?.favorite ?? false) : null}
						onSafety={(): void => setPanel((now) => (now === "safety" ? null : "safety"))}
						onFavorite={(on): void => void setFavorite(on)}
					/>
				</div>
				{state && (
					<div className="bg-linear-to-t from-black/90 via-black/60 to-transparent">
						<WatchControls
							state={state}
							panel={panel}
							onJump={jump}
							onSeek={seek}
							part={captures.part}
							shielded={shielded}
							onToggle={toggle}
							position={drawn}
							fullscreen={fullscreen}
							onNext={next ? goOn : null}
							onMini={minimize}
							onPip={(): void => void setSmall(true)}
							onFullscreen={(): void => void setFull(!fullscreen)}
							onPanel={(id): void => setPanel((now) => (now === id ? null : id))}
						/>
					</div>
				)}
			</m.div>
			<WatchSaid said={said} hold={hold} />
			{state?.arriving?.waiting && !state.paused && <WatchStands stage={state.arriving.stage} />}
			<AnimatePresence>
				{mark && !pip && (
					<SkipOffer
						mark={mark}
						onSkip={skip}
						onRefuse={refuse}
						key={mark.confirmed ? "skip" : "ask"}
						className={panel ? "right-[calc(360px+2rem)]" : "right-6"}
					/>
				)}
			</AnimatePresence>
			<AnimatePresence>
				{autoPlay.card && (
					<NextCard
						key="next"
						seriesId={state?.seriesId ?? null}
						small={pip}
						{...autoPlay.card}
						onPlay={autoPlay.play}
						onCancel={autoPlay.cancel}
						className={cn("absolute z-10", pip ? "inset-x-3 bottom-3" : "bottom-32", !pip && (panel ? "right-[calc(360px+2rem)]" : "right-6"))}
					/>
				)}
			</AnimatePresence>
			<WatchPanels
				panel={panel}
				watch={watch}
				units={units}
				title={title}
				reached={reached}
				shielded={shielded}
				captures={captures}
				added={added}
				onPanel={setPanel}
				onOpen={openUnit}
				onLoop={steps.loop}
				onVolume={setVolume}
				onAnime4k={setAnime4k}
				onDialogue={setDialogue}
				onOpenIn={(kind): void => void openIn(kind)}
				file={{
					path: unit?.file.path ?? asked?.path ?? (state?.fileId === null && download === null ? (video?.path ?? null) : null),
					bytes: unit?.file.bytes ?? null,
				}}
			/>
		</div>,
		document.body,
	);
}
