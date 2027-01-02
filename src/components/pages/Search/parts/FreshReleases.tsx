import { freshReleasesOptions, narrowedFilters, type SearchFilters, type SearchHit } from "@/api/Search/index.ts";
import { hitInLibrary, hitKey, type GetPhase } from "../utils/index.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { cn, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { SparkleIcon } from "@phosphor-icons/react";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import useParsedTitles from "../utils/useParsedTitles.ts";
import useSigns from "../utils/useSigns.ts";
import { PAGE_VARIANTS } from "../utils/motion.ts";
import SearchResultRow from "./SearchResultRow.tsx";
import PresenceShield from "./PresenceShield.tsx";
import GlideHeight from "./GlideHeight.tsx";

import { useMemo, useRef, useState, type ReactNode } from "react";
import FreshEmpty from "./FreshEmpty.tsx";
import FreshFoot from "./FreshFoot.tsx";
import type { Mode } from "@/types/common.ts";

type FreshReleasesProps = {
	mode: Mode;
	sourceNames: Readonly<Record<string, string>>;
	/** The hero's filters: the sources are asked with them. */
	filters: SearchFilters;
	/** Ids of the sources picked in the hero's filters: only they are asked. Empty = all. */
	sourceFilter: ReadonlyArray<string>;
	/** The sources are known, so the picks are too. Until then nothing is asked: it would go to every source. */
	ready: boolean;
	libraryKeys: ReadonlyArray<string>;
	getPhases: Record<string, GetPhase>;
	getErrors: Record<string, string>;
	getNotes: Record<string, string>;
	/** Get for one row. `key` is the row's own (`fresh:` and its `hitKey`), so it never shares a state with a result row. */
	onGet: (hit: SearchHit, key: string) => void;
};

/** Rows shown at first: the newest few, not a feed. */
const SHOWN = 5;

/** Rows per page once all are shown, as in an episode group. */
const PAGE_SIZE = 20;

/** How the list was left, per mode, for this session: coming back to Search finds it open on the same page. */
const lastView = new Map<Mode, { all: boolean; page: number }>();

/** Keys of these rows, apart from the results' keys. */
function freshKey(hit: SearchHit, index: number): string {
	return `fresh:${hitKey(hit, index)}`;
}

type View = "asking" | "list" | "none-match" | "empty";

function viewOf({ isPending, count, narrowed }: { isPending: boolean; count: number; narrowed: boolean }): View {
	if (isPending) return "asking";
	if (count > 0) return "list";
	return narrowed ? "none-match" : "empty";
}

/** Nothing in the newest pages fits the filters, or the sources picked have nothing new. */
function NoneMatch({ busy, narrowing }: { busy: boolean; narrowing: boolean }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<p
			aria-busy={busy}
			className={cn(
				"rounded-[24px] border border-border/60 bg-card/70 px-5 py-6 text-[14px] text-foreground/80 transition-opacity dark:bg-card/55",
				busy && "opacity-60",
			)}
		>
			{t(narrowing ? "search.fresh.noneMatch" : "search.fresh.nonePicked")}
		</p>
	);
}

type TurningPageProps = {
	page: number;
	/** Which way it was turned. 0: not turned, it opens in place. */
	direction: number;
	children: ReactNode;
};

/** One page of rows. The next one slides in from the side it was turned to. */
function TurningPage({ page, direction, children }: TurningPageProps): ReactNode {
	// Hooks
	const reduced = Boolean(useReducedMotion());

	return (
		<AnimatePresence mode="wait" custom={direction} initial={false}>
			<m.ul
				key={page}
				custom={direction}
				variants={PAGE_VARIANTS}
				initial={reduced ? false : "hidden"}
				animate="shown"
				exit={reduced ? undefined : "gone"}
				className="relative m-0 flex list-none flex-col p-0"
			>
				<AnimatePresence initial={false} mode="popLayout">
					{children}
				</AnimatePresence>
			</m.ul>
		</AnimatePresence>
	);
}

/**
 * *Fresh from your sources* on the open Search page (RC-11): the newest releases your sources list right now, as quiet result rows with
 * Get. It is a search with no words, so each source answers with its own newest page, already merged across sources.
 *
 * Five at first. *Show all* opens the rest under them, twenty to a page with the results' pager; the five stay where they are and the
 * others come in below, so the card grows instead of starting over. *Show only the newest* puts it back. Kept per mode for the session.
 *
 * Why collected and not live: a finished list of five does not need to stream, and it stays cached for five minutes, so coming back to
 * Search does not ask every source again. When nothing came, or the sources failed, it says so with a face (F117). Hidden outside the
 * desktop app.
 *
 * @example
 * ```tsx
 * <FreshReleases mode="anime" sourceNames={names} libraryKeys={keys} getPhases={get.phases} getErrors={get.errors} getNotes={get.notes} onGet={get.start} />
 * ```
 */
