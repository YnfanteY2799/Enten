import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import KeysPanel, { type KeyGroups } from "@/components/pages/Watch/parts/panels/KeysPanel.tsx";
import RoundButton, { RING } from "@/components/pages/Watch/parts/RoundButton.tsx";
import { ArrowUUpLeftIcon, CaretLeftIcon, CaretRightIcon, XIcon } from "@phosphor-icons/react";
import WatchPanel from "@/components/pages/Watch/parts/WatchPanel.tsx";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { readerPart } from "@/api/Reader/index.ts";

import { chapterAt, goalAt, isBefore, lettersAt, spotKey, startsOf, type NovelGoal, type NovelPlace } from "./utils/places.ts";
import { THEMES, lookOf, paletteOf, sizeAfter } from "./utils/look.ts";
import useLetterPace from "./utils/useLetterPace.ts";
import useTexts from "./utils/useTexts.ts";
import useMarks from "./utils/useMarks.ts";
import useReadWindow from "../utils/useReadWindow.ts";
import useReadKeys from "../utils/useReadKeys.ts";
import useAutoRun from "../utils/useAutoRun.ts";
import { bookLabel } from "../utils/words.ts";
import useStage from "../utils/useStage.ts";
import useBars from "../utils/useBars.ts";

import ReadTools, { type ReadPanelId } from "../parts/ReadTools.tsx";
import ChaptersPanel from "../parts/panels/ChaptersPanel.tsx";
import ContentsPanel from "./parts/panels/ContentsPanel.tsx";
import NoteCard, { type NoteAt } from "./parts/NoteCard.tsx";
import TextPanel from "./parts/panels/TextPanel.tsx";
import LargePicture from "./parts/LargePicture.tsx";
import NovelBottom from "./parts/NovelBottom.tsx";
import NovelScroll from "./parts/NovelScroll.tsx";
import NovelPages from "./parts/NovelPages.tsx";
import EndCard from "../parts/EndCard.tsx";
import NovelTop from "./parts/NovelTop.tsx";

import type { NovelBlock, NovelBook, NovelSpot, ReaderSession } from "@/api/Reader/index.ts";
import type { NovelPress, NovelViewRef } from "./utils/view.ts";
import type { NovelPrefs } from "@/stores/settingsStore.ts";
import type { BookActions } from "../utils/useBook.ts";
import type { Sitting } from "../utils/useSitting.ts";

type NovelProps = { session: ReaderSession; text: NovelBook; sitting: Sitting; actions: BookActions };

/** What `useReadKeys` and the pointer do. */
const KEYS: KeyGroups = [
	[
		"reader.novel.keys.text",
		[
			["reader.keys.forward", ["space", "J"]],
			["reader.keys.back", ["shiftSpace", "K"]],
			["reader.novel.keys.sides", ["←", "→"]],
			["reader.keys.nudge", ["↑", "↓"]],
			["reader.novel.keys.ends", ["home", "end"]],
			["reader.novel.keys.section", ["[", "]"]],
			["reader.novel.keys.volume", ["P", "N"]],
			["reader.novel.keys.mark", ["B"]],
		],
	],
	[
		"reader.keys.look",
		[
			["reader.novel.keys.size", ["−", "+"]],
			["reader.novel.keys.flow", ["W"]],
			["reader.keys.auto", ["A"]],
		],
	],
	[
		"watch.keys.window",
		[
			["watch.keys.fullscreen", ["F"]],
			["watch.keys.escape", ["Esc"]],
		],
	],
];

/** The speed of a webtoon is for a second. Text goes that far in ten: one reads it, and does not look at it. */
const SLOWER = 10;
/** Whoever read on this far after a link does not want to go back. */
const FORGET_LETTERS = 4000;

/** Drawn while the novel opens, so nothing black comes before the page. */
export function NovelGround(): ReactNode {
	const { value: prefs } = useSettingsSlice("reader");
	const { theme } = prefs.novel;
	return <div data-read data-mode="manga" data-palette={paletteOf(theme)} className={cn("absolute inset-0 bg-black", THEMES[theme])} />;
}

/**
 * A light novel (F127, `docs/reference/novel.md`), laid out like RC-19's: one column of text on paper, sepia or night, with the bars, the tools and
 * the keys of the reader. The place is always a paragraph and never a height or a page, so it stays through every size and every window.
 *
 * @example
 * ```tsx
 * <Novel key={session.session} session={session} text={session.text} sitting={sitting} actions={actions} />
 * ```
 */
