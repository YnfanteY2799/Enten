import { compareHits, hitInLibrary, hitKey, hitMatchesSources, type GetPhase, type SearchPhase, type SearchSort } from "../utils/index.ts";
import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { patchView, readView, type GroupPages } from "../utils/searchMemory.ts";
import { cn, isTypingTarget } from "@/utils/functions/helpers.ts";
import { FOLD, PAGE_VARIANTS } from "../utils/motion.ts";
import SearchResultRow from "./SearchResultRow.tsx";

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
	/** Shown instead of the lists once the search is done and nothing is left to show. */
	empty: ReactNode;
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

/** Page numbers around the current one, with gaps: 1 … 4 5 6 … 12. Zero-based in, one-based out. */
function pageNumbers(page: number, pages: number): Array<number | "gap"> {
	if (pages <= 7) return Array.from({ length: pages }, (_, index) => index + 1);
	const shown = [...new Set([1, pages, page, page + 1, page + 2])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
	const out: Array<number | "gap"> = [];
	for (const n of shown) {
		const last = out[out.length - 1];
		if (typeof last === "number" && n - last > 1) out.push("gap");
		out.push(n);
	}
	return out;
}

type PagerProps = { page: number; pages: number; total: number; size: number; label: string; onPage: (page: number) => void };

function Pager({ page, pages, total, size, label, onPage }: PagerProps): ReactNode {
	// Hooks
	const t = useT();
	const { intl } = useIntl();
	const pillId = useId();
	const reduced = Boolean(useReducedMotion());

	// Constants
	// A landmark only when there is somewhere to go.
	const Shell = pages > 1 ? "nav" : "div";
	const from = page * size + 1;
	const to = Math.min(total, from + size - 1);
	const step =
		"grid size-8 place-items-center rounded-full text-[13px] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

	return (
		<Shell aria-label={pages > 1 ? label : undefined} className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 px-1 pt-3 pb-2">
			<m.p
				key={`${from}-${to}`}
				initial={reduced ? false : { opacity: 0, y: 4 }}
				animate={{ opacity: 1, y: 0 }}
				transition={{ duration: 0.25, ease: MOTION_EASE_SMOOTH }}
				className="text-[12.5px] text-muted-foreground tabular-nums"
			>
				{t("search.pager.range", { from: intl.formatNumber(from), to: intl.formatNumber(to), total: intl.formatNumber(total) })}
			</m.p>
			{/* One page: the count alone, so the group still says how many it holds. */}
			{pages > 1 && (
				<div className="flex items-center gap-1">
					<button
						type="button"
						aria-label={t("search.pager.previous")}
						aria-disabled={page === 0}
						onClick={(): void => {
							if (page > 0) onPage(page - 1);
						}}
						className={cn(step, page === 0 ? "cursor-default text-muted-foreground/40" : "text-foreground hover:bg-foreground/6")}
					>
						<CaretLeftIcon aria-hidden weight="bold" className="size-3.5" />
					</button>
					{pageNumbers(page, pages).map((n, index) =>
						n === "gap" ? (
							// biome-ignore lint/suspicious/noArrayIndexKey: a gap has no identity of its own.
							<span key={`gap-${index}`} aria-hidden className="w-5 text-center text-muted-foreground">
								…
							</span>
						) : (
							<button
								key={n}
								type="button"
								aria-current={n - 1 === page ? "page" : undefined}
								aria-label={t("search.pager.page", { n })}
								onClick={(): void => onPage(n - 1)}
								className={cn("relative", step, n - 1 === page ? "font-semibold text-primary-foreground" : "text-foreground hover:bg-foreground/6")}
							>
								{/* One pill that glides to the page you turned to. */}
								{n - 1 === page && (
									<m.span
										aria-hidden
										layoutId={pillId}
										transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 480, damping: 38 }}
										className="absolute inset-0 rounded-full bg-primary"
									/>
								)}
								<span className="relative">{n}</span>
							</button>
						),
					)}
					<button
						type="button"
						aria-label={t("search.pager.next")}
						aria-disabled={page >= pages - 1}
						onClick={(): void => {
							if (page < pages - 1) onPage(page + 1);
						}}
						className={cn(step, page >= pages - 1 ? "cursor-default text-muted-foreground/40" : "text-foreground hover:bg-foreground/6")}
					>
						<CaretRightIcon aria-hidden weight="bold" className="size-3.5" />
					</button>
				</div>
			)}
		</Shell>
	);
}

