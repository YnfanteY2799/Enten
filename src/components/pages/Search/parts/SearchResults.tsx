import { compareHits, hitInLibrary, hitKey, hitMatchesSources, type GetPhase, type SearchPhase, type SearchSort } from "../utils/index.ts";
import Key from "@/components/ui/Key.tsx";
import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { patchView, readView, type GroupPages } from "../utils/searchMemory.ts";
import { isTypingTarget } from "@/utils/functions/helpers.ts";
import { FOLD, PAGE_VARIANTS } from "../utils/motion.ts";
import SearchResultRow from "./SearchResultRow.tsx";
import GlideHeight from "./GlideHeight.tsx";
import FoldBox from "./FoldBox.tsx";
import useSigns from "../utils/useSigns.ts";
import Pager from "./Pager.tsx";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import { BookOpenTextIcon, FilmStripIcon, StackIcon, type Icon } from "@phosphor-icons/react";

import type { ParsedRelease } from "@/api/Parse/index.ts";
import type { SearchHit } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

type SearchResultsProps = {
	mode: Mode;
	sort: SearchSort;
	phase: SearchPhase;
	error: string | null;
	libraryFirst: boolean;
	items: ReadonlyArray<SearchHit>;
	libraryKeys: ReadonlyArray<string>;
	getPhases: Record<string, GetPhase>;
	/** Why a row's Get failed, by row key. */
	getErrors: Record<string, string>;
	getNotes: Record<string, string>;
	sourceFilter: ReadonlyArray<string>;
	onGet: (hit: SearchHit, key: string) => void;
	sourceNames: Readonly<Record<string, string>>;
	/** Parsed release names by `hitKey`, shared with the match banner. */
	parsedByKey: Readonly<Record<string, ParsedRelease>>;
	/** The searched query: its words are marked in the release names. */
	query: string;
	/** What else the sources were asked: those words are marked too. */
	also: ReadonlyArray<string>;
	/** Shown instead of the lists once the search is done and nothing is left to show. */
	empty: ReactNode;
	/** Shown instead of the lists when the search failed before any row arrived. */
	failed: ReactNode;
	/** Under the status line: what the sources' own settings leave out. */
	note?: ReactNode;
	/** The run these results belong to (`startedAt`): their view is kept under it. */
	runId: number;
	/** A run kept from an earlier visit: it opens on its page, open row, scroll and focus, without entrance motion. */
	resumed: boolean;
};

type KeyedHit = { hit: SearchHit; key: string };

/** Rows per page: episodes come in dozens, batches in a handful. */
const PAGE_SIZE = { singles: 20, batches: 6 } as const;

type GroupKind = keyof typeof PAGE_SIZE;

/** The sign of an episode, or a chapter. */
const SINGLE: Record<Mode, { icon: Icon; mark: string }> = { anime: { icon: FilmStripIcon, mark: "話" }, manga: { icon: BookOpenTextIcon, mark: "章" } };

/**
 * A group arriving mid-search opens from nothing, so the group below slides down instead of jumping
 * (the whole season often answers after the episodes). One that a filter empties closes the same way.
 */
function Unfold({ still, children }: { still: boolean; children: ReactNode }): ReactNode {
	return (
		<FoldBox still={still} leave={FOLD} transition={FOLD} className="overflow-clip pt-6 [overflow-clip-margin:12px]">
			{children}
		</FoldBox>
	);
}

/** The result keys, said once above the lists. Hidden on narrow windows, where a keyboard is less likely. */
function KeysHint(): ReactNode {
	// Hooks
	const t = useT();

	return (
		<p className="hidden items-center gap-1.5 text-[12px] text-muted-foreground md:flex">
			<Key>J</Key>
			<Key>K</Key>
			<span className="mr-2">{t("search.keys.move")}</span>
			<Key>↵</Key>
			<span className="mr-2">{t("search.keys.open")}</span>
			<Key>G</Key>
			<span>{t("search.keys.get")}</span>
		</p>
	);
}

type ReleaseGroupProps = {
	/** Shown at once, as it was left. */
	still: boolean;
	/** Rows are still coming in, or going back to where they were: they take their room at once. */
	growing: boolean;
	kind: GroupKind;
	title: string;
	icon: Icon;
	mark: string;
	caption: string;
	rows: ReadonlyArray<KeyedHit>;
	page: number;
	onPage: (page: number) => void;
	renderRow: (row: KeyedHit) => ReactNode;
};