export default function Novel({ session, text, sitting, actions }: NovelProps): ReactNode {
	// Refs
	const root = useRef<HTMLDivElement>(null);
	const room = useRef<HTMLDivElement>(null);
	const view = useRef<NovelViewRef>(null);
	/** What is pressed in the text, as it is now. */
	const press = useRef<NovelPress | null>(null);

	// State
	const [place, setPlace] = useState<NovelPlace>({ spot: text.at, last: text.at, seen: false });
	const [ended, setEnded] = useState<boolean>(false);
	const [panel, setPanel] = useState<ReadPanelId | null>(null);
	const [picture, setPicture] = useState<{ picture: number; alt: string } | null>(null);
	const [note, setNote] = useState<{ at: NoteAt; blocks: ReadonlyArray<NovelBlock> | null } | null>(null);
	/** Where a link was pressed, and where it led. */
	const [cameFrom, setCameFrom] = useState<{ spot: NovelSpot; to: NovelSpot } | null>(null);

	// Hooks
	const t = useT();
	const stage = useStage(room);
	const bars = useBars(root);
	const reduce = Boolean(useReducedMotion());
	const { fullscreen, setFull } = useReadWindow();
	const locked = useSessionStore((state) => state.locked);
	const { value: prefs, patch } = useSettingsSlice("reader");
	const { look: own, setLook, sawPlace, again, check } = sitting;
	const { series, detail, title, outside, favorite, back, open, openCopy, openUnit, openOutside, setFavorite } = actions;
	const { marks, add, remove } = useMarks(session);
	const texts = useTexts({
		locked,
		session: session.session,
		// The file is looked for again, and says itself when it is gone.
		onGone: (code) => (code === "file_missing" ? check() : again()),
	});

	// Memoized Constants
	const novel = prefs.novel;
	const look = useMemo(() => lookOf(novel), [novel]);
	const starts = useMemo(() => startsOf(text.parts), [text.parts]);
	const marked = useMemo(() => new Set((marks ?? []).map(spotKey)), [marks]);
	/** They never change, or every paragraph would be drawn again with every one that goes by. */
	const steady = useMemo<NovelPress>(
		() => ({
			onLink: (to) => press.current?.onLink(to),
			onNote: (from, element) => press.current?.onNote(from, element),
			onPicture: (from) => press.current?.onPicture(from),
		}),
		[],
	);

	// Constants
	const { spot } = place;
	const pages = novel.flow === "pages";
	const measured = stage.width > 0;
	const here = texts.have.get(spot.part);
	const at = lettersAt(starts, spot, here === "broken" ? undefined : here);
	const chapter = chapterAt(text.contents, spot);
	const until = Math.min(text.letters, text.contents.find((one) => isBefore(spot, one))?.from ?? text.letters);
	const subtitle = [session.unit && bookLabel(session.unit, t), text.contents[chapter]?.title].filter(Boolean).join(" · ");
	/** The bookmarks that are seen. */
	const onScreen = (marks ?? []).filter((mark) => !isBefore(mark, spot) && !isBefore(place.last, mark));
	const visible = bars.shown || panel !== null;
	const covered = panel !== null || note !== null || picture !== null;
	const returns = cameFrom !== null && !locked;
	const end = <EndCard session={session} onNext={open} onBack={back} />;

	// Dependant Hooks
	const auto = useAutoRun({
		waits: covered,
		over: locked,
		speed: pages ? null : ((own.scrollSpeed ?? prefs.autoScrollSpeed) / 100 / SLOWER) * stage.height,
		seconds: own.turnSeconds ?? prefs.autoTurnSeconds,
		page: `${spotKey(place.last)} ${spotKey(spot)} ${String(ended)}`,
		glide: (by) => view.current?.glide(by) ?? false,
		turn: () => {
			if (ended) return false;
			turn(true);
			return true;
		},
	});
	const minutes = useLetterPace({ on: prefs.timeEstimate, reads: !locked && !covered && !ended && !auto.running, at, left: Math.max(0, until - at) });

	// Functions
	function change(next: Partial<NovelPrefs>): void {
		patch({ novel: { ...novel, ...next } });
	}

	function goTo(goal: NovelGoal): void {
		setNote(null);
		setEnded(false);
		view.current?.goTo(goal);
	}

	function turn(forward: boolean, held = false): void {
		setNote(null);
		if (ended && !forward) {
			setEnded(false);
			return;
		}
		if (!ended && view.current?.scroll(forward)) return;
		if (!forward) return;
		if (pages && !ended) setEnded(true);
		// A key that is held stops at the end of the volume.
		else if (session.next && !held) open(session.next);
	}

	/** Never past one that is not here without saying so. */
	function volume(next: boolean): void {
		if (!next) {
			if (session.previous) open(session.previous);
			return;
		}
		if (session.next && (ended || session.next.missing.length === 0)) open(session.next);
		// The card lies over the text, and the place stays: whoever only looks what comes next has not read this one.
		else setEnded(true);
	}

	/** Back goes to the beginning of the chapter first, as in any player. */
	function section(next: boolean): void {
		const now = text.contents[chapter];
		if (next) {
			const after = text.contents.find((one) => isBefore(spot, one));
			if (after) goTo(after);
			return;
		}
		if (now && isBefore(now, spot)) goTo(now);
		else goTo(text.contents[chapter - 1] ?? { part: 0, block: 0 });
	}

	function larger(yes: boolean): void {
		const size = sizeAfter(novel.size, yes);
		if (size) change({ size });
	}

	function mark(): void {
		if (marks === null) return;
		const [there] = onScreen;
		if (there) remove(there);
		else add(spot);
	}

	function leave(): void {
		if (picture) setPicture(null);
		else if (note) setNote(null);
		else if (panel) setPanel(null);
		else if (ended) setEnded(false);
		else if (fullscreen) setFull(false);
		else back();
	}

	async function openNote(from: NovelSpot & { count: number }, element: HTMLElement): Promise<void> {
		const box = element.getClientRects()[0];
		const around = root.current?.getBoundingClientRect();
		if (!box || !around) return;
		const where = { left: (box.left + box.right) / 2 - around.left, top: box.top - around.top, bottom: box.bottom - around.top };
		setNote({ at: where, blocks: null });
		const near = texts.have.get(from.part);
		const blocks = near === undefined || near === "broken" ? await readerPart(session.session, from.part).catch(() => null) : near;
		const found = blocks?.slice(from.block, from.block + from.count) ?? [];
		// Another one was opened meanwhile, or this one was closed.
		setNote((prev) => (prev?.at === where ? { at: where, blocks: found } : prev));
	}

	/** On the way the text stands still, and only the place is another one. */
	function onPlace(next: NovelPlace, moved: boolean): void {
		setPlace(next);
		if (moved || next.seen) sawPlace(next.spot, next.seen);
	}

	// Dependant Hooks
	useReadKeys({
		side: (side, held) => turn(side === "right", held),
		step: turn,
		nudge: (down) => view.current?.nudge(down),
		end: (last) => goTo(last ? text.end : { part: 0, block: 0 }),
		chapter: volume,
		section,
		larger,
		mark,
		mode: () => change({ flow: pages ? "scroll" : "pages" }),
		auto: auto.toggle,
		fullscreen: () => setFull(!fullscreen),
		help: () => setPanel((now) => (now === "keys" ? null : "keys")),
		escape: leave,
		wake: bars.wake,
	});

	// Memoized Functions
	const forgetReturn = useEffectEvent((): void => {
		if (cameFrom === null || texts.have.get(cameFrom.to.part) === undefined) return;
		const blocks = texts.have.get(cameFrom.to.part);
		const led = lettersAt(starts, cameFrom.to, blocks === "broken" ? undefined : blocks);
		if (at - led > FORGET_LETTERS) setCameFrom(null);
	});

	// Effects
	useLayoutEffect(() => {
		press.current = {
			onLink: (to) => {
				setCameFrom({ spot, to });
				goTo(to);
			},
			onNote: (from, element) => void openNote(from, element),
			onPicture: ({ picture: number, alt }) => setPicture({ picture: number, alt }),
		};
	});

	useEffect(() => {
		void at;
		forgetReturn();
	}, [at]);

	useEffect(() => {
		if (!locked) return;
		setNote(null);
		setPicture(null);
	}, [locked]);

	// Functions
	function renderText(): ReactNode {
		// While Enten is locked no text is in the window.
		if (!measured || locked) return null;
		const common = {
			look,
			stage,
			texts,
			onPlace,
			ref: view,
			book: text,
			begin: spot,
			marks: marked,
			onMiddle: bars.toggle,
			address: session.address,
			...steady,
		};
		return pages ? <NovelPages {...common} edges={prefs.edges} onTurn={turn} /> : <NovelScroll {...common} end={end} />;
	}

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: the pointer only brings the bars back; every action has its button and its key.
		<div
			ref={root}
			data-read="novel"
			data-mode="manga"
			onFocus={bars.wake}
			data-theme={novel.theme}
			onPointerMove={bars.onPointerMove}
			data-palette={paletteOf(novel.theme)}
			className={cn("absolute inset-0 overflow-hidden bg-black text-white", THEMES[novel.theme], !visible && "cursor-none")}
		>
			<p className="sr-only" aria-live="polite">
				{ended ? t("reader.end") : text.contents[chapter]?.title}
			</p>
			<div ref={room} className="absolute inset-0">
				<div inert={ended} className={cn("absolute inset-0", ended && "invisible")}>
					{renderText()}
				</div>
				{ended && !locked && (
					// biome-ignore lint/a11y/noStaticElementInteractions: a click beside the card only puts it away, and so does Esc.
					// biome-ignore lint/a11y/useKeyWithClickEvents: Esc and the arrows do it, too.
					<div
						data-novel-ended
						onClick={({ target, currentTarget }): void => {
							if (target === currentTarget) setEnded(false);
						}}
						className="absolute inset-0 grid place-items-center overflow-auto p-6"
					>
						{end}
					</div>
				)}
			</div>
			<m.div
				data-read-bars
				initial={false}
				inert={!visible}
				transition={{ duration: reduce ? 0 : 0.18 }}
				animate={visible ? { opacity: 1, visibility: "visible" } : { opacity: 0, transitionEnd: { visibility: "hidden" } }}
				className="pointer-events-none absolute inset-0 z-10"
			>
				<div className="absolute inset-x-0 top-0 *:pointer-events-auto">
					<NovelTop
						title={title}
						prefs={novel}
						onMark={mark}
						onBack={back}
						onPrefs={change}
						subtitle={subtitle}
						favorite={favorite}
						fullscreen={fullscreen}
						onFavorite={setFavorite}
						marked={marks === null ? null : onScreen.length > 0}
						onFullscreen={(): void => setFull(!fullscreen)}
					/>
				</div>
				{pages && (
					<>
						<RoundButton
							icon={CaretLeftIcon}
							label={t("reader.previous")}
							onClick={(): void => turn(false)}
							className="pointer-events-auto absolute top-1/2 left-5 -translate-y-1/2 border border-white/12 bg-neutral-950 max-sm:hidden"
						/>
						<RoundButton
							icon={CaretRightIcon}
							label={t("reader.next")}
							onClick={(): void => turn(true)}
							className="pointer-events-auto absolute top-1/2 right-20 -translate-y-1/2 border border-white/12 bg-neutral-950 max-sm:hidden"
						/>
					</>
				)}
				<div className="pointer-events-auto absolute top-1/2 right-3 -translate-y-1/2">
					<ReadTools
						panel={panel}
						outside={outside}
						fullscreen={null}
						onRun={auto.toggle}
						running={auto.running}
						onOutside={openOutside}
						onFullscreen={(): void => undefined}
						panels={series ? ["contents", "volumes", "text", "keys"] : ["contents", "text", "keys"]}
						onPanel={(id): void => setPanel((now) => (now === id ? null : id))}
					/>
				</div>
				<div className="pointer-events-auto absolute inset-x-0 bottom-0">
					<NovelBottom at={at} book={text} seen={place.seen} minutes={minutes} onSeek={(letters): void => goTo(goalAt(starts, letters))} />
				</div>
			</m.div>
			{returns && (
				<div
					data-novel-return
					className="absolute bottom-22 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/20 bg-neutral-900 py-1 ps-1 pe-1 shadow-lg"
				>
					<button
						type="button"
						onClick={(): void => {
							setCameFrom(null);
							goTo(cameFrom.spot);
						}}
						className={`${RING} inline-flex h-9 items-center gap-2 rounded-full px-4 text-[13.5px] font-medium whitespace-nowrap hover:bg-white/10`}
					>
						<ArrowUUpLeftIcon aria-hidden weight="bold" className="size-4" />
						{t("reader.novel.return")}
					</button>
					<RoundButton icon={XIcon} label={t("reader.novel.return.close")} onClick={(): void => setCameFrom(null)} className="size-9" />
				</div>
			)}
			{note && !locked && <NoteCard at={note.at} blocks={note.blocks} address={session.address} onClose={(): void => setNote(null)} />}
			<AnimatePresence mode="wait">
				{panel && !locked && (
					<WatchPanel
						key={panel}
						title={t(`reader.panel.${panel}`)}
						onClose={(): void => setPanel(null)}
						className="top-20 right-20 bottom-22 w-[340px] bg-neutral-950 max-sm:right-4"
					>
						{panel === "text" && <TextPanel look={own} prefs={prefs} novel={novel} onLook={setLook} onNovel={change} onPrefs={patch} />}
						{panel === "contents" && <ContentsPanel book={text} now={chapter} marks={marks} onOpen={goTo} onUnmark={remove} />}
						{panel === "volumes" && series && detail && (
							<ChaptersPanel
								detail={detail}
								session={session}
								seriesId={series.id}
								onCopy={(copy): void => {
									setPanel(null);
									openCopy(copy);
								}}
								onOpen={(id, unit): void => {
									setPanel(null);
									openUnit(id, unit);
								}}
							/>
						)}
						{panel === "keys" && <KeysPanel groups={KEYS} />}
					</WatchPanel>
				)}
			</AnimatePresence>
			{picture && !locked && <LargePicture {...picture} address={session.address} onClose={(): void => setPicture(null)} />}
		</div>
	);
}
