import { bytesOf, findUnsorted, GUESSES, guessOf, idOf, sortUnsorted, type Guess, type UnsortedGroup, type UnsortedOrder } from "./utils/unsorted.ts";
import { ArrowsClockwiseIcon, ArrowsLeftRightIcon, BooksIcon } from "@phosphor-icons/react";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { useCallback, useDeferredValue, useMemo, useRef, useState, type ReactNode } from "react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { cn, formatSizeBytes, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import RefreshIcon from "@/components/ui/dither/RefreshIcon.tsx";
import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import { libraryUnsortedOptions } from "@/api/Library/index.ts";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import OneSeriesDialog from "./parts/unsorted/OneSeriesDialog.tsx";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import useLibraryScan from "./utils/useLibraryScan.ts";
import UnsortedHero from "./parts/unsorted/UnsortedHero.tsx";
import LeftOut from "./parts/unsorted/LeftOut.tsx";
import UnsortedBar from "./parts/unsorted/UnsortedBar.tsx";
import UnsortedRow from "./parts/unsorted/UnsortedRow.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import useUnsorted from "./utils/useUnsorted.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import OfflineLine from "./parts/OfflineLine.tsx";
import { useQuery } from "@tanstack/react-query";
import FindField from "./parts/FindField.tsx";
import { AnimatePresence } from "motion/react";
import { Link } from "react-router";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

const PILL = "h-10 shrink-0 rounded-full border border-border px-4 text-[13.5px]";
const FACES = ["(＾▽＾)／", "ヽ(・∀・)ﾉ", "( ˘▽˘)っ旦"];
/** With fewer names than this there is nothing to look for or to put in order. */
const MANY = 6;

type DeskProps = { mode: Mode; onMode: (mode: Mode) => void };