/** One titled group (RC-11): a Mincho heading with its kanji, a caption, one page of rows in a card, and its count, with pager buttons past one page. */
function ReleaseGroup({ still, growing, kind, title, icon, mark, caption, rows, page, onPage, renderRow }: ReleaseGroupProps): ReactNode {
	// Refs
	const sectionRef = useRef<HTMLElement>(null);

	// State
	/** Which way the last turn went: the new page slides in from that side. 0 before any turn. */
	const [direction, setDirection] = useState<number>(0);

	// Hooks
	const reduced = Boolean(useReducedMotion());

	// Constants
	const size = PAGE_SIZE[kind];
	const pages = Math.max(1, Math.ceil(rows.length / size));
	const current = Math.min(page, pages - 1);
	const shown = rows.slice(current * size, current * size + size);

	// Functions
	function turn(next: number): void {
		setDirection(Math.sign(next - current));
		onPage(next);
		// Back to the group's top when the reader is below it; no jump when it is already in view.
		const top = sectionRef.current?.getBoundingClientRect().top ?? 0;
		if (top < 0) sectionRef.current?.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
	}

	return (
		<m.section
			ref={sectionRef}
			initial={reduced || still ? false : { opacity: 0, y: 8 }}
			animate={{ opacity: 1, y: 0 }}
			transition={{ duration: 0.35, ease: MOTION_EASE_SMOOTH }}
			className="flex scroll-mt-6 flex-col gap-2.5"
		>
			<div className="flex items-center justify-between gap-4">
				<SectionTitle as="h3" icon={icon} mark={mark}>
					{title}
				</SectionTitle>
				<p className="text-[12.5px] text-muted-foreground">{caption}</p>
			</div>
			<div className="rounded-[24px] border border-border/60 bg-card/70 px-4 py-1 shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:bg-card/55">
				{/* A page turn slides the old page out and the new one in from the side it was turned to, its rows one after another.
				    Within a page, a row that streams in fades in at once and the rest slide to their place. */}
				<GlideHeight free={growing}>
					<AnimatePresence mode="wait" custom={direction}>
						<m.ul
							key={current}
							custom={direction}
							variants={PAGE_VARIANTS}
							initial={reduced || still ? false : "hidden"}
							animate="shown"
							exit={reduced ? undefined : "gone"}
							className="relative flex flex-col"
						>
							<AnimatePresence initial={false} mode="popLayout">
								{shown.map(renderRow)}
							</AnimatePresence>
						</m.ul>
					</AnimatePresence>
				</GlideHeight>
				<Pager page={current} pages={pages} total={rows.length} size={size} label={title} onPage={turn} />
			</div>
		</m.section>
	);
}

/** What takes the place of the lists when there is no row to show. */
function insteadOf(phase: SearchPhase, failed: ReactNode, empty: ReactNode): ReactNode {
	if (phase === "error") return failed;
	return phase === "done" ? empty : null;
}

/**
 * The releases, grouped (RC-11) and paged: the whole season (or volumes) in one first, then episode by episode (or chapter by chapter).
 *
 * Why rows are never remounted: results stream in. A list keyed by its contents threw every row away on each update, closed the open one and
 * jumped. Rows keep their keys; new ones fade in and the rest slide to their place.
 * Keys (F36): J / K move between the rows on screen, Enter or Space opens one, G gets it, Esc closes it. `/` goes to the search box.
 * Trap: give it a `key` per search run, so a new search starts on page one with nothing open.
 *
 * @example
 * ```tsx
 * <SearchResults key={startedAt} mode="anime" phase={phase} items={items} sort="seeders" query="frieren" empty={<NothingFound … />} … />
 * ```
 */
