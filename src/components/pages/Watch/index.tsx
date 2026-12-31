import { playerAnime4k, playerOpen, playerPip, playerStop, type Anime4kPreset, type Dialogue, type PlayerKind } from "@/api/Player/index.ts";
import { favoriteSet, seriesDetailOptions } from "@/api/Library/index.ts";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { AnimatePresence, m, useMotionValue, useMotionValueEvent, useReducedMotion } from "motion/react";
import { useNavigate, useLocation, useParams } from "react-router";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { saveSlice, useSettingsSlice } from "@/stores/settingsStore.ts";
import { unitLabel } from "@/components/pages/Series/utils/words.ts";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { FastForwardIcon } from "@phosphor-icons/react";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { clockText } from "@/components/session/utils/players.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { createPortal } from "react-dom";

import useMediaSession from "./utils/useMediaSession.ts";
import useWatch, { type WatchTarget } from "./utils/useWatch.ts";
import { around, gapBefore, playable, type NextUp } from "./utils/episodes.ts";
import useAutoPlay from "./utils/useAutoPlay.ts";
import useCapture from "./utils/useCapture.ts";
import useFit from "./utils/useFit.ts";
import useHold from "./utils/useHold.ts";
import useWatchKeys from "./utils/useWatchKeys.ts";
import { DIALOGUE, chapterBeside, delayText, speedAfter } from "./utils/words.ts";
import useNext from "./utils/useNext.ts";
import useSkip from "./utils/useSkip.ts";
import useSleep from "./utils/useSleep.ts";
import useSubtitles from "./utils/useSubtitles.ts";
import useWheel from "./utils/useWheel.ts";

import Anime4kPanel from "./parts/panels/Anime4kPanel.tsx";
import ElsewherePanel from "./parts/panels/ElsewherePanel.tsx";
import QueueList from "./parts/panels/QueueList.tsx";
import useShield from "@/utils/hooks/useShield.ts";
import EpisodesPanel from "./parts/panels/EpisodesPanel.tsx";
import InfoPanel from "./parts/panels/InfoPanel.tsx";
import ArrivingRow from "./parts/panels/ArrivingRow.tsx";
import KeysPanel from "./parts/panels/KeysPanel.tsx";
import LinesPanel from "./parts/panels/LinesPanel.tsx";
import MarksEditor from "./parts/panels/MarksEditor.tsx";
import CapturePanel from "./parts/panels/CapturePanel.tsx";
import PlaybackPanel from "./parts/panels/PlaybackPanel.tsx";
import SafetyPanel from "./parts/panels/SafetyPanel.tsx";
import SoundPanel from "./parts/panels/SoundPanel.tsx";
import TracksPanel from "./parts/panels/TracksPanel.tsx";
import NextCard from "./parts/NextCard.tsx";
import PipView from "./parts/PipView.tsx";
import SkipOffer from "./parts/SkipOffer.tsx";
import WatchControls, { type PanelId } from "./parts/WatchControls.tsx";
import WatchPanel from "./parts/WatchPanel.tsx";
import WatchTop from "./parts/WatchTop.tsx";
import WatchWait from "./parts/WatchWait.tsx";
import { RING } from "./parts/RoundButton.tsx";

