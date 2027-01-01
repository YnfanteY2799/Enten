import { checkedWhen, type SearchAsks, type SourcesSummary } from "../utils/index.ts";
import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";
import { InkTextWash } from "@/components/ui/cards/ink/index.tsx";
import useSkyStage from "@/components/ui/dither/useSkyStage.ts";
import InkCard from "@/components/ui/cards/ink/InkCard.tsx";
import { ArrowsClockwiseIcon } from "@phosphor-icons/react";
import { useMemo, useState, type ReactNode } from "react";
import RefreshIcon from "@/components/ui/dither/RefreshIcon.tsx";
import PondSky from "@/components/ui/dither/PondSky.tsx";
import SearchAsksChoice from "./SearchAsksChoice.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { attentionFor, standoutsOf } from "../utils/standouts.ts";
import { cn } from "@/utils/functions/helpers.ts";
import HeroBoard from "./HeroBoard.tsx";
import HeroLead from "./HeroLead.tsx";

import type { Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";
import type { InkSky } from "@/components/ui/cards/ink/utils/types.ts";

type SourcesHeroProps = {
	/** The current mode's sources, in the user's order or not: the chart sorts them. */
	sources: ReadonlyArray<Source>;
	summary: SourcesSummary;
	healthById: Readonly<Record<string, SourceHealthSnapshot>>;
	/** Sources being asked right now, by *Check all* or one by one. */
	checkingIds: ReadonlyArray<string>;
	/** How far a running *Check all* has come; `null` while none runs. */
	progress: { done: number; total: number } | null;
	searchAsks: SearchAsks;
	onCheckAll: () => void;
	onSearchAsksChange: (next: SearchAsks) => void;
	onOpenSource: (id: string) => void;
	onCheckSource: (id: string) => void;
	/** Checks several at once, as one run with progress. */
	onCheckSources: (ids: ReadonlyArray<string>) => void;
	/** Switches sources off (with an Undo), so Search stops waiting for them. */
	onRestSources: (ids: ReadonlyArray<string>, untilItAnswers?: boolean) => void;
	/** Opens the list below on the sources that need a look. */
	onShowTrouble: () => void;
};

type Pill = { tone: "ok" | "slow" | "failing" | "quiet"; text: string };

/** The koi's water: from a little over the surface (the top of the controls), so a back can break it, down to the card's foot. */
const KOI_OVER = 20;

const PAD = "px-6 max-md:px-4";

/**
 * The text on the left, open sky for the sun in the middle, the health chart on the right. Narrower cards drop the sky, then stack;
 * on a wide one both sides grow, so the sky does not become a hole between them.
 * Measured on the card (`@container`), not the window, because the sidebar takes a different share of it.
 */
const COLUMNS =
	"grid items-start gap-x-8 gap-y-7 @min-[46rem]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] @min-[68rem]:grid-cols-[minmax(0,26rem)_minmax(5rem,1fr)_minmax(0,31rem)] @min-[84rem]:grid-cols-[minmax(0,34rem)_minmax(5rem,1fr)_minmax(0,40rem)]";

/** The quiet pill the Downloads hero uses for its own actions. */
const ACTION_PILL =
	"inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-foreground/8 px-4.5 text-[14px] font-medium transition-colors hover:bg-foreground/15 disabled:pointer-events-none disabled:opacity-50";

/** The same pill in the mode's ink, for when nothing has been checked yet and *Check all* is the next step. */
const PRIMARY_PILL =
	"inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-primary px-4.5 text-[14px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:pointer-events-none disabled:opacity-50";

const PILL_DOT: Record<Pill["tone"], string> = { ok: "bg-emerald-600", slow: "bg-amber-500", failing: "bg-red-500", quiet: "bg-foreground/30" };

/** How the sources stand. The phrase is also the way to the ones in trouble: it opens the list on *Needs a look*. */
function StatusPill({ pill, onShowTrouble }: { pill: Pill; onShowTrouble: () => void }): ReactNode {
	// Hooks
	const t = useT();

	return pill.tone === "failing" || pill.tone === "slow" ? (
		<button
			type="button"
			onClick={onShowTrouble}
			title={t("sources.hero.pill.show")}
			className="inline-flex items-center gap-1.5 rounded-md font-medium text-foreground underline decoration-foreground/30 underline-offset-4 hover:decoration-current"
		>
			<span aria-hidden className={cn("size-2 rounded-full", PILL_DOT[pill.tone])} />
			{pill.text}
			<span className="sr-only">{` — ${t("sources.hero.pill.show")}`}</span>
		</button>
	) : (
		<span className="inline-flex items-center gap-1.5 font-medium text-foreground">
			<span aria-hidden className={cn("size-2 rounded-full", PILL_DOT[pill.tone])} />
			{pill.text}
		</span>
	);
}

/** How Search asks the sources: all at once, or in order. */
function HowItAsks({ value, onChange }: { value: SearchAsks; onChange: (next: SearchAsks) => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="min-w-0">
			<p className={cn(SMALL_TEXT_WASH, "mb-2 flex flex-wrap items-baseline gap-x-2 text-[14px]")}>
				<span className="font-semibold text-foreground">{t("sources.status.searchAsks")}</span>
				<span className="text-foreground/80">{t(value === "ordered" ? "sources.hero.asks.ordered" : "sources.hero.asks.all")}</span>
			</p>
			<SearchAsksChoice value={value} onChange={onChange} />
		</div>
	);
}

type CheckAllButtonProps = {
	/** Nothing was checked yet: it is the next step. */
	first: boolean;
	progress: SourcesHeroProps["progress"];
	disabled: boolean;
	onClick: () => void;
};

/** *Check all*, and how far it has come. */
function CheckAllButton({ first, progress, disabled, onClick }: CheckAllButtonProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<button type="button" className={first ? PRIMARY_PILL : ACTION_PILL} disabled={disabled} onClick={onClick}>
			<RefreshIcon icon={ArrowsClockwiseIcon} busy={progress !== null} />
			{progress !== null ? t("sources.hero.checkingProgress", progress) : t("sources.status.checkAll")}
		</button>
	);
}