/**
 * A group arriving mid-search opens from nothing, so the group below slides down instead of jumping
 * (the whole season often answers after the episodes).
 */
function Unfold({ still, children }: { still: boolean; children: ReactNode }): ReactNode {
	const reduced = Boolean(useReducedMotion());
	return (
		<m.div
			initial={reduced || still ? false : { height: 0, opacity: 0 }}
			animate={{ height: "auto", opacity: 1 }}
			transition={reduced ? { duration: 0 } : FOLD}
			className="overflow-clip pt-6 [overflow-clip-margin:12px]"
		>
			{children}
		</m.div>
	);
}

function Key({ children }: { children: ReactNode }): ReactNode {
	return (
		<kbd className="inline-grid min-w-5 place-items-center rounded-[5px] border border-border bg-card px-1 py-px font-sans text-[10.5px] font-medium text-foreground/80">
			{children}
		</kbd>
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
	kind: GroupKind;
	title: string;
	mark: string;
	caption: string;
	rows: ReadonlyArray<KeyedHit>;
	page: number;
	onPage: (page: number) => void;
	renderRow: (row: KeyedHit) => ReactNode;
};

/** One titled group (RC-11): a Mincho heading with its kanji, a caption, one page of rows in a card, and its count, with pager buttons past one page. */
function ReleaseGroup({ still, kind, title, mark, caption, rows, page, onPage, renderRow }: ReleaseGroupProps): ReactNode {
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
			<div className="flex items-baseline justify-between gap-4">
				<h3 className="flex items-baseline gap-2 font-heading text-[24px] font-semibold text-foreground">
					{title}
					<span aria-hidden className="font-heading text-[12px] font-normal tracking-[0.2em] text-primary">
						{mark}
					</span>
				</h3>
				<p className="text-[12.5px] text-muted-foreground">{caption}</p>
			</div>
			<div className="rounded-[24px] border border-border/60 bg-card/70 px-4 py-1 shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:bg-card/55">
				{/* A page turn slides the old page out and the new one in from the side it was turned to, its rows one after another.
				    Within a page, a row that streams in fades in at once and the rest slide to their place. */}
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
				<Pager page={current} pages={pages} total={rows.length} size={size} label={title} onPage={turn} />
			</div>
		</m.section>
	);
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
		empty,
		note,
		runId,
		resumed,
	} = props;

	// Refs
	const listRef = useRef<HTMLDivElement>(null);

	// Hooks
	const t = useT();
	const reduced = Boolean(useReducedMotion());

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
			query
				.toLowerCase()
				.split(/\s+/)
				.filter((word) => word.length >= 2),
		[query],
	);

	// Constants
	// A row waits for its parse (milliseconds) so it lands in its group once, instead of moving there later.
	const placed = sorted.filter(({ key }) => parsedByKey[key] !== undefined);
	const batches = placed.filter(({ key }) => parsedByKey[key]?.isBatch === true);
	const singles = placed.filter(({ key }) => parsedByKey[key]?.isBatch !== true);
	const unit = mode === "anime" ? "anime" : "manga";
	const still = left !== null;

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
				rowKey={key}
				expanded={expandedKey === key}
				onFocusRow={(): void => patchView(mode, runId, { focusKey: key })}
				parsed={parsedByKey[key] ?? null}
				getPhase={getPhases[key] ?? "idle"}
				getError={getErrors[key] ?? null}
				getNote={getNotes[key] ?? null}
				inLibrary={hitInLibrary(hit, parsedByKey[key], libraryKeys)}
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
			{note}
			{phase === "done" && keyed.length === 0 ? (
				<m.div
					initial={reduced ? false : { opacity: 0, y: 8 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ duration: 0.35, ease: MOTION_EASE_SMOOTH }}
					className="pt-6"
				>
					{empty}
				</m.div>
			) : (
				<>
					{batches.length > 0 && (
						<Unfold key="batches" still={still}>
							<ReleaseGroup
								still={still}
								kind="batches"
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
								kind="singles"
								title={t(`search.group.single.${unit}`)}
								mark={mode === "anime" ? "話" : "章"}
								caption={t(`search.group.order.${sort}`)}
								rows={singles}
								page={page.singles}
								onPage={(next): void => turn("singles", next)}
								renderRow={renderRow}
							/>
						</Unfold>
					)}
				</>
			)}
		</div>
	);
}
