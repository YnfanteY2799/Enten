import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { readProblem } from "@/components/session/utils/useRead.ts";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import RoundButton, { RING } from "@/components/pages/Watch/parts/RoundButton.tsx";
import WatchPanel from "@/components/pages/Watch/parts/WatchPanel.tsx";
import KeysPanel, { type KeyGroups } from "@/components/pages/Watch/parts/panels/KeysPanel.tsx";
import { arrivingRoute, useReaderStore } from "@/stores/readerStore.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import { fitsTwo, spreadsOf, type Size } from "./utils/spreads.ts";
import { bookLabel, pagesText } from "./utils/words.ts";
import useReadWindow from "./utils/useReadWindow.ts";
import useReadKeys from "./utils/useReadKeys.ts";
import useAutoRun from "./utils/useAutoRun.ts";
import useSitting, { type Sitting } from "./utils/useSitting.ts";
import useBook, { type BookActions } from "./utils/useBook.ts";
import useStage from "./utils/useStage.ts";
import useBars from "./utils/useBars.ts";
import usePace from "./utils/usePace.ts";

import ReadTools, { type ReadPanelId } from "./parts/ReadTools.tsx";
import ChaptersPanel from "./parts/panels/ChaptersPanel.tsx";
import ModePanel from "./parts/panels/ModePanel.tsx";
import ComingChip from "./parts/ComingChip.tsx";
import ReadBottom from "./parts/ReadBottom.tsx";
import PagedView from "./parts/PagedView.tsx";
import StripView from "./parts/StripView.tsx";
import ReadWait from "./parts/ReadWait.tsx";
import EndCover from "./parts/EndCover.tsx";
import EndCard from "./parts/EndCard.tsx";
import ReadTop from "./parts/ReadTop.tsx";
import Novel, { NovelGround } from "./novel/index.tsx";

import type { ReaderLook, ReaderNext, ReaderTarget } from "@/api/Reader/index.ts";
import type { ReaderPrefs } from "@/stores/settingsStore.ts";
import type { View } from "./utils/view.ts";

const FACES = ["(・_・?)", "(｡•́︿•̀｡)", "┐(￣ヘ￣)┌"];

/** `theme` shows the ground of the app under it. */
const GROUNDS: Record<ReaderPrefs["background"], string> = {
	black: "bg-black",
	ink: "bg-[#11161d]",
	paper: "bg-[#ece3d2]",
	white: "bg-white",
	theme: "",
};

const GAPS: Record<ReaderPrefs["gap"], number> = { none: 0, small: 12, large: 48 };