export default function SearchResults(props: SearchResultsProps): ReactNode {
	// Props
	const {
		mode,
		phase,
		items,
		sort,
		sourceFilter,
		sourceNames,
		libraryKeys,
		libraryFirst,
		error,
		getPhases,
		getErrors,
		getNotes,
		onGet,
		parsedByKey,
		query,
		also,
		empty,
		failed,
		note,
		runId,
		resumed,
	} = props;

	// Refs
	const listRef = useRef<HTMLDivElement>(null);

	// Hooks
	const t = useT();
	const reduced = Boolean(useReducedMotion());
	const signsByKey = useSigns(items, mode, `search:${String(runId)}`);

	// State
	// Read once: how this run was left, when it is being shown again.
	const [left] = useState(() => (resumed ? readView(mode, runId) : null));
	const [expandedKey, setExpandedKey] = useState<string | null>(left?.expandedKey ?? null);
	// Pages follow the view: another sort or other sources start over on page one.
	const view = `${sort}|${sourceFilter.join(",")}`;
	const [pages, setPages] = useState<GroupPages>(left?.pages ?? { view, singles: 0, batches: 0 });
	const page = pages.view === view ? pages : { view, singles: 0, batches: 0 };

	// Memoized Constants
	const keyed = useMemo<Array<KeyedHit>>(
		(): Array<KeyedHit> => items.map((hit, index) => ({ hit, key: hitKey(hit, index) })).filter(({ hit }) => hitMatchesSources(hit, sourceFilter)),
		[items, sourceFilter],
	);
	const sorted = useMemo<Array<KeyedHit>>(
		(): Array<KeyedHit> =>
			[...keyed].sort((a, b) =>
				compareHits(
					a.hit,
					b.hit,
					sort,
					libraryFirst,
					hitInLibrary(a.hit, parsedByKey[a.key], libraryKeys),
					hitInLibrary(b.hit, parsedByKey[b.key], libraryKeys),
				),
			),
		[keyed, sort, libraryFirst, libraryKeys, parsedByKey],
	);
	const terms = useMemo(
		() =>
			[...new Set([query, ...also].join(" ").toLowerCase().split(/\s+/))]
				.filter((word) => word.length >= 2)
				// The first that fits is marked, so "s02e06" goes before "s02".
				.sort((a, b) => b.length - a.length),
		[query, also],
	);

	// Constants
	// A row waits for its parse (milliseconds) so it lands in its group once, instead of moving there later.
	const placed = sorted.filter(({ key }) => parsedByKey[key] !== undefined);
	const batches = placed.filter(({ key }) => parsedByKey[key]?.isBatch === true);
	const singles = placed.filter(({ key }) => parsedByKey[key]?.isBatch !== true);
	const unit = mode === "anime" ? "anime" : "manga";
	const still = left !== null;
	const instead = keyed.length === 0 ? insteadOf(phase, failed, empty) : null;

	// Memoized Functions
	const onKey = useEffectEvent((event: KeyboardEvent): void => {
		if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
		if (event.target instanceof Element && event.target.closest("[role='dialog']")) return;
		const buttons = [...(listRef.current?.querySelectorAll<HTMLButtonElement>("[data-row-open]") ?? [])];
		if (buttons.length === 0) return;
		const active = document.activeElement;
		const index = buttons.findIndex((button) => button.closest("li")?.contains(active) === true);
		const key = event.key.toLowerCase();
		if (key === "j" || key === "k") {
			event.preventDefault();
			const step = key === "j" ? 1 : -1;
			// With no row in focus, J starts at the top and K at the bottom.
			const next = index < 0 ? (step === 1 ? 0 : buttons.length - 1) : Math.min(buttons.length - 1, Math.max(0, index + step));
			const button = buttons[next];
			button?.focus({ preventScroll: true });
			button?.closest("li")?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
			return;
		}
		const rowKey = buttons[index]?.closest<HTMLElement>("[data-row-key]")?.dataset.rowKey;
		const row = placed.find((entry) => entry.key === rowKey);
		if (!row) return;
		if (key === "g") {
			event.preventDefault();
			const phase = getPhases[row.key] ?? "idle";
			if (phase === "idle" || phase === "error") onGet(row.hit, row.key);
		}
		if (event.key === "Escape" && expandedKey === row.key) {
			event.preventDefault();
			setExpandedKey(null);
		}
	});

	const restoreAndTrack = useEffectEvent((): (() => void) => {
		const main = document.getElementById("enten-main");
		function track(): void {
			if (main) patchView(mode, runId, { scrollTop: main.scrollTop });
		}
		// Two frames: after the page transition has reset the scroll and the rows have their size.
		let frame = requestAnimationFrame(() => {
			frame = requestAnimationFrame(() => {
				if (main && left) {
					main.scrollTo({ top: left.scrollTop, behavior: "instant" });
					const button = left.focusKey
						? listRef.current?.querySelector<HTMLButtonElement>(`[data-row-key="${CSS.escape(left.focusKey)}"] [data-row-open]`)
						: null;
					button?.focus({ preventScroll: true });
				}
				main?.addEventListener("scroll", track, { passive: true });
			});
		});
		return (): void => {
			cancelAnimationFrame(frame);
			main?.removeEventListener("scroll", track);
		};
	});

	// Effects
	useEffect(() => {
		window.addEventListener("keydown", onKey);
		return (): void => window.removeEventListener("keydown", onKey);
	}, []);

	useEffect(() => restoreAndTrack(), []);

	useEffect(() => {
		patchView(mode, runId, { expandedKey, pages });
	}, [mode, runId, expandedKey, pages]);

	// Functions
	function statusText(): string | null {
		switch (phase) {
			case "searching":
				return t("search.status.searching");
			case "partial":
				return t("search.status.partial");
			case "done":
				return t("search.status.done", { count: keyed.length });
			case "error":
				return error ?? t("search.status.error");
			default:
				return null;
		}
	}

	function turn(kind: GroupKind, next: number): void {
		setPages({ ...page, [kind]: next });
		setExpandedKey(null);
	}

	function renderRow({ hit, key }: KeyedHit): ReactNode {
		return (
			<SearchResultRow
				key={key}
				hit={hit}
				mode={mode}
				terms={terms}
				sourceNames={sourceNames}
				sourceFilter={sourceFilter}
				rowKey={key}
				expanded={expandedKey === key}
				onFocusRow={(): void => patchView(mode, runId, { focusKey: key })}
				parsed={parsedByKey[key] ?? null}
				getPhase={getPhases[key] ?? "idle"}
				getError={getErrors[key] ?? null}
				getNote={getNotes[key] ?? null}
				inLibrary={hitInLibrary(hit, parsedByKey[key], libraryKeys)}
				signs={signsByKey[key] ?? null}
				onToggle={(): void => setExpandedKey((prev) => (prev === key ? null : key))}
				onGet={(): void => onGet(hit, key)}
			/>
		);
	}

	if (phase === "idle") return null;

	return (
		<div ref={listRef} className="flex flex-col">
			<div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
				<p role="status" className={phase === "error" ? "text-[13px] text-destructive" : "text-[13px] text-muted-foreground"}>
					{statusText()}
				</p>
				{placed.length > 0 && <KeysHint />}
			</div>
			<GlideHeight>{note}</GlideHeight>
			{instead !== null ? (
				<m.div
					initial={reduced ? false : { opacity: 0, y: 8 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ duration: 0.35, ease: MOTION_EASE_SMOOTH }}
					className="pt-6"
				>
					{instead}
				</m.div>
			) : (
				<AnimatePresence>
					{batches.length > 0 && (
						<Unfold key="batches" still={still}>
							<ReleaseGroup
								still={still}
								growing={phase !== "done" || still}
								kind="batches"
								icon={StackIcon}
								title={t(`search.group.whole.${unit}`)}
								mark="一括"
								caption={t("search.group.batches", { count: batches.length })}
								rows={batches}
								page={page.batches}
								onPage={(next): void => turn("batches", next)}
								renderRow={renderRow}
							/>
						</Unfold>
					)}
					{singles.length > 0 && (
						<Unfold key="singles" still={still}>
							<ReleaseGroup
								still={still}
								growing={phase !== "done" || still}
								kind="singles"
								icon={SINGLE[mode].icon}
								title={t(`search.group.single.${unit}`)}
								mark={SINGLE[mode].mark}
								caption={t(`search.group.order.${sort}`)}
								rows={singles}
								page={page.singles}
								onPage={(next): void => turn("singles", next)}
								renderRow={renderRow}
							/>
						</Unfold>
					)}
				</AnimatePresence>
			)}
		</div>
	);
}
