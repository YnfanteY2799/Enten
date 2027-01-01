import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import { chapterAt, goalAt, isBefore, lettersAt, spotKey, startsOf, type NovelGoal, type NovelPlace } from "./utils/places.ts";
import { THEMES, lookOf, paletteOf, sizeAfter } from "./utils/look.ts";
import useLetterPace from "./utils/useLetterPace.ts";
import useWayBack from "./utils/useWayBack.ts";
import useTexts from "./utils/useTexts.ts";
import useMarks from "./utils/useMarks.ts";
import useNote from "./utils/useNote.ts";
import useReadWindow from "../utils/useReadWindow.ts";
import useReadKeys from "../utils/useReadKeys.ts";
import useAutoRun from "../utils/useAutoRun.ts";
import { bookLabel } from "../utils/words.ts";
import useStage from "../utils/useStage.ts";
import useBars from "../utils/useBars.ts";

import ReadTools, { type ReadPanelId } from "../parts/ReadTools.tsx";
import NoteCard from "./parts/NoteCard.tsx";
import LargePicture from "./parts/LargePicture.tsx";
import NovelBottom from "./parts/NovelBottom.tsx";
import NovelPanels from "./parts/NovelPanels.tsx";
import NovelReturn from "./parts/NovelReturn.tsx";
import NovelScroll from "./parts/NovelScroll.tsx";
import NovelPages from "./parts/NovelPages.tsx";
import ReadSides from "../parts/ReadSides.tsx";
import ReadBars from "../parts/ReadBars.tsx";
import EndCover from "../parts/EndCover.tsx";
import EndCard from "../parts/EndCard.tsx";
import NovelTop from "./parts/NovelTop.tsx";

import type { NovelBook, ReaderSession } from "@/api/Reader/index.ts";
import type { NovelPress, NovelViewRef } from "./utils/view.ts";
import type { NovelPrefs } from "@/stores/settingsStore.ts";
import type { BookActions } from "../utils/useBook.ts";
import type { Sitting } from "../utils/useSitting.ts";

type NovelProps = { session: ReaderSession; text: NovelBook; sitting: Sitting; actions: BookActions };

/** The speed of a webtoon is for a second. Text goes that far in ten: one reads it, and does not look at it. */
const SLOWER = 10;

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
	const view = useRef<NovelViewRef>(null);
	/** What is pressed in the text, as it is now. */
	const press = useRef<NovelPress | null>(null);

	// State
	const [place, setPlace] = useState<NovelPlace>({ spot: text.at, last: text.at, seen: false });
	const [ended, setEnded] = useState<boolean>(false);
	const [panel, setPanel] = useState<ReadPanelId | null>(null);
	const [picture, setPicture] = useState<{ picture: number; alt: string } | null>(null);

	// Hooks
	const t = useT();
	const { stage, room } = useStage();
	const bars = useBars(root);
	const { fullscreen, setFull } = useReadWindow();
	const locked = useSessionStore((state) => state.locked);
	const { value: prefs, patch } = useSettingsSlice("reader");
	const { look: own, sawPlace, again, check } = sitting;
	const { series, title, outside, favorite, back, open, openOutside, setFavorite } = actions;
	const { marks, add, remove } = useMarks(session);
	const texts = useTexts({
		locked,
		session: session.session,
		// The file is looked for again, and says itself when it is gone.
		onGone: (code) => (code === "file_missing" ? check() : again()),
	});
	const { note, openNote, closeNote } = useNote({ session: session.session, texts, root });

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

	// Dependant Hooks
	const { cameFrom, follow, forget, readOn } = useWayBack(texts, starts);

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
	const end = <EndCard session={session} onNext={open} onBack={back} />;

	// Dependant Hooks
	const auto = useAutoRun({
		waits: covered,
		over: locked,
		speed: pages ? null : ((own.scrollSpeed ?? prefs.autoScrollSpeed) / 100 / SLOWER) * stage.height,
		seconds: own.turnSeconds ?? prefs.autoTurnSeconds,
		page: `${spotKey(place.last)} ${spotKey(spot)} ${String(ended)}`,
		glide: (by) => !ended && (view.current?.glide(by) ?? false),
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
		closeNote();
		setEnded(false);
		view.current?.goTo(goal);
	}

	function turn(forward: boolean, held = false): void {
		closeNote();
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
		else if (note) closeNote();
		else if (panel) setPanel(null);
		else if (ended) setEnded(false);
		else if (fullscreen) setFull(false);
		else back();
	}

	/** On the way the text stands still, and only the place is another one. */
	function onPlace(next: NovelPlace, moved: boolean): void {
		setPlace(next);
		readOn(next.spot);
		if (moved || next.seen) sawPlace(next.spot, next.seen);
	}

	// Dependant Hooks
	useReadKeys({
		side: (side, held) => turn(side === "right", held),
		step: turn,
		nudge: (down) => (ended ? undefined : view.current?.nudge(down)),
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

	// Effects
	useLayoutEffect(() => {
		press.current = {
			onLink: (to) => {
				follow(spot, to);
				goTo(to);
			},
			onNote: (from, element) => void openNote(from, element),
			onPicture: ({ picture: number, alt }) => setPicture({ picture: number, alt }),
		};
	});

	useEffect(
		() =>
			useSessionStore.subscribe((session) => {
				if (!session.locked) return;
				closeNote();
				setPicture(null);
			}),
		[closeNote],
	);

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
				{ended && !locked && <EndCover onClose={(): void => setEnded(false)}>{end}</EndCover>}
			</div>
			<ReadBars shown={visible}>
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
				{pages && <ReadSides onSide={(side): void => turn(side === "right")} className="border border-white/12 bg-neutral-950" />}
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
			</ReadBars>
			{cameFrom && !locked && (
				<NovelReturn
					onReturn={(): void => {
						forget();
						goTo(cameFrom);
					}}
					onClose={forget}
				/>
			)}
			{note && !locked && <NoteCard at={note.at} blocks={note.blocks} address={session.address} onClose={closeNote} />}
			<NovelPanels
				panel={panel}
				session={session}
				text={text}
				sitting={sitting}
				actions={actions}
				now={chapter}
				marks={marks}
				onUnmark={remove}
				onGoTo={goTo}
				onNovel={change}
				onClose={(): void => setPanel(null)}
			/>
			{picture && !locked && <LargePicture {...picture} address={session.address} onClose={(): void => setPicture(null)} />}
		</div>
	);
}