/**
 * The Sources hero on the koi pond, built like the Search and Downloads ones: a live line on top; the sentence about the sources on the
 * left and their health board on the right (`HeroBoard`, the same size however many sources there are), with the hour's sun between; and in the water at the bottom, how Search asks them and *Check all*.
 * When a source fails or is slow, the sentence names it underneath, with its last error and *Check again* / *Rest it*.
 *
 * Both sides stay about as tall as each other: the standouts go under the sentence while at most one source needs a look, and to the
 * foot of the board when the left side is full. Before the first check *Check all* stands under the sentence that explains it.
 *
 * Trap: nothing here contacts a source on its own. The chart and the line read the checks already stored; only *Check all*, a lane's
 * check button and *Check again* ask (F83).
 *
 * @example
 * ```tsx
 * <SourcesHero sources={sources} summary={summary} healthById={healthById} checkingIds={[]} progress={null} searchAsks="all"
 *   onCheckAll={check} onSearchAsksChange={setSearchAsks} onOpenSource={open} onCheckSource={checkOne} onCheckSources={checkMany}
 *   onRestSources={rest} onShowTrouble={showInList} />
 * ```
 */
export default function SourcesHero(props: SourcesHeroProps): ReactNode {
	const { sources, summary, healthById, checkingIds, progress, searchAsks, onCheckAll, onSearchAsksChange, onOpenSource } = props;
	const { onCheckSource, onCheckSources, onRestSources, onShowTrouble } = props;

	// State
	/** *Check all* was pressed with nothing checked yet: the left side holds still until that run is over. */
	const [firstRun, setFirstRun] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const { anchorRef, stage } = useSkyStage();

	// Constants
	const checking = checkingIds.length > 0;
	const lastCheckedAt = Math.max(0, ...sources.map((source) => healthById[source.id]?.checkedAt ?? 0));
	const pill = statusPill();
	const firstCheck = summary.on > 0 && (lastCheckedAt === 0 || (firstRun && progress !== null));

	// Memoized Constants
	const attention = useMemo(() => (firstCheck ? ({ kind: "unchecked" } as const) : attentionFor(sources, healthById)), [firstCheck, sources, healthById]);
	/** How many sources the left side already lists: with two or more it has no room for the standouts. */
	const listed = attention?.kind === "trouble" ? attention.items.length : 0;
	const standouts = useMemo(() => (firstCheck ? [] : standoutsOf(sources, healthById, { fill: listed === 0 })), [firstCheck, listed, sources, healthById]);
	const onLeft = listed < 2;

	// Functions
	function renderSky({ sky, dark }: { sky: InkSky; dark: boolean }): ReactNode {
		return stage === null ? null : <PondSky sky={sky} dark={dark} stage={stage} />;
	}

	/** The live line: how many are on and resting, and when they were last asked. */
	function status(): string {
		if (summary.total === 0) return t("sources.hero.line.empty");
		const counts = t("sources.hero.eyebrow.counts", { on: summary.on, resting: summary.resting });
		if (progress !== null) return `${counts} · ${t("sources.hero.line.progress", progress)}`;
		if (checking) return `${counts} · ${t("sources.status.checking")}`;
		if (lastCheckedAt === 0) return `${counts} · ${t("sources.hero.line.never")}`;
		return `${counts} · ${t("sources.hero.line.checked", { when: checkedWhen(lastCheckedAt, t) })}`;
	}

	/** One word on how they stand, the way the Downloads hero says *Full speed*. */
	function statusPill(): Pill | null {
		if (summary.total === 0) return null;
		if (summary.on === 0) return { tone: "quiet", text: t("sources.hero.pill.resting") };
		if (lastCheckedAt === 0) return { tone: "quiet", text: t("sources.hero.pill.unchecked") };
		if (summary.failing > 0) return { tone: "failing", text: t("sources.hero.pill.failing", { count: summary.failing }) };
		if (summary.slow > 0) return { tone: "slow", text: t("sources.hero.pill.slow", { count: summary.slow }) };
		return { tone: "ok", text: t("sources.hero.pill.ok") };
	}

	const checkAllButton = (
		<CheckAllButton
			first={firstCheck}
			progress={progress}
			disabled={checking || summary.on === 0}
			onClick={(): void => {
				setFirstRun(firstCheck);
				onCheckAll();
			}}
		/>
	);

	return (
		<InkCard
			glyph="源"
			scene="calm"
			koiCount={2}
			koiPalette="auto"
			renderSky={renderSky}
			pond={stage === null ? undefined : { top: stage.horizon - KOI_OVER, height: stage.height - stage.horizon + KOI_OVER, surface: KOI_OVER }}
			cardClassName="@container rounded-3xl p-0"
		>
			<InkTextWash />
			<div className="relative pt-5">
				<div className={PAD}>
					<div className={cn(SMALL_TEXT_WASH, "flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-[14px] text-foreground/80")}>
						<p role="status" className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
							<span className="text-[16px] font-semibold text-foreground">{t("sources.hero.label")}</span>
							<span className="tabular-nums">{status()}</span>
						</p>
						{pill !== null && <StatusPill pill={pill} onShowTrouble={onShowTrouble} />}
					</div>
				</div>

				<div className={`${PAD} ${COLUMNS} pt-6`}>
					<HeroLead
						ref={anchorRef}
						summary={summary}
						attention={attention}
						busyIds={checkingIds}
						onOpenSource={onOpenSource}
						onCheckSource={onCheckSource}
						onRestSources={onRestSources}
						onCheckSources={onCheckSources}
						checked={lastCheckedAt > 0 && !firstCheck}
						action={firstCheck ? checkAllButton : undefined}
						// One source in trouble already takes some of the height, and matters more.
						standouts={onLeft ? standouts.slice(0, listed === 0 ? 3 : 2) : []}
					/>
					{/* The board is its own panel, inset from the card's edge like the attention box, so the sky never prints under its labels. */}
					<div data-sky-aside className="relative min-w-0 @min-[68rem]:col-start-3">
						<HeroBoard sources={sources} healthById={healthById} checkingIds={checkingIds} standouts={onLeft ? [] : standouts} onOpenSource={onOpenSource} />
					</div>
				</div>

				{/* The water: how Search asks, and the one button that contacts the sources. */}
				<div data-sky-water className={`${PAD} mt-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-3 pt-7 pb-5`}>
					<HowItAsks value={searchAsks} onChange={onSearchAsksChange} />
					{summary.total > 0 && !firstCheck && checkAllButton}
				</div>
			</div>
		</InkCard>
	);
}