export default function FreshReleases({
	mode,
	sourceNames,
	filters,
	sourceFilter,
	ready,
	libraryKeys,
	getPhases,
	getErrors,
	getNotes,
	onGet,
}: FreshReleasesProps): ReactNode {
	// Refs
	const sectionRef = useRef<HTMLElement>(null);

	// State
	const [expandedKey, setExpandedKey] = useState<string | null>(null);
	const [all, setAll] = useState<boolean>(() => lastView.get(mode)?.all ?? false);
	const [page, setPage] = useState<number>(() => lastView.get(mode)?.page ?? 0);
	/** Which way the last turn went: the new page slides in from that side. */
	const [direction, setDirection] = useState<number>(0);

	// Hooks
	const t = useT();
	const reduced = Boolean(useReducedMotion());
	// Other filters keep the last rows up, dimmed, until the sources answer again, so the section does not collapse at every chip.
	const { data, isPending, isError, isFetching, isPlaceholderData, dataUpdatedAt, refetch } = useQuery({
		...freshReleasesOptions(mode, sourceFilter.length > 0 ? { ...filters, onlySources: sourceFilter } : filters),
		enabled: isTauriRuntime() && ready,
		placeholderData: keepPreviousData,
	});

	// Constants
	const newest = useMemo(() => [...(data ?? [])].sort((a, b) => (b.publishedUnix ?? 0) - (a.publishedUnix ?? 0)), [data]);
	const picked = sourceFilter.length > 0;
	const narrowing = Object.keys(narrowedFilters(filters)).length > 0;
	const pages = Math.max(1, Math.ceil(newest.length / PAGE_SIZE));
	const current = all ? Math.min(page, pages - 1) : 0;
	const from = all ? current * PAGE_SIZE : 0;
	const shown = newest.slice(from, from + (all ? PAGE_SIZE : SHOWN)).map((hit, at) => ({ hit, index: from + at }));
	// Parsed by their place in the whole list, so a row keeps its parse from one page to the next. Memoized: the hook parses again on
	// every new array.
	const parsing = useMemo(() => (all ? newest : newest.slice(0, SHOWN)), [all, newest]);
	const parsedByKey = useParsedTitles(parsing, mode);
	const signsByKey = useSigns(parsing, mode, `fresh:${String(dataUpdatedAt)}`);
	const view = viewOf({ isPending, count: newest.length, narrowed: (picked || narrowing) && !isError });

	// Functions
	function keep(nextAll: boolean, nextPage: number): void {
		lastView.set(mode, { all: nextAll, page: nextPage });
		setAll(nextAll);
		setPage(nextPage);
	}

	/** Back to the section's top when the reader is below it; no jump when it is in view. */
	function keepInView(): void {
		const top = sectionRef.current?.getBoundingClientRect().top ?? 0;
		if (top < 0) sectionRef.current?.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
	}

	function turn(next: number): void {
		setDirection(Math.sign(next - current));
		keep(true, next);
		keepInView();
	}

	function showAll(): void {
		setDirection(0);
		keep(true, 0);
	}

	function showNewest(): void {
		setDirection(current > 0 ? -1 : 0);
		keep(false, 0);
		keepInView();
	}

	if (!isTauriRuntime()) return null;

	return (
		<section ref={sectionRef} aria-labelledby="fresh-releases" className="flex scroll-mt-6 flex-col gap-2.5">
			<div className="flex items-center justify-between gap-4">
				<SectionTitle id="fresh-releases" icon={SparkleIcon} mark="新着">
					{t("search.fresh.title")}
				</SectionTitle>
				<p className="text-[12.5px] text-muted-foreground">{t("search.fresh.caption")}</p>
			</div>
			<GlideHeight>
				{/* The list fades before what takes its place; the lines and the face leave at once. */}
				<AnimatePresence mode="wait" initial={false}>
					{view === "asking" && (
						<p key="asking" role="status" className="text-[13.5px] text-muted-foreground">
							{t("search.fresh.asking")}
						</p>
					)}
					{view === "none-match" && <NoneMatch key="none-match" busy={isPlaceholderData} narrowing={narrowing} />}
					{view === "empty" && <FreshEmpty key="empty" mode={mode} failed={isError} busy={isFetching} onRetry={(): void => void refetch()} />}
					{view === "list" && (
						<m.div key="list" initial={false} animate={{ opacity: 1 }} exit={reduced ? undefined : { opacity: 0 }} transition={{ duration: 0.16 }}>
							{/* Shielded: the card's own height must not fold as it leaves. */}
							<PresenceShield>
								<div
									aria-busy={isPlaceholderData}
									className={cn(
										"rounded-[24px] border border-border/60 bg-card/70 px-4 py-1 shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition-opacity dark:bg-card/55",
										isPlaceholderData && "opacity-60",
									)}
								>
									<GlideHeight className="[overflow-clip-margin:8px]">
										{/* The first page keeps the five's place: opening all lets the rest in under them, and a turn slides the page aside. */}
										<TurningPage page={current} direction={direction}>
											{shown.map(({ hit, index }) => {
												const parsed = parsedByKey[hitKey(hit, index)] ?? null;
												const key = freshKey(hit, index);
												return (
													<SearchResultRow
														key={key}
														hit={hit}
														mode={mode}
														terms={[]}
														sourceNames={sourceNames}
														sourceFilter={sourceFilter}
														expanded={expandedKey === key}
														parsed={parsed}
														getPhase={getPhases[key] ?? "idle"}
														getError={getErrors[key] ?? null}
														getNote={getNotes[key] ?? null}
														inLibrary={hitInLibrary(hit, parsed, libraryKeys)}
														signs={signsByKey[hitKey(hit, index)] ?? null}
														onToggle={(): void => setExpandedKey((prev) => (prev === key ? null : key))}
														onGet={(): void => onGet(hit, key)}
													/>
												);
											})}
										</TurningPage>
									</GlideHeight>
									<GlideHeight>
										<FreshFoot
											all={all}
											page={current}
											pages={pages}
											size={PAGE_SIZE}
											newest={SHOWN}
											total={newest.length}
											onPage={turn}
											onAll={showAll}
											onNewest={showNewest}
										/>
									</GlideHeight>
								</div>
							</PresenceShield>
						</m.div>
					)}
				</AnimatePresence>
			</GlideHeight>
		</section>
	);
}
