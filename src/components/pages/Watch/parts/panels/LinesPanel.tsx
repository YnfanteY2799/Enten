import { ArrowsInLineVerticalIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { clockText } from "@/components/session/utils/players.ts";
import { ipcCode, cn } from "@/utils/functions/helpers.ts";
import { useReducedMotion, type MotionValue } from "motion/react";
import { linesOptions, type WatchState } from "@/api/Player/index.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { PILL, RING } from "../RoundButton.tsx";
import { fold } from "../../utils/words.ts";

/** What only these can say. Anything else that went wrong is said in one way. */
const KNOWN: ReadonlyArray<string | null> = ["no_subtitles", "subtitle_pictures"];

/** Where a line was broken for the picture means nothing here, but for somebody else who speaks. */
function whole(text: string): string {
	return text.replace(/\s*\n\s*(?![-–—])/g, " ");
}

type LinesPanelProps = {
	state: WatchState;
	position: MotionValue<number>;
	/** How far this video was played, in seconds. */
	reached: () => number;
	/** The spoiler shield counts: the lines past that are not on the page. */
	shielded: boolean;
	onSeek: (toS: number) => void;
	/** To *Subtitles & audio*. */
	onSubs: () => void;
	onClose: () => void;
};

/** Why there are no lines, and what can be done. */
function LinesProblem({ code, onSubs, onAgain }: { code: string | null; onSubs: () => void; onAgain: () => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div data-watch-lines className="flex flex-col items-start gap-3">
			<p role="status" className="m-0 text-pretty">
				{t(KNOWN.includes(code) ? `watch.lines.${String(code)}` : "watch.lines.failed")}
			</p>
			{KNOWN.includes(code) ? (
				<button type="button" onClick={onSubs} className={PILL}>
					{t("watch.panel.subs")}
				</button>
			) : (
				<button type="button" onClick={onAgain} className={PILL}>
					{t("watch.again")}
				</button>
			)}
		</div>
	);
}

/** The box that looks for words in them. Esc empties it, and then closes the panel. */
function LineSearch({ query, onSearch, onClose }: { query: string; onSearch: (text: string) => void; onClose: () => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<search className="flex h-10 shrink-0 items-center gap-2.5 rounded-full border border-white/20 ps-3.5 pe-1.5 focus-within:border-white">
			<MagnifyingGlassIcon aria-hidden className="size-4 shrink-0 text-white/70" />
			<input
				type="text"
				value={query}
				maxLength={100}
				spellCheck={false}
				autoComplete="off"
				enterKeyHint="search"
				aria-label={t("watch.lines.find")}
				placeholder={t("watch.lines.find")}
				onChange={(event): void => onSearch(event.target.value)}
				onKeyDown={(event): void => {
					if (event.key !== "Escape") return;
					event.preventDefault();
					if (query === "") onClose();
					else onSearch("");
				}}
				className="h-full w-full min-w-0 bg-transparent text-[14px] outline-none select-text placeholder:text-white/60"
			/>
			{query !== "" && (
				<button
					type="button"
					onClick={(): void => onSearch("")}
					aria-label={t("watch.lines.find.clear")}
					className={`${RING} grid size-7 shrink-0 place-items-center rounded-full hover:bg-white/15`}
				>
					<XIcon aria-hidden className="size-3.5" />
				</button>
			)}
		</search>
	);
}

type LinesCountProps = {
	/** The subtitles were read. */
	read: boolean;
	all: number;
	/** Without the ones that are still hidden. */
	known: number;
	/** How many have the words. `null`: nothing is looked for. */
	found: number | null;
};

/** How many lines there are. While all of them show, only a screen reader hears it. */
function LinesCount({ read, all, known, found }: LinesCountProps): ReactNode {
	// Hooks
	const t = useT();

	// Functions
	function text(): string {
		if (!read) return t("watch.lines.reading");
		if (all === 0) return t("watch.lines.none");
		return found === null ? t("watch.lines.count", { count: known }) : t("watch.lines.found", { count: found });
	}

	return (
		<p role="status" className={cn("m-0 shrink-0 text-[12.5px] text-white/70", read && found === null && all > 0 && "sr-only")}>
			{text()}
		</p>
	);
}

type LinesFootProps = {
	/** Only some of the lines are here. */
	part: boolean;
	arriving: boolean;
	/** How many would say what was not seen yet. */
	hidden: number;
	onShow: () => void;
};

/** What is not in the list, and why. */
function LinesFoot({ part, arriving, hidden, onShow }: LinesFootProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	return (
		<>
			{part && <p className="m-0 shrink-0 text-[12.5px] text-pretty text-white/70">{t(arriving ? "watch.lines.arriving" : "watch.lines.part")}</p>}
			{hidden > 0 && (
				<div data-lines-hidden className="flex shrink-0 items-center gap-3">
					<p className="m-0 flex-1 text-[12.5px] text-pretty text-white/70">{t("watch.lines.hidden", { count: intl.formatNumber(hidden) })}</p>
					<button type="button" onClick={onShow} className={PILL}>
						{t("watch.lines.show")}
					</button>
				</div>
			)}
		</>
	);
}

/**
 * *All the lines* of the subtitles that are shown (F44): to read, to search, and to go to where one is said. The list follows the video until it
 * is scrolled by hand.
 *
 * @example
 * ```tsx
 * <LinesPanel state={state} position={position} reached={reached} shielded={false} onSeek={seek} onSubs={subs} onClose={close} />
 * ```
 */
export default function LinesPanel({ state, position, reached, shielded, onSeek, onSubs, onClose }: LinesPanelProps): ReactNode {
	const { delays, tracks, fileId, name, arriving } = state;

	// Refs
	const listRef = useRef<HTMLOListElement>(null);
	const nowRef = useRef<HTMLLIElement>(null);

	// State
	const [query, setQuery] = useState<string>("");
	const [follows, setFollows] = useState<boolean>(true);
	const [uncovered, setUncovered] = useState<boolean>(false);

	// Hooks
	const { t } = useIntl();
	const reduce = useReducedMotion();
	const subs = tracks.find(({ kind, selected }) => kind === "subs" && selected)?.id ?? null;
	const { data, error, refetch } = useQuery({ ...linesOptions(`${String(fileId)}|${name}`, subs), enabled: subs !== null });

	// Constants
	const lines = data?.lines.map((line) => ({ ...line, text: whole(line.text) })) ?? [];

	// Memoized Functions
	const subscribe = useCallback((onChange: () => void): (() => void) => position.on("change", onChange), [position]);

	// Dependant Hooks
	/** The line that is said now, or -1. */
	const now = useSyncExternalStore(subscribe, (): number => before(position.get()));
	/** How many lines have begun in what was played. The page may write down how far that is only after this hears of it. */
	const clear = useSyncExternalStore(subscribe, (): number => before(Math.max(reached(), position.get())) + 1);

	// Constants
	const covers = shielded && !uncovered;
	const known = covers ? lines.slice(0, clear) : lines;
	const wanted = fold(query.trim());
	const found = known
		.map((line, at) => ({ ...line, at }))
		.filter(({ text }) => {
			if (wanted === "") return true;
			const said: string = fold(text);
			return said.includes(wanted);
		});
	const hidden = lines.length - known.length;
	const code = subs === null ? "no_subtitles" : error ? ipcCode(error) : null;

	// Functions
	/** When a line is on the screen. */
	function shownAt(startS: number): number {
		return startS * delays.stretch + delays.subs / 1000;
	}

	/** The last line that has begun by then. */
	function before(atS: number): number {
		const later = lines.findIndex(({ startS }) => shownAt(startS) > atS + 0.05);
		return (later < 0 ? lines.length : later) - 1;
	}

	function search(text: string): void {
		setQuery(text);
		if (text.trim() === "") setFollows(true);
	}

	// Effects
	useEffect(() => {
		if (!follows || wanted !== "" || now < 0) return;
		const [list, line] = [listRef.current, nowRef.current];
		if (!list || !line) return;
		const by = line.getBoundingClientRect().top - list.getBoundingClientRect().top - (list.clientHeight - line.clientHeight) / 2;
		// A little further it glides. Far away it is there at once.
		list.scrollBy({ top: by, behavior: reduce || Math.abs(by) > list.clientHeight ? "instant" : "smooth" });
	}, [now, follows, wanted, reduce]);

	if (code !== null || error) return <LinesProblem code={code} onSubs={onSubs} onAgain={(): void => void refetch()} />;

	return (
		<div data-watch-lines className="flex h-full flex-col gap-3">
			<LineSearch query={query} onSearch={search} onClose={onClose} />
			<LinesCount read={data !== undefined} all={lines.length} known={known.length} found={wanted === "" ? null : found.length} />
			<div className="relative -mx-2 min-h-0 flex-1">
				<ol
					data-lines
					ref={listRef}
					onWheel={(): void => setFollows(false)}
					onPointerDown={({ target, currentTarget }): void => {
						// The bar at the side.
						if (target === currentTarget) setFollows(false);
					}}
					className="m-0 flex h-full [scrollbar-width:thin] [scrollbar-color:rgb(255_255_255/0.3)_transparent] list-none flex-col gap-0.5 overflow-y-auto overscroll-contain p-0 px-2"
				>
					{found.map(({ at, startS, text }) => (
						<li key={at} ref={at === now ? nowRef : undefined}>
							<Row text={text} atS={shownAt(startS)} now={at === now} onSeek={onSeek} />
						</li>
					))}
				</ol>
				{!follows && wanted === "" && now >= 0 && (
					<button
						type="button"
						onClick={(): void => setFollows(true)}
						className={`${RING} absolute bottom-2 left-1/2 inline-flex h-9 -translate-x-1/2 items-center gap-2 rounded-full bg-white px-4 text-[13px] font-semibold whitespace-nowrap text-black`}
					>
						<ArrowsInLineVerticalIcon aria-hidden className="size-4" />
						{t("watch.lines.now")}
					</button>
				)}
			</div>
			<LinesFoot part={data !== undefined && !data.whole} arriving={arriving !== null} hidden={hidden} onShow={(): void => setUncovered(true)} />
		</div>
	);
}

type RowProps = { text: string; atS: number; now: boolean; onSeek: (toS: number) => void };

/** There can be thousands, and only two of them change at a time. */
const Row = memo(
	function Row({ text, atS, now, onSeek }: RowProps): ReactNode {
		return (
			<button
				type="button"
				onClick={(): void => onSeek(atS)}
				aria-current={now ? "true" : undefined}
				className={cn(RING, "flex w-full items-baseline gap-3 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10", now && "bg-white/14 font-medium")}
			>
				<span className="w-12 shrink-0 text-right font-mono text-[12px] text-white/70 tabular-nums">{clockText(atS)}</span>
				<span dir="auto" className="min-w-0 flex-1 text-pretty break-words whitespace-pre-line">
					{text}
				</span>
			</button>
		);
	},
	// `onSeek` is a new one each time, and does the same.
	(old, next) => old.text === next.text && old.atS === next.atS && old.now === next.now,
);
