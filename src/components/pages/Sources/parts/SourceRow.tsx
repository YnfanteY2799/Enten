import { ArrowsClockwiseIcon } from "@phosphor-icons/react";
import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { laneSlotsOf, slotChecks } from "../utils/healthLane.ts";
import RefreshIcon from "@/components/ui/dither/RefreshIcon.tsx";
import DitherFrame from "@/components/ui/dither/DitherFrame.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useDragControls } from "motion/react";
import { rowReading } from "../utils/rowReading.ts";
import { isAsked, READING_TONE } from "../utils/index.ts";
import SourceRowOrder, { type SourceTurn } from "./SourceRowOrder.tsx";
import SourceRowName from "./SourceRowName.tsx";
import RowBrings from "./RowBrings.tsx";
import { Reorder } from "motion/react-m";
import LaneChart from "./LaneChart.tsx";
import InkBleed from "./InkBleed.tsx";

import type { Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";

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

function turnOf(source: Source, inOrder: boolean, askedFirst: boolean): SourceTurn | null {
	if (askedFirst) return "askedFirst";
	return inOrder && source.pinned && isAsked(source) ? "alwaysAsked" : null;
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
	const dragControls = useDragControls();

	// Constants
	const reading = rowReading(source, health, testNote, t);
	const { tone } = reading;
	const slots = laneSlotsOf(health);

	// Functions
	function startDrag(event: ReactPointerEvent<HTMLButtonElement>): void {
		if (!reorderEnabled || busy) return;
		dragControls.start(event);
	}

	const body = (
		<>
			{(tone === "failing" || tone === "slow") && <InkBleed tone={tone} />}
			{busy && <DitherFrame running radius={16} />}
			<div className={cn(ROW_GRID, "relative")}>
				{selectMode ? (
					<div className="flex items-center ps-2">
						<Checkbox checked={selected} aria-label={source.name} onCheckedChange={(checked): void => onSelectChange?.(checked === true)} />
					</div>
				) : (
					<SourceRowOrder
						index={index}
						busy={busy}
						canMoveUp={canMoveUp}
						canMoveDown={canMoveDown}
						reorderEnabled={reorderEnabled}
						found={showFound ? source.foundCount : null}
						turn={turnOf(source, inOrder, askedFirst)}
						onGrab={startDrag}
						onMoveUp={onMoveUp}
						onMoveDown={onMoveDown}
					/>
				)}

				<SourceRowName source={source} reading={reading} onOpen={onOpen} />

				<div className={cn("hidden min-w-0 @3xl:block", reading.resting && "opacity-70")}>
					<LaneChart name={source.name} tone={tone} slots={slots} checks={slotChecks(slots, health?.checks)} checking={busy} rows={LANE_ROWS} />
					<RowBrings brings={reading.brings} className="mt-1.5" />
				</div>

				<div className="hidden min-w-0 text-right @3xl:block">
					<div className={cn("truncate text-[15px] leading-tight font-medium tabular-nums", READING_TONE[tone])}>{reading.answer}</div>
					<div className="mt-1 truncate text-[13px] text-foreground/65 tabular-nums">{busy ? t("sources.row.checking") : reading.when}</div>
				</div>

				<div className="flex items-center justify-end gap-3">
					<Button
						size="sm"
						type="button"
						disabled={busy}
						variant="ghost"
						onClick={onTest}
						aria-label={t("sources.lanes.checkOne", { name: source.name })}
						className="h-9 gap-1.5 rounded-full px-3.5 text-[14px] text-foreground/80 ring-1 ring-border/70 hover:text-foreground hover:ring-border @max-[34rem]:w-9 @max-[34rem]:px-0"
					>
						<RefreshIcon icon={ArrowsClockwiseIcon} busy={busy} />
						<span className="@max-[34rem]:sr-only">{t("sources.row.check")}</span>
					</Button>
					<Switch
						size="sm"
						disabled={busy}
						checked={source.enabled}
						ariaLabel={t("sources.row.use", { name: source.name })}
						onCheckedChange={onEnabledChange}
					/>
				</div>
			</div>
		</>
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
				{body}
			</Reorder.Item>
		);
	}

	return <li className={rowClass}>{body}</li>;
}