/** The controls go this long after the pointer stopped. */
const REST_MS = 2800;
const FACES = ["(・_・?)", "(｡•́︿•̀｡)", "┐(￣ヘ￣)┌"];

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
	const restRef = useRef<number | null>(null);
	const lastSubs = useRef<number | null>(null);
	const saveRef = useRef<number | null>(null);
	const saidRef = useRef<number | null>(null);
	/** How far this video was played. */
	const reached = useRef<number>(0);
	/** The volume that was asked for last. */
	const asLoud = useRef<{ percent: number; at: number }>({ percent: 0, at: 0 });

	// State
	/** From when it came in: a page that is going already has the next address. */
	const [fileId] = useState<number | null>(() => (params.fileId ? Number(params.fileId) : null));
	const [download] = useState<{ torrentId: number; index?: number } | null>(() =>
		params.torrentId ? { torrentId: Number(params.torrentId), ...(params.index ? { index: Number(params.index) } : {}) } : null,
	);
	const [panel, setPanel] = useState<PanelId | null>(null);
	const [fullscreen, setFullscreen] = useState<boolean>(false);
	const [said, setSaid] = useState<string | null>(null);
	const [awake, setAwake] = useState<boolean>(true);

	// Hooks
	const { t, locale } = useIntl();
	const navigate = useNavigate();
	const location = useLocation();
	const client = useQueryClient();
	const reduce = Boolean(useReducedMotion());
	const pip = usePlayerStore((store) => store.pip);
	const video = usePlayerStore((store) => store.video);
	const asked = usePlayerStore((store) => (store.watching?.fileId === fileId ? store.watching : null));
	const coming = usePlayerStore((store) => (store.arriving?.torrentId === download?.torrentId ? store.arriving : null));
	const locked = useSessionStore((session) => session.locked);
	/** The position as the controls draw it. It stands still while they are hidden: every step of it is a frame of the whole page. */
	const drawn = useMotionValue<number>(0);
	const { value: upscale } = useSettingsSlice("player.anime4k");
	const { value: subsPrefs } = useSettingsSlice("player.subtitles");
	const shield = useShield("anime");

	// Constants
	const target: WatchTarget | null = fileId !== null ? { fileId, startS: asked?.startS } : (download ?? video);

	// Dependant Hooks
	const watch = useWatch(target);
	const { state, problem, position, act, seek } = watch;
	const hold = useHold(watch);
	const captures = useCapture(watch);
	const added = useSubtitles(watch);
	const { fit, unfit, busy: fitting } = useFit(watch);
	const { data: detail } = useQuery({ ...seriesDetailOptions("anime", state?.seriesId ?? 0), enabled: typeof state?.seriesId === "number" });

	// Constants
	const units = playable(detail);
	const unit = units.find(({ id }) => id === state?.unitId) ?? null;
	const { previous } = around(units, state?.fileId ?? null);
	const next = useNext(units, state?.fileId ?? null, detail);
	const title = detail?.series.title ?? asked?.series ?? coming?.title ?? state?.name ?? "";
	const subtitle = unit ? [unitLabel(unit, t), unit.title].filter(Boolean).join(" · ") : asked?.unit ? unitLabel(asked.unit, t) : (coming?.unit ?? null);
	const cover = detail?.series.cover ?? asked?.cover ?? null;
	const shielded =
		state !== null && unit !== null && !unit.progress?.completed && shield.hides("picture", { ...unit, seriesId: state.seriesId ?? 0, seen: false });
	const shown = awake || panel !== null || state === null || state.paused;

	// Functions
	function wake(): void {
		setAwake(true);
		if (restRef.current !== null) window.clearTimeout(restRef.current);
		restRef.current = window.setTimeout(() => setAwake(false), REST_MS);
	}

	function toggle(): void {
		if (state) act({ do: state.paused ? "play" : "pause" });
	}

	function letGo(): void {
		if (hold.release()) toggle();
	}

	/** What a key changed, for a moment at the top: it covers no button. */
	function say(text: string): void {
		setSaid(text);
		if (saidRef.current !== null) window.clearTimeout(saidRef.current);
		saidRef.current = window.setTimeout(() => setSaid(null), 1600);
	}

	function jump(by: number): void {
		if (state) seek(position.get() + by);
	}

	function setVolume(percent: number): void {
		if (!state || state.sound.untouched) return;
		const volume = Math.min(state.loudest, Math.max(0, percent));
		if (state.muted && volume > 0) act({ do: "mute", on: false });
		act({ do: "volume", percent: volume });
		asLoud.current = { percent: volume, at: Date.now() };
		// Once it rests: the settings are a file.
		if (saveRef.current !== null) window.clearTimeout(saveRef.current);
		saveRef.current = window.setTimeout(() => saveSlice("player", { volume: Math.round(volume) }), 600);
	}

	/** Past 100 % only on purpose: a held key stops there. Says how loud it is then. */
	function louder(by: number, held: boolean): number {
		if (!state) return 0;
		// Keys come faster than the video tells how loud it is.
		const { percent, at } = asLoud.current;
		const now = Date.now() - at < 600 ? percent : state.volume;
		const next = now + by;
		const stops = now < 100 || held;
		const volume = Math.min(state.loudest, Math.max(0, next > 100 && now <= 100 && stops ? 100 : next));
		setVolume(volume);
		return volume;
	}

	function setDialogue(level: Dialogue): void {
		act({ do: "dialogue", level });
		saveSlice("player", { dialogue: level });
	}

	function nextDialogue(): void {
		if (!state || state.sound.untouched) return;
		const level = DIALOGUE[(DIALOGUE.indexOf(state.sound.dialogue) + 1) % DIALOGUE.length] ?? "off";
		setDialogue(level);
		say(t("watch.dialogue.now", { level: t(`watch.dialogue.${level}`) }));
	}

	function changeSpeed(faster: boolean): void {
		if (!state || state.sound.untouched) return;
		const rate = speedAfter(state.speed, faster);
		act({ do: "speed", rate });
		say(t("watch.speed.now", { rate }));
	}

	function moveSubtitles(later: boolean): void {
		if (!state?.tracks.some(({ kind, selected }) => kind === "subs" && selected)) return;
		const ms = state.delays.subs + (later ? subsPrefs.stepMs : -subsPrefs.stepMs);
		act({ do: "delay", of: "subs", ms });
		say(t("watch.delay.subs.now", { by: delayText(ms, locale) }));
	}

	function goToChapter(forward: boolean): void {
		const there = state && chapterBeside(state.chapters, position.get(), forward);
		if (!there) return;
		seek(there.startS);
		if (there.title) say(there.title);
	}

	function loopNext(): void {
		if (!state) return;
		const now = position.get();
		const { fromS, toS } = state.loop;
		if (fromS === null) act({ do: "loop", fromS: now, toS: null });
		else if (toS !== null) act({ do: "loop", fromS: null, toS: null });
		else if (Math.abs(now - fromS) < 0.5) showToast({ key: "watch-value", tone: "error", text: t("watch.loop.short") });
		// Gone back meanwhile: then this is A.
		else act({ do: "loop", fromS: Math.min(fromS, now), toS: Math.max(fromS, now) });
	}

	function subtitles(): void {
		const subs = state?.tracks.filter(({ kind }) => kind === "subs") ?? [];
		const now = subs.find(({ selected }) => selected);
		if (now) lastSubs.current = now.id;
		const back = subs.find(({ id }) => id === lastSubs.current) ?? subs[0];
		if (now || back) act({ do: "subs", track: now ? null : (back?.id ?? null) });
	}

	function setAnime4k(preset: Anime4kPreset, keep = true): void {
		playerAnime4k(preset).then(
			({ applied, reason }) => {
				if (keep) saveSlice("player.anime4k", { preset });
				if (reason) showToast({ key: "watch", seconds: 7, text: t(`watch.told.${reason}`, { preset: applied }) });
			},
			(cause: unknown) => showToast({ key: "watch", tone: "error", text: ipcMessage(cause, t("undo.failed")) }),
		);
	}

	function toggleAnime4k(): void {
		if (!state || !upscale.toggleKey) return;
		// On with the key: the one picked before, or the lightest.
		setAnime4k(state.anime4k === "off" ? (upscale.preset === "off" ? "fast" : upscale.preset) : "off", false);
	}

	function toggleFill(): void {
		if (!state) return;
		const { cleaned: _, ...picture } = state.picture;
		act({ do: "picture", picture: { ...picture, fill: !picture.fill } });
		say(t(picture.fill ? "watch.picture.whole.now" : "watch.picture.fill.now"));
	}

	async function setFull(on: boolean): Promise<void> {
		if (!isTauriRuntime()) return;
		try {
			await getCurrentWindow().setFullscreen(on);
			setFullscreen(on);
		} catch (cause) {
			showToast({ key: "watch", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	async function setSmall(on: boolean): Promise<void> {
		if (!state && on) return;
		try {
			await playerPip(on);
			usePlayerStore.setState({ pip: on });
			setPanel(null);
			if (on) setFullscreen(false);
		} catch (cause) {
			showToast({ key: "watch", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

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

	function leave(): void {
		if (pip) void setSmall(false);
		else if (panel) setPanel(null);
		else if (typeof autoPlay.card?.leftS === "number") autoPlay.cancel();
		else if (fullscreen) void setFull(false);
		else back();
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

	async function setFavorite(on: boolean): Promise<void> {
		if (!state?.seriesId) return;
		const { queryKey } = seriesDetailOptions("anime", state.seriesId);
		client.setQueryData(queryKey, (prev) => prev && { ...prev, favorite: on });
		try {
			await favoriteSet("anime", state.seriesId, on);
		} catch (cause) {
			client.setQueryData(queryKey, (prev) => prev && { ...prev, favorite: !on });
			showToast({ key: "watch", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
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
	const first = useEffectEvent(wake);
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
		subtitles,
		lines: () => setPanel((now) => (now === "lines" ? null : "lines")),
		fullscreen: () => void setFull(!fullscreen),
		next: goOn,
		pip: () => void setSmall(!pip),
		anime4k: toggleAnime4k,
		fill: toggleFill,
		faster: changeSpeed,
		chapter: goToChapter,
		frame: (forward) => act({ do: "frame", forward }),
		later: moveSubtitles,
		loop: loopNext,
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

	useEffect(() => {
		first();
		if (isTauriRuntime())
			void getCurrentWindow()
				.isFullscreen()
				.then(setFullscreen)
				.catch(() => undefined);
		return (): void => {
			if (restRef.current !== null) window.clearTimeout(restRef.current);
			if (saidRef.current !== null) window.clearTimeout(saidRef.current);
		};
	}, []);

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
			{problem && (
				<div role="alert" className="absolute inset-0 grid place-items-center px-6">
					<KaomojiEmpty
						kind="watch"
						faces={FACES}
						line={problem}
						action={
							<div className="flex flex-wrap justify-center gap-2">
								<button type="button" onClick={watch.again} className={`${RING} h-10 rounded-full bg-white px-5 text-[14px] font-semibold text-black`}>
									{t("watch.again")}
								</button>
								<button
									type="button"
									onClick={back}
									className={`${RING} h-10 rounded-full border border-white/25 px-5 text-[14px] font-medium hover:bg-white/10`}
								>
									{t("watch.back")}
								</button>
							</div>
						}
					/>
				</div>
			)}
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
			<div role="status" className="pointer-events-none absolute inset-x-4 top-20 z-10 flex justify-center">
				{(hold.on || said) && (
					<p
						data-watch-said
						className="m-0 inline-flex min-h-9 items-center gap-1.5 rounded-full bg-black/80 px-4 py-1.5 text-[14px] font-semibold tabular-nums"
					>
						{hold.on && <FastForwardIcon aria-hidden weight="fill" className="size-4" />}
						{hold.on ? `${String(hold.rate)}×` : said}
					</p>
				)}
			</div>
			{state?.arriving?.waiting && !state.paused && (
				<div role="status" className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
					<p data-watch-stands className="m-0 inline-flex min-h-10 items-center gap-3 rounded-full bg-black/80 px-5 py-2 text-[14px] font-medium">
						<span aria-hidden className="size-4 shrink-0 rounded-full border-2 border-white/25 border-t-white motion-safe:animate-spin" />
						{t(state.arriving.stage === "paused" ? "watch.arriving.stands.paused" : "watch.arriving.stands")}
					</p>
				</div>
			)}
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
			<AnimatePresence mode="wait">
				{state && panel && (
					<WatchPanel key={panel} title={t(`watch.panel.${panel}`)} onClose={(): void => setPanel(null)}>
						{panel === "episodes" && (
							<EpisodesPanel
								seriesId={state.seriesId}
								units={units}
								fileId={state.fileId}
								onOpen={openUnit}
								before={<QueueList fileId={state.fileId} onOpen={openUnit} />}
							>
								{state.unitId !== null && <MarksEditor unitId={state.unitId} marks={state.marks} position={position} />}
							</EpisodesPanel>
						)}
						{panel === "subs" && (
							<TracksPanel
								act={act}
								state={state}
								onUnfit={unfit}
								fitting={fitting}
								adding={added.busy}
								onFit={(): void => void fit()}
								onAdd={(): void => void added.pick()}
								onLines={(): void => setPanel("lines")}
							/>
						)}
						{panel === "lines" && (
							<LinesPanel
								state={state}
								onSeek={seek}
								shielded={shielded}
								position={position}
								reached={(): number => reached.current}
								onSubs={(): void => setPanel("subs")}
								onClose={(): void => setPanel(null)}
							/>
						)}
						{panel === "sound" && <SoundPanel state={state} act={act} onVolume={setVolume} onDialogue={setDialogue} />}
						{panel === "playback" && (
							<PlaybackPanel act={act} state={state} onSeek={seek} onLoop={loopNext} position={position} onKeys={(): void => setPanel("keys")} />
						)}
						{panel === "capture" && <CapturePanel captures={captures} series={state.seriesId === null ? null : title} />}
						{panel === "anime4k" && <Anime4kPanel state={state} act={act} onPick={setAnime4k} />}
						{panel === "elsewhere" && <ElsewherePanel onOpen={(kind): void => void openIn(kind)} />}
						{panel === "safety" && <SafetyPanel arriving={state.arriving !== null} />}
						{panel === "keys" && <KeysPanel />}
						{panel === "info" && state.arriving && <ArrivingRow arriving={state.arriving} />}
						{panel === "info" && (
							<InfoPanel
								state={state}
								path={unit?.file.path ?? asked?.path ?? (state.fileId === null && download === null ? (video?.path ?? null) : null)}
								bytes={unit?.file.bytes ?? null}
							/>
						)}
					</WatchPanel>
				)}
			</AnimatePresence>
		</div>,
		document.body,
	);
}