/** Everything of one mode. It starts over with the other one: ticks and open rows are of its own files. */
function Desk({ mode, onMode }: DeskProps): ReactNode {
	// Refs
	const headingRef = useRef<HTMLHeadingElement>(null);

	// State
	const [ticked, setTicked] = useState<ReadonlySet<number>>(new Set());
	const [opened, setOpened] = useState<number | null>(null);
	const [asking, setAsking] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const [params, patchParams] = useUrlParams();
	const { scan, scanning, offline } = useLibraryScan(mode);
	const { groups, busy, pending, error, retry, assign, leftOut, leave, putBack } = useUnsorted(mode);
	const other: Mode = mode === "anime" ? "manga" : "anime";
	const { data: elsewhere } = useQuery({ ...libraryUnsortedOptions(other), enabled: isTauriRuntime() });

	// Constants
	const query = params.get("q") ?? "";
	const wanted = useDeferredValue(query);
	const order: UnsortedOrder = params.get("sort") === "files" ? "files" : "name";
	const there = elsewhere?.length ?? 0;
	// The last one of its kind may have got its series: then the list is whole again, and not empty.
	const asked = GUESSES.find((guess) => guess === params.get("show")) ?? null;
	const show = asked !== null && groups.some((group) => guessOf(group) === asked) ? asked : null;

	// Memoized Constants
	const listed = useMemo(
		() =>
			sortUnsorted(
				findUnsorted(
					groups.filter((group) => show === null || guessOf(group) === show),
					wanted,
				),
				order,
			),
		[groups, show, wanted, order],
	);
	// Only what is in sight: nothing a filter hides is ever changed.
	const chosen = useMemo(() => listed.filter((group) => ticked.has(idOf(group))), [listed, ticked]);

	// Memoized Functions
	const tick = useCallback((group: UnsortedGroup): void => {
		setTicked((now) => {
			const next = new Set(now);
			if (!next.delete(idOf(group))) next.add(idOf(group));
			return next;
		});
	}, []);
	const open = useCallback((group: UnsortedGroup): void => setOpened((now) => (now === idOf(group) ? null : idOf(group))), []);
	const untick = useCallback((): void => setTicked(new Set()), []);
	const stepOn = useCallback((): void => {
		// The row that was pressed goes away, and the focus would go with it: the next one gets it.
		const row = document.activeElement?.closest("[data-unsorted]");
		const near = row?.nextElementSibling ?? row?.previousElementSibling;
		const next = near?.querySelector<HTMLElement>("[data-take], [data-other]") ?? headingRef.current;
		if (row) next?.focus({ preventScroll: !near });
	}, []);
	const pick = useCallback(
		(group: UnsortedGroup, series: SeriesCard): void => {
			stepOn();
			void assign([{ group, series }]);
		},
		[assign, stepOn],
	);
	const leaveOne = useCallback(
		(group: UnsortedGroup): void => {
			stepOn();
			void leave([group]);
		},
		[leave, stepOn],
	);

	// Functions
	function checkLikely(): void {
		patchParams({ show: "likely", q: null });
		setTicked(new Set(groups.filter((group) => guessOf(group) === "likely").map(idOf)));
		headingRef.current?.scrollIntoView({ block: "center" });
	}

	function takeAll(): void {
		untick();
		void assign(chosen.flatMap((group) => (group.candidates[0] ? [{ group, series: group.candidates[0].series }] : [])));
	}

	function leaveAll(): void {
		untick();
		void leave(chosen);
	}

	function giveAll(series: SeriesCard): void {
		setAsking(false);
		untick();
		void assign(chosen.map((group) => ({ group, series })));
	}

	function renderElsewhere(): ReactNode {
		return (
			<Button type="button" size="lg" variant="ghost" data-other-mode onClick={(): void => onMode(other)} className={PILL}>
				<ArrowsLeftRightIcon weight="bold" />
				{t("library.unsorted.elsewhere", { mode: other, count: there })}
			</Button>
		);
	}

	function renderList(): ReactNode {
		if (error)
			return (
				<div className="flex flex-col items-start gap-3">
					<FormError>{`${t("library.failed")} ${ipcMessage(error, "")}`}</FormError>
					<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]" onClick={retry}>
						{t("library.retry")}
					</Button>
				</div>
			);
		if (pending)
			return (
				<div role="status" aria-label={t("library.unsorted.loading")} className="flex flex-col gap-4">
					<DitherCard className="aspect-auto h-86 rounded-3xl" />
					{[1, 2, 3, 4].map((index) => (
						<DitherCard key={index} index={index} className="aspect-auto h-20 rounded-[16px]" />
					))}
				</div>
			);
		if (groups.length === 0)
			return (
				<KaomojiEmpty
					faces={FACES}
					kind={`unsorted-${mode}`}
					line={t("library.unsorted.empty")}
					hint={t("library.unsorted.empty.hint", { mode })}
					action={
						<Link
							to="/Library"
							className={cn(
								FOCUS_RING,
								"inline-flex h-10 items-center gap-2 rounded-full border border-border px-5 text-[13.5px] font-medium transition-colors hover:bg-foreground/5",
							)}
						>
							<BooksIcon aria-hidden weight="bold" className="size-3.5" />
							{t("library.unsorted.toLibrary")}
						</Link>
					}
				/>
			);
		return (
			<>
				<UnsortedHero
					shown={show}
					groups={groups}
					onCheck={checkLikely}
					onShow={(guess: Guess): void => patchParams({ show: guess === show ? null : guess }, { push: true })}
				/>
				<div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-3">
					<h2 ref={headingRef} tabIndex={-1} className="mr-auto flex items-baseline gap-2.5 text-[17px] font-semibold outline-none">
						{show === null ? t("library.unsorted.all") : t(`library.unsorted.guess.${show}`)}
						<span className="text-[13.5px] font-normal text-muted-foreground tabular-nums">
							{listed.length} · {formatSizeBytes(bytesOf(listed))}
						</span>
						{show !== null && (
							<button
								type="button"
								data-show-all
								onClick={(): void => patchParams({ show: null }, { push: true })}
								className={cn(
									FOCUS_RING,
									"rounded-sm text-[13.5px] font-medium underline decoration-foreground/40 underline-offset-4 hover:decoration-primary",
								)}
							>
								{t("library.unsorted.showAll")}
							</button>
						)}
					</h2>
					{(groups.length >= MANY || query !== "") && (
						<>
							<FindField
								value={query}
								label={t("library.unsorted.find")}
								className="h-10 w-72 max-md:w-full"
								onChange={(next): void => patchParams({ q: next === "" ? null : next })}
							/>
							<Segmented
								size="sm"
								value={order}
								aria-label={t("library.unsorted.sort")}
								onValueChange={(next): void => patchParams({ sort: next === "name" ? null : next })}
								options={[
									{ value: "name", label: t("library.unsorted.sort.name") },
									{ value: "files", label: t("library.unsorted.sort.files") },
								]}
							/>
						</>
					)}
				</div>
				{listed.length > 0 ? (
					<ul aria-label={t("library.unsorted.all")} className="m-0 mt-2 list-none p-0">
						<AnimatePresence initial={false}>
							{listed.map((group) => {
								const id = idOf(group);
								return (
									<UnsortedRow
										key={id}
										mode={mode}
										group={group}
										onTick={tick}
										onOpen={open}
										onPick={pick}
										onLeave={leaveOne}
										busy={busy.has(id)}
										open={opened === id}
										ticked={ticked.has(id)}
									/>
								);
							})}
						</AnimatePresence>
					</ul>
				) : (
					<p role="status" className="py-10 text-center text-[14px] text-muted-foreground">
						{t("library.unsorted.notFound", { query: query.trim() })}
					</p>
				)}
				<AnimatePresence>
					{chosen.length > 0 && (
						<UnsortedBar
							onStop={untick}
							onTake={takeAll}
							onLeave={leaveAll}
							shown={listed.length}
							busy={busy.size > 0}
							count={chosen.length}
							all={chosen.length === listed.length}
							onOne={(): void => setAsking(true)}
							guessed={chosen.filter((group) => guessOf(group) !== "none").length}
							onAll={(): void => (chosen.length === listed.length ? untick() : setTicked(new Set(listed.map(idOf))))}
						/>
					)}
				</AnimatePresence>
				<OneSeriesDialog mode={mode} groups={chosen} open={asking} onOpenChange={setAsking} onPick={giveAll} />
			</>
		);
	}

	return (
		<PageShell>
			<PageShell.Item>
				<PageHeader mark="未整理" className="flex-wrap gap-y-4" title={t("nav.library.unsorted")} eyebrow={t("library.unsorted.eyebrow", { mode })}>
					<div className="flex flex-wrap gap-2">
						{there > 0 && renderElsewhere()}
						<Button type="button" size="lg" variant="ghost" onClick={scan} disabled={scanning} className={PILL}>
							<RefreshIcon icon={ArrowsClockwiseIcon} busy={scanning} className="size-4" />
							{t(scanning ? "library.scan.busy" : "library.scan.now")}
						</Button>
					</div>
				</PageHeader>
			</PageShell.Item>
			<PageShell.Item>
				{offline && <OfflineLine mode={mode} />}
				{renderList()}
				{!pending && !error && <LeftOut groups={leftOut} onBack={(back): void => void putBack(back)} />}
			</PageShell.Item>
		</PageShell>
	);
}

/**
 * *Unsorted* (`/Library/Unsorted`): the files of the current mode that Enten could not give a series, by the name they go by. One press agrees with what it
 * suggests; a row opens to its files and to a search. Several names can be ticked and settled together. A pick is remembered, so the next file with that
 * name goes to the right series by itself. What is *Not a series* is folded at the foot, and is not asked about again.
 *
 * `?show=` is `likely`, `maybe` or `none`, `?q=` the search and `?sort=files` puts the names with the most files first.
 *
 * @example
 * ```tsx
 * <Route path="/Library/Unsorted" element={<UnsortedPage />} />
 * ```
 */
export default function UnsortedPage(): ReactNode {
	// Hooks
	const { mode, setMode } = useLayout();
	const [, patchParams] = useUrlParams();
	useAmbientFocus(null, "calm");

	// Functions
	function turn(next: Mode): void {
		patchParams({ show: null, q: null, sort: null });
		setMode(next);
	}

	return <Desk key={mode} mode={mode} onMode={turn} />;
}
