import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSettingsSlice, type NovelPrefs } from "@/stores/settingsStore.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import { chapterAt, isBefore, lettersAt, spotKey, startsOf, type NovelGoal, type NovelPlace } from "./utils/places.ts";
import { THEMES, lookOf, paletteOf, sizeAfter } from "./utils/look.ts";
import useWayBack from "./utils/useWayBack.ts";
import useTexts from "./utils/useTexts.ts";
import useMarks from "./utils/useMarks.ts";
import useNote from "./utils/useNote.ts";
import useReadWindow from "../utils/useReadWindow.ts";
import useReadKeys from "../utils/useReadKeys.ts";
import useStage from "../utils/useStage.ts";
import useBars from "../utils/useBars.ts";

import type { ReadPanelId } from "../parts/ReadTools.tsx";
import NoteCard from "./parts/NoteCard.tsx";
import LargePicture from "./parts/LargePicture.tsx";
import NovelPanels from "./parts/NovelPanels.tsx";
import NovelReturn from "./parts/NovelReturn.tsx";
import NovelScroll from "./parts/NovelScroll.tsx";
import NovelPages from "./parts/NovelPages.tsx";
import EndCover from "../parts/EndCover.tsx";
import EndCard from "../parts/EndCard.tsx";
import useNovelRun from "./utils/useNovelRun.ts";
import NovelBars from "./parts/NovelBars.tsx";

import type { NovelBook, ReaderSession } from "@/api/Reader/index.ts";
import type { NovelPress, NovelViewRef } from "./utils/view.ts";
import type { BookActions } from "../utils/useBook.ts";
import type { Sitting } from "../utils/useSitting.ts";

type NovelProps = { session: ReaderSession; text: NovelBook; sitting: Sitting; actions: BookActions };

/** Drawn while the novel opens, so nothing black comes before the page. */
export function NovelGround(): ReactNode {
	const { value: prefs } = useSettingsSlice("reader");
	const { theme } = prefs.novel;
	return <div data-read data-mode="manga" data-palette={paletteOf(theme)} className={cn("absolute inset-0 bg-black", THEMES[theme])} />;
}

/** Where the chapter of a place ends, in letters. */
function chapterEnd({ contents, letters }: NovelBook, spot: NovelPlace["spot"]): number {
	return Math.min(letters, contents.find((one) => isBefore(spot, one))?.from ?? letters);
}

type UnderEndProps = { ended: boolean; locked: boolean; end: ReactNode; onClose: () => void; children: ReactNode };

/** The text, and the end card over it once it is read. */
function UnderEnd({ ended, locked, end, onClose, children }: UnderEndProps): ReactNode {
	return (
		<>
			<div inert={ended} className={cn("absolute inset-0", ended && "invisible")}>
				{children}
			</div>
			{ended && !locked && <EndCover onClose={onClose}>{end}</EndCover>}
		</>
	);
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
	const { back, open } = actions;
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
	const until = chapterEnd(text, spot);
	/** The bookmarks that are seen. */
	const onScreen = (marks ?? []).filter((mark) => !isBefore(mark, spot) && !isBefore(place.last, mark));
	const visible = bars.shown || panel !== null;
	const covered = panel !== null || note !== null || picture !== null;
	const end = <EndCard session={session} onNext={open} onBack={back} />;

	// Dependant Hooks
	const { auto, minutes } = useNovelRun({ place, look: own, view, stage, ended, covered, locked, at, until, onTurn: () => turn(true) });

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
				<UnderEnd end={end} ended={ended} locked={locked} onClose={(): void => setEnded(false)}>
					{renderText()}
				</UnderEnd>
			</div>
			<NovelBars
				at={at}
				text={text}
				auto={auto}
				panel={panel}
				onTurn={turn}
				onGoTo={goTo}
				onMark={mark}
				shown={visible}
				starts={starts}
				onPrefs={change}
				session={session}
				actions={actions}
				chapter={chapter}
				minutes={minutes}
				seen={place.seen}
				fullscreen={fullscreen}
				marked={marks === null ? null : onScreen.length > 0}
				onFullscreen={(): void => setFull(!fullscreen)}
				onPanel={(id): void => setPanel((now) => (now === id ? null : id))}
			/>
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
