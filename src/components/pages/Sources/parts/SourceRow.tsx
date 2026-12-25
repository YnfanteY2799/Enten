import { ArrowsClockwiseIcon, CaretDownIcon, CaretUpIcon, DotsSixVerticalIcon } from "@phosphor-icons/react";
import { SOURCE_TYPE_LABEL, checkedWhen, failWords, languageName, languagePill, latencyText, sourceTone, type SourceTone } from "../utils/index.ts";
import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { cn, sourceMonogram } from "@/utils/functions/helpers.ts";
import { laneSlotsOf, slotChecks } from "../utils/healthLane.ts";
import DitherFrame from "@/components/ui/dither/DitherFrame.tsx";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { READING_TONE } from "./HealthLane.tsx";
import { useDragControls } from "motion/react";
import Chip from "@/components/ui/Chip.tsx";
import SourceSeal from "./SourceSeal.tsx";
import { Reorder } from "motion/react-m";
import LaneChart from "./LaneChart.tsx";
import InkBleed from "./InkBleed.tsx";

import type { Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import type { MessageValues } from "@/utils/i18n/types.ts";

type SourceRowProps = {
	source: Source;
	index: number;
	busy: boolean;
	canMoveUp: boolean;
	canMoveDown: boolean;
	reorderEnabled: boolean;
	/** Search asks in order (F84): the row shows *asked first* and *always asked*. */
	inOrder: boolean;
	/** The first enabled source when Search asks in order. */
	askedFirst: boolean;
	/** Sorted by *Most found*: the row says how many of your downloads it found, under the number, instead of its turn. */
	showFound?: boolean;
	/** What the last check from this page said: an answer time, or why it failed. */
	testNote: string | null;
	/** Its row from `sources_health`; missing until it was checked once. */
	health: SourceHealthSnapshot | undefined;
	selectMode?: boolean;
	selected?: boolean;
	onSelectChange?: (selected: boolean) => void;
	onOpen: () => void;
	onTest: () => void;
	onMoveUp: () => void;
	onMoveDown: () => void;
	onEnabledChange: (enabled: boolean) => void;
	onDragStart?: () => void;
	onDragEnd?: () => void;
};

/**
 * Order, source, last checks, typical answer, actions. Under 48rem of list the lane and the answer step out, and the status line under the
 * name carries the answer time instead.
 */
export const ROW_GRID =
	"grid items-center gap-x-4 grid-cols-[auto_minmax(0,1fr)_auto] @min-[48rem]:grid-cols-[5rem_minmax(13rem,1.1fr)_minmax(8rem,1.2fr)_7.5rem_11rem] @min-[48rem]:gap-x-6";

/** Height of a row's lane in dither cells of 2px. */
const LANE_ROWS = 14;

function statusMessage(tone: SourceTone, t: (id: string, values?: MessageValues) => string): string {
	switch (tone) {
		case "ok":
			return t("sources.row.status.ok");
		case "slow":
			return t("sources.row.status.slow");
		case "failing":
			return t("sources.row.status.failing");
		default:
			return t("sources.row.status.off");
	}
}

/**
 * One installed source in the list: its place in Search's order (drag, or ↑/↓), its tile, name and kind, how it answers, its last 96 checks
 * as the hero's dithered lane, its typical answer and when it was last checked, then Check and its switch.
 *
 * Trap: the lane here is not a keyboard stop (the hero's is); the status line and the answer column say the same in words.
 *
 * @example
 * ```tsx
 * <SourceRow source={row} index={1} busy={false} reorderEnabled canMoveUp canMoveDown testNote={null} health={snapshot} onOpen={open} onTest={test} onMoveUp={up} onMoveDown={down} onEnabledChange={setOn} />
 * ```
 */
export default function SourceRow(props: SourceRowProps): ReactNode {
	// Props
	const {
		source,
		index,
		busy,
		canMoveUp,
		canMoveDown,
		reorderEnabled,
		inOrder,
		askedFirst,
		showFound = false,
		testNote,
		health,
		selectMode = false,
		selected = false,
		onSelectChange,
		onOpen,
		onTest,
		onMoveUp,
		onMoveDown,
		onEnabledChange,
		onDragStart,
		onDragEnd,
	} = props;

	// Hooks
	const t = useT();
	const { locale } = useIntl();
	const dragControls = useDragControls();

	// Constants — in order (F84), the mark under the number: asked first, or always asked.
	const turn = askedFirst ? "askedFirst" : inOrder && source.pinned && source.enabled ? "alwaysAsked" : null;

	// Constants
	const tone = sourceTone(source);
	const resting = tone === "off";
	const monogram = sourceMonogram(source.name);
	const status = statusMessage(tone, t);
	const checks = health?.checkCount ?? health?.history.filter((height) => height > 0).length ?? 0;
	const slots = laneSlotsOf(health);
	const ms = health?.medianMs ?? health?.lastLatencyMs ?? null;
	const error = tone === "failing" ? failWords(health?.lastReason, health?.lastError, t) || (testNote && !/^\d+ ms$/.test(testNote) ? testNote : "") : "";
	// On hover the row shows the raw text the plain words came from.
	const rawError = (tone === "failing" && health?.lastError?.trim()) || error;
	const reading = resting
		? t("sources.lanes.reading.resting")
		: checks === 0
			? "—"
			: tone === "failing"
				? t("sources.lanes.reading.failing")
				: ms === null
					? t("sources.lanes.reading.answered")
					: latencyText(ms, t);
	const answered = checks > 0 && health?.answeredPct !== undefined ? health.answeredPct / 100 : null;
	const when = checks === 0 ? t("sources.row.never") : t("sources.row.checked", { when: checkedWhen(health?.checkedAt, t) });

	// Functions
	function startDrag(event: ReactPointerEvent<HTMLButtonElement>): void {
		if (!reorderEnabled || busy) return;
		dragControls.start(event);
	}

	const body = (
		<div className={cn(ROW_GRID, "relative")}>
			{selectMode ? (
				<div className="flex items-center ps-2">
					<Checkbox checked={selected} aria-label={source.name} onCheckedChange={(checked): void => onSelectChange?.(checked === true)} />
				</div>
			) : (
				<div className="flex items-center gap-1.5 text-muted-foreground">
					<button
						type="button"
						aria-label={t("sources.row.drag")}
						disabled={!reorderEnabled || busy}
						title={reorderEnabled ? t("sources.row.drag") : t("sources.row.dragLocked")}
						onPointerDown={startDrag}
						className={
							reorderEnabled
								? "grid size-7 touch-none place-items-center rounded-lg text-foreground/45 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 enabled:cursor-grab enabled:hover:bg-foreground/5 enabled:hover:text-foreground enabled:active:cursor-grabbing disabled:opacity-40 [@media(hover:none)]:opacity-100"
								: "grid size-7 place-items-center rounded-lg text-foreground/15 opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
						}
					>
						<DotsSixVerticalIcon className="size-4" weight="bold" />
					</button>
					<span className="relative w-7 text-center font-heading text-[26px] leading-none font-bold text-foreground/85 tabular-nums">
						{index}
						{showFound ? (
							<span className="absolute top-full left-1/2 mt-1.5 -translate-x-1/2 font-sans text-[11px] font-semibold whitespace-nowrap text-muted-foreground tabular-nums">
								<span aria-hidden>{t("sources.row.foundMark", { count: source.foundCount })}</span>
								<span className="sr-only">{t("sources.row.found", { count: source.foundCount })}</span>
							</span>
						) : (
							turn && (
								<span className="absolute top-full left-1/2 mt-1.5 -translate-x-1/2 font-sans text-[11px] font-semibold whitespace-nowrap text-primary">
									<span aria-hidden>{t(`sources.row.${turn}Mark`)}</span>
									<span className="sr-only">{t(`sources.row.${turn}`)}</span>
								</span>
							)
						)}
					</span>
					<div className="flex flex-col opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 max-sm:hidden [@media(hover:none)]:opacity-100">
						<button
							type="button"
							aria-label={t("sources.row.moveUp")}
							disabled={busy || !canMoveUp}
							className="grid size-5 place-items-center rounded text-muted-foreground enabled:hover:bg-foreground/5 enabled:hover:text-foreground disabled:opacity-25"
							onClick={onMoveUp}
						>
							<CaretUpIcon className="size-3.5" weight="bold" />
						</button>
						<button
							type="button"
							aria-label={t("sources.row.moveDown")}
							disabled={busy || !canMoveDown}
							className="grid size-5 place-items-center rounded text-muted-foreground enabled:hover:bg-foreground/5 enabled:hover:text-foreground disabled:opacity-25"
							onClick={onMoveDown}
						>
							<CaretDownIcon className="size-3.5" weight="bold" />
						</button>
					</div>
				</div>
			)}

			<button
				type="button"
				data-row-open
				data-source-id={source.id}
				onClick={onOpen}
				className="group/open flex min-w-0 items-center gap-3.5 rounded-xl text-left outline-offset-4 focus-visible:outline-none"
			>
				<SourceSeal id={source.id} label={monogram} tone={tone} answered={answered} />
				<span className="min-w-0 flex-1">
					<span className="flex min-w-0 items-center gap-2">
						<span
							className={cn(
								"truncate font-heading text-[18px] leading-tight font-semibold group-hover/open:text-primary",
								resting ? "text-foreground/70" : "text-foreground",
							)}
						>
							{source.name}
						</span>
						<Chip tone="outline" className="shrink-0 whitespace-nowrap">
							{SOURCE_TYPE_LABEL[source.type]}
							{source.lang && (
								<span title={languageName(source.lang, locale) ?? t("sources.lang.multi")} data-test="row-lang">
									{" · "}
									{languagePill(source.lang) ?? t("sources.lang.multiShort")}
								</span>
							)}
						</Chip>
						{source.unsigned && <Chip tone="warning">{t("setup.sources.unsigned")}</Chip>}
					</span>
					<span className="mt-1 flex min-w-0 items-center text-[14px] leading-snug text-foreground/75">
						<span className="truncate">
							<span className={cn((tone === "failing" || tone === "slow") && cn("font-medium", READING_TONE[tone]))}>
								{error || tone === "ok" || tone === "slow" ? status.replace(/\.$/, "") : status}
							</span>
							{error && (
								<span title={rawError} className="text-foreground/65">
									{" · "}
									{error}
								</span>
							)}
							<span className={cn("@3xl:hidden", (tone === "failing" || resting) && "hidden")}>
								{" · "}
								<span className={cn("tabular-nums", READING_TONE[tone])}>{reading}</span>
							</span>
						</span>
					</span>
				</span>
			</button>

			<div className={cn("hidden min-w-0 @3xl:block", resting && "opacity-70")}>
				<LaneChart name={source.name} tone={tone} slots={slots} checks={slotChecks(slots, health?.checks)} checking={busy} rows={LANE_ROWS} />
			</div>

			<div className="hidden min-w-0 text-right @3xl:block">
				<div className={cn("truncate text-[15px] leading-tight font-medium tabular-nums", READING_TONE[tone])}>{reading}</div>
				<div className="mt-1 truncate text-[13px] text-foreground/65 tabular-nums">{busy ? t("sources.row.checking") : when}</div>
			</div>

			<div className="flex items-center justify-end gap-3">
				<Button
					size="sm"
					type="button"
					disabled={busy}
					variant="ghost"
					onClick={onTest}
					aria-label={t("sources.lanes.checkOne", { name: source.name })}
					className="h-9 gap-1.5 rounded-full px-3.5 text-[14px] text-foreground/80 ring-1 ring-border/70 hover:text-foreground hover:ring-border max-sm:w-9 max-sm:px-0"
				>
					<ArrowsClockwiseIcon aria-hidden weight="bold" className={cn("size-3.5", busy && "motion-safe:animate-spin")} />
					<span className="max-sm:sr-only">{t("sources.row.check")}</span>
				</Button>
				<Switch size="sm" disabled={busy} checked={source.enabled} ariaLabel={t("sources.row.use", { name: source.name })} onCheckedChange={onEnabledChange} />
			</div>
		</div>
	);

	const rowClass = cn(
		"group relative rounded-2xl px-3 py-4 transition-colors hover:bg-foreground/[0.035]",
		// J / K move the focus row by row (`useListKeys`): the whole row shows it, as on Search, and the name keeps no ring of its own.
		"has-[[data-row-open]:focus-visible]:bg-foreground/[0.035] has-[[data-row-open]:focus-visible]:outline-2 has-[[data-row-open]:focus-visible]:-outline-offset-2 has-[[data-row-open]:focus-visible]:outline-ring/60",
		"after:absolute after:inset-x-3 after:bottom-0 after:h-px after:bg-border/60 last:after:hidden",
		selected && "bg-primary/[0.06]",
	);

	if (reorderEnabled) {
		return (
			<Reorder.Item
				as="li"
				value={source.id}
				dragListener={false}
				dragControls={dragControls}
				onDragStart={onDragStart}
				onDragEnd={onDragEnd}
				className={rowClass}
				whileDrag={{ zIndex: 20, backgroundColor: "var(--card)", boxShadow: "0 14px 36px -18px rgba(0,0,0,0.4)" }}
			>
				{(tone === "failing" || tone === "slow") && <InkBleed tone={tone} />}
				{busy && <DitherFrame running radius={16} />}
				{body}
			</Reorder.Item>
		);
	}

	return (
		<li className={rowClass}>
			{(tone === "failing" || tone === "slow") && <InkBleed tone={tone} />}
			{busy && <DitherFrame running radius={16} />}
			{body}
		</li>
	);
}