/** What `useReadKeys` and the pointer do. */
const KEYS: KeyGroups = [
	[
		"reader.keys.pages",
		[
			["reader.keys.sides", ["←", "→"]],
			["reader.keys.forward", ["space", "J"]],
			["reader.keys.back", ["shiftSpace", "K"]],
			["reader.keys.nudge", ["↑", "↓"]],
			["reader.keys.ends", ["home", "end"]],
			["reader.keys.chapters", ["P", "N"]],
		],
	],
	[
		"reader.keys.look",
		[
			["reader.keys.auto", ["A"]],
			["reader.keys.mode", ["W"]],
			["reader.keys.spreads", ["D"]],
			["reader.keys.zoom", ["ctrlWheel"]],
			["reader.keys.closer", ["doubleClick"]],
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

type ReaderProps = { target: ReaderTarget; place: string; sitting: Sitting; actions: BookActions };

/** The pages of a chapter or a volume, and whatever stops it from opening. */
function Reader({ target, place, sitting, actions }: ReaderProps): ReactNode {
	// Refs
	const root = useRef<HTMLDivElement>(null);
	const room = useRef<HTMLDivElement>(null);
	const view = useRef<View>(null);
	/** Someone went to a page. Before that, nothing is written down. */
	const turned = useRef<boolean>(false);

	// State
	/** `null`: where it begins. `moved`: someone went there, and not the strip by itself in another window. */
	const [page, setPage] = useState<{ at: number; moved: boolean } | null>(null);
	const [ended, setEnded] = useState<boolean>(false);
	const [panel, setPanel] = useState<ReadPanelId | null>(null);
	/** How large the pages are that Rust could not look at before they were here. */
	const [sizes, setSizes] = useState<ReadonlyMap<number, Size>>(new Map());

	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const [params] = useSearchParams();
	const reduce = Boolean(useReducedMotion());
	const locked = useSessionStore((state) => state.locked);
	const { value: prefs, patch } = useSettingsSlice("reader");
	const { session, waits, arriving, look, problem, again, saw, setLook, check } = sitting;
	const { series, detail, title, fileId, outside, favorite, back, open, openCopy, openUnit, openOutside, setFavorite } = actions;
	const { fullscreen, setFull } = useReadWindow();
	const stage = useStage(room);
	const bars = useBars(root);

	// Memoized Constants
	const pages = useMemo(
		() =>
			session?.pages.map((page, at) => {
				const size = page.width === null ? sizes.get(at) : undefined;
				return size ? { ...page, ...size } : page;
			}),
		[session?.pages, sizes],
	);

	// Constants
	const coming = arriving !== null;
	const count = pages?.length ?? 0;
	const asked = params.get("page");
	const at = Math.min(Math.max(0, page?.at ?? (asked === null ? (session?.at ?? 0) : Number(asked) - 1 || 0)), Math.max(0, count - 1));
	const mode = look.mode ?? session?.found.mode ?? "paged";
	const direction = look.direction ?? session?.found.direction ?? "rtl";
	const paged = mode === "paged";
	const rtl = paged && direction === "rtl";
	const firstAlone = look.firstAlone ?? true;
	const measured = stage.width > 0;

	// Memoized Constants
	const double = useMemo(
		() => prefs.spreads === "double" || (prefs.spreads === "auto" && pages !== undefined && fitsTwo(pages, stage)),
		[prefs.spreads, pages, stage],
	);
	const spreads = useMemo(() => spreadsOf(pages ?? [], double, firstAlone), [pages, double, firstAlone]);

	// Constants
	const index = Math.max(
		0,
		spreads.findIndex((spread) => spread.includes(at)),
	);
	const shown = paged ? (spreads[index] ?? [at]) : [at];
	const seen = shown[shown.length - 1] ?? 0;
	const subtitle = [session?.unit && bookLabel(session.unit, t), count > 0 && t("reader.pages", { count })].filter(Boolean).join(" · ");
	/** The end card lies over the strip. With pages it is a page of its own. */
	const covered = ended && !paged;
	const visible = bars.shown || panel !== null || problem !== null || session === null;
	/** What is on the screen is here. */
	const shows = !coming || shown.every((one) => pages?.[one]?.width !== null || sizes.has(one));

	// Dependant Hooks
	const auto = useAutoRun({
		waits: panel !== null || !shows,
		over: locked || session === null || problem !== null,
		speed: paged ? null : ((look.scrollSpeed ?? prefs.autoScrollSpeed) / 100) * stage.height,
		seconds: look.turnSeconds ?? prefs.autoTurnSeconds,
		page: `${String(index)} ${String(ended)}`,
		glide: (by) => {
			if (covered) return false;
			turned.current = true;
			return view.current?.glide(by) ?? false;
		},
		turn: () => {
			if (ended) return false;
			turn(true);
			return true;
		},
	});
	const minutes = usePace({
		on: prefs.timeEstimate,
		reads: session !== null && !locked && panel === null && !ended && !auto.running && shows,
		webtoon: !paged,
		pages: pages ?? [],
		page: at,
		moved: page?.moved ?? false,
		seen,
	});

	// Functions
	function learnSize(page: number, size: Size): void {
		if (pages?.[page]?.width === null && size.width > 0) setSizes((prev) => new Map(prev).set(page, size));
	}

	function goTo(to: number): void {
		turned.current = true;
		setEnded(false);
		setPage({ at: to, moved: true });
		if (!paged) view.current?.goTo(to);
	}

	function changeLook(change: Partial<ReaderLook>): void {
		if (change.mode) setEnded(false);
		setLook(change);
	}

	async function openComing(index: number | null): Promise<void> {
		if (!("torrentId" in target)) return;
		await useReaderStore.getState().settle?.();
		void navigate(arrivingRoute(target.torrentId, index), { replace: true, state: series?.title ?? "" });
	}

	function openNext(next: ReaderNext): void {
		if (next.fileId === null) void openComing(next.index);
		else open(next);
	}

	function turn(forward: boolean, held = false): void {
		if (session === null || (!covered && view.current?.scroll(forward))) return;
		const over = !paged || ended;
		if (over && forward) {
			// A key that is held stops at the end of the chapter.
			if (session.next && !held) openNext(session.next);
		} else if (ended) setEnded(false);
		else if (paged) {
			const next = spreads[index + (forward ? 1 : -1)];
			if (next) goTo(next[0] ?? 0);
			else if (forward) setEnded(true);
		}
	}

	function side(which: "left" | "right", held = false): void {
		turn((which === "left") === rtl, held);
	}

	/** Never past one that is not here without saying so. */
	function chapter(next: boolean): void {
		if (session === null) return;
		if (!next) {
			if (session.previous) openNext(session.previous);
			return;
		}
		if (session.next && (ended || session.next.missing.length === 0)) openNext(session.next);
		// The place stays: whoever only looks what comes next has not read this one.
		else setEnded(true);
	}

	function widen(yes: boolean): void {
		const stripWidth = Math.min(100, Math.max(40, prefs.stripWidth + (yes ? 5 : -5)));
		if (stripWidth !== prefs.stripWidth) patch({ stripWidth });
	}

	function leave(): void {
		if (panel) setPanel(null);
		else if (covered) setEnded(false);
		else if (fullscreen) setFull(false);
		else back();
	}

	// Memoized Functions
	const write = useEffectEvent((): void => {
		if (turned.current || seen === count - 1) saw(seen);
	});

	// Dependant Hooks
	useReadKeys({
		side,
		step: turn,
		nudge: (down) => (covered ? undefined : view.current?.nudge(down)),
		end: (last) => goTo(last ? count - 1 : 0),
		chapter,
		spreads: () => paged && patch({ spreads: double ? "single" : "double" }),
		mode: () => changeLook({ mode: paged ? "webtoon" : "paged" }),
		auto: () => session !== null && auto.toggle(),
		fullscreen: () => setFull(!fullscreen),
		help: () => setPanel((now) => (now === "keys" ? null : "keys")),
		escape: leave,
		wake: bars.wake,
	});

	// Effects
	useEffect(() => {
		// Another page, or the same one of a session that was opened again.
		void seen;
		if (session !== null && measured) write();
	}, [seen, session, measured]);

	// Functions
	function renderPages(): ReactNode {
		// While Enten is locked no page is in the window.
		if (session === null || pages === undefined || !measured || locked || problem) return null;
		const end = <EndCard session={session} onNext={openNext} onBack={back} />;
		const common = {
			end,
			pages,
			stage,
			ref: view,
			coming,
			onTrouble: check,
			onReady: learnSize,
			onMiddle: bars.toggle,
			address: session.address,
		};
		if (paged)
			return <PagedView {...common} rtl={rtl} fit={prefs.fit} spreads={spreads} edges={prefs.edges} index={ended ? spreads.length : index} onSide={side} />;
		return (
			<>
				<div inert={covered} className={cn("absolute inset-0", covered && "invisible")}>
					<StripView
						{...common}
						page={at}
						place={place}
						onWider={widen}
						gap={GAPS[prefs.gap]}
						wide={prefs.stripWidth}
						onPage={(to, moved): void => {
							if (moved) turned.current = true;
							setPage({ at: to, moved });
						}}
					/>
				</div>
				{covered && <EndCover onClose={(): void => setEnded(false)}>{end}</EndCover>}
			</>
		);
	}

	function renderProblem(): ReactNode {
		if (problem === null) return null;
		const foreign = problem.code === "reader_kind" && fileId !== null;
		const first = `${RING} h-10 rounded-full bg-white px-5 text-[14px] font-semibold text-black`;
		return (
			<div role="alert" className="absolute inset-0 grid place-items-center bg-black px-6">
				<KaomojiEmpty
					kind="read"
					faces={FACES}
					line={foreign ? t("reader.error.reader_kind") : readProblem(problem.cause, t)}
					action={
						<div className="flex flex-wrap justify-center gap-2">
							<button type="button" onClick={foreign ? openOutside : again} className={first}>
								{foreign ? outside : t("watch.again")}
							</button>
							<button
								type="button"
								onClick={back}
								className={`${RING} h-10 rounded-full border border-white/25 px-5 text-[14px] font-medium hover:bg-white/10`}
							>
								{t("reader.back")}
							</button>
						</div>
					}
				/>
			</div>
		);
	}

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: the pointer only brings the bars back; every action has its button and its key.
		<div
			ref={root}
			data-read
			data-mode="manga"
			onFocus={bars.wake}
			onPointerMove={bars.onPointerMove}
			className={cn("dark absolute inset-0 overflow-hidden text-white", session ? GROUNDS[prefs.background] : "bg-black", !visible && "cursor-none")}
		>
			<p className="sr-only" aria-live="polite">
				{session && (ended ? t("reader.end") : pagesText(shown, count, t))}
			</p>
			{/* In a narrow window there is room for the bars above and below the page. */}
			<div ref={room} className={cn("absolute inset-0", paged && "max-sm:top-16 max-sm:bottom-18")}>
				{renderPages()}
			</div>
			{session === null && !problem && (
				<div role="status" className="absolute inset-0 grid place-items-center text-[14px] text-white/75">
					<m.div
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						// Most are open before this is seen.
						transition={{ delay: 0.4, duration: 0.2 }}
						className="flex items-center gap-3"
					>
						<ReadWait waits={waits} />
					</m.div>
				</div>
			)}
			{renderProblem()}
			<m.div
				data-read-bars
				initial={false}
				inert={!visible}
				transition={{ duration: reduce ? 0 : 0.18 }}
				animate={visible ? { opacity: 1, visibility: "visible" } : { opacity: 0, transitionEnd: { visibility: "hidden" } }}
				className="pointer-events-none absolute inset-0 z-10"
			>
				<div className="absolute inset-x-0 top-0 *:pointer-events-auto">
					<ReadTop
						mode={mode}
						onBack={back}
						title={title}
						onWider={widen}
						subtitle={subtitle}
						bare={problem !== null || waits !== null}
						chip={arriving && <ComingChip arriving={arriving} />}
						spreads={prefs.spreads}
						stripWidth={prefs.stripWidth}
						onMode={(next): void => changeLook({ mode: next })}
						onSpreads={(next): void => patch({ spreads: next })}
						favorite={favorite}
						onFavorite={setFavorite}
					/>
				</div>
				{session && !problem && (
					<>
						{paged && (
							<>
								<RoundButton
									icon={CaretLeftIcon}
									onClick={(): void => side("left")}
									label={t(rtl ? "reader.next" : "reader.previous")}
									disabled={!rtl && index === 0 && !ended}
									className="pointer-events-auto absolute top-1/2 left-5 -translate-y-1/2 bg-black/60 hover:bg-black/80 max-sm:hidden"
								/>
								<RoundButton
									icon={CaretRightIcon}
									onClick={(): void => side("right")}
									label={t(rtl ? "reader.previous" : "reader.next")}
									disabled={rtl && index === 0 && !ended}
									className="pointer-events-auto absolute top-1/2 right-20 -translate-y-1/2 bg-black/60 hover:bg-black/80 max-sm:hidden"
								/>
							</>
						)}
						<div className="pointer-events-auto absolute top-1/2 right-3 -translate-y-1/2">
							<ReadTools
								panel={panel}
								onRun={auto.toggle}
								running={auto.running}
								outside={fileId === null ? null : outside}
								fullscreen={fullscreen}
								onOutside={openOutside}
								panels={series ? ["mode", "chapters", "keys"] : ["mode", "keys"]}
								onFullscreen={(): void => setFull(!fullscreen)}
								onPanel={(id): void => setPanel((now) => (now === id ? null : id))}
							/>
						</div>
						<div className="pointer-events-auto absolute inset-x-0 bottom-0">
							<ReadBottom rtl={rtl} shown={shown} count={count} onSeek={goTo} webtoon={!paged} minutes={minutes} address={coming ? null : session.address} />
						</div>
					</>
				)}
			</m.div>
			<AnimatePresence mode="wait">
				{session && panel && !locked && (
					<WatchPanel
						key={panel}
						title={t(`reader.panel.${panel}`)}
						onClose={(): void => setPanel(null)}
						className="top-20 right-20 bottom-22 w-[330px] bg-neutral-950 max-sm:right-4"
					>
						{panel === "mode" && (
							<ModePanel mode={mode} look={look} prefs={prefs} onLook={changeLook} onPrefs={patch} direction={direction} found={session.found} />
						)}
						{panel === "chapters" && series && detail && (
							<ChaptersPanel
								detail={detail}
								session={session}
								onCopy={(copy): void => {
									setPanel(null);
									openCopy(copy);
								}}
								seriesId={series.id}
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
		</div>
	);
}

/** One chapter or volume. The next one is another of these. A light novel has a view of its own. */
function Book({ target, place }: { target: ReaderTarget; place: string }): ReactNode {
	// State
	/** Rust has it open already, so what it is, is known before the first picture of this page. */
	const [novel] = useState<boolean>(() => Boolean(useReaderStore.getState().ready?.text));

	// Hooks
	const sitting = useSitting(target);
	const actions = useBook(sitting, target);

	// Constants
	const { session, problem } = sitting;

	if (problem === null && session?.text) return <Novel key={session.session} session={session} text={session.text} sitting={sitting} actions={actions} />;
	if (problem === null && session === null && novel) return <NovelGround />;
	return <Reader place={place} target={target} sitting={sitting} actions={actions} />;
}

/**
 * Enten's own reader (F8, `docs/reference/reader.md`), laid out like RC-19's: the pages have the whole room beside the collapsed sidebar, and the
 * bars lie over them and go away.
 *
 * `/Read/:fileId` reads a chapter or a volume of the Library. `?page=` begins at that page, from 1. `/Read/Arriving/:torrentId/:index` reads one of
 * a download that still arrives (F120), and goes on when it becomes a file of the Library. A light novel (F127, `docs/reference/novel.md`) opens at
 * the same address.
 *
 * Trap: it lies in the page and not in the body, so that the sidebar, its cards and the lock stay over it.
 *
 * @example
 * ```tsx
 * { path: "/Read/:fileId", element: <ReadPage /> }
 * ```
 */
export default function ReadPage(): ReactNode {
	const { fileId, torrentId, index } = useParams();

	// Constants
	const place = torrentId === undefined ? (fileId ?? "") : `${torrentId}/${index ?? ""}`;
	const target: ReaderTarget =
		torrentId === undefined
			? { fileId: Number(fileId), exact: true }
			: { torrentId: Number(torrentId), index: index === undefined ? undefined : Number(index) };

	return (
		<div className="relative h-svh">
			<Book key={place} place={place} target={target} />
		</div>
	);
}
