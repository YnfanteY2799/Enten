import { CaretDownIcon, CaretUpIcon, DotsSixVerticalIcon } from "@phosphor-icons/react";
import { sourceMonogram, sourceSparkBars, sourceTone, type SourceTone } from "../utils/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { Reorder, useDragControls } from "motion/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SourceMonogram from "./SourceMonogram.tsx";
import HealthDot from "./HealthDot.tsx";
import SourceSpark from "./SourceSpark.tsx";

import type { Source } from "@/api/Sources/index.ts";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";

type SourceRowProps = {
	source: Source;
	index: number;
	busy: boolean;
	canMoveUp: boolean;
	canMoveDown: boolean;
	reorderEnabled: boolean;
	testNote: string | null;
	/** Spark heights from `sources_health` (0 = no answer). */
	history: ReadonlyArray<number> | undefined;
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

const TYPE_LABEL: Record<Source["type"], string> = {
	rss: "RSS",
	torznab: "Torznab",
	json: "JSON",
	html: "HTML",
	wasm: "WASM",
};

function statusMessage(tone: SourceTone, testNote: string | null, t: (id: string, values?: Record<string, string | number>) => string): string {
	if (testNote) return testNote;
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
 * One installed source in the RC-13 list: drag handle (Motion Reorder), monogram, status, Check, enable.
 *
 * @example
 * ```tsx
 * <SourceRow source={row} index={1} busy={false} reorderEnabled canMoveUp canMoveDown testNote={null} history={[]} onOpen={open} onTest={test} onMoveUp={up} onMoveDown={down} onEnabledChange={setOn} />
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
		testNote,
		history,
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
	const tone = sourceTone(source);
	const monogram = sourceMonogram(source.name);
	const spark = sourceSparkBars(source.id, history);
	const status = statusMessage(tone, testNote, t);

	// Functions
	function startDrag(event: ReactPointerEvent<HTMLButtonElement>): void {
		if (!reorderEnabled || busy) return;
		dragControls.start(event);
	}

	const body = (
		<div className="flex items-center gap-3 max-md:flex-wrap">
			{selectMode ? (
				<div className="flex shrink-0 items-center ps-1">
					<Checkbox checked={selected} aria-label={source.name} onCheckedChange={(checked): void => onSelectChange?.(checked === true)} />
				</div>
			) : (
				<div className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
					<button
						type="button"
						aria-label={t("sources.row.drag")}
						disabled={!reorderEnabled || busy}
						title={reorderEnabled ? t("sources.row.drag") : t("sources.row.dragLocked")}
						onPointerDown={startDrag}
						className={
							reorderEnabled
								? "grid size-8 touch-none place-items-center rounded-lg text-foreground/50 enabled:cursor-grab enabled:hover:bg-foreground/5 enabled:hover:text-foreground enabled:active:cursor-grabbing disabled:opacity-40"
								: "grid size-8 place-items-center rounded-lg text-foreground/20"
						}
					>
						<DotsSixVerticalIcon className="size-4" weight="bold" />
					</button>
					<span className="w-4 text-center text-[12px] tabular-nums text-muted-foreground/80">{index}</span>
					<div className="flex flex-col gap-0.5 max-sm:hidden">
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

			<button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-start gap-3 text-left">
				<SourceMonogram label={monogram} tone={tone} />
				<span className="min-w-0 flex-1 pt-0.5">
					<span className="flex flex-wrap items-center gap-2">
						<span className="truncate text-[15px] font-semibold tracking-tight text-foreground">{source.name}</span>
						<span className="rounded-full px-2 py-0.5 text-[11px] font-medium text-muted-foreground ring-1 ring-border/80">{TYPE_LABEL[source.type]}</span>
						{source.unsigned && (
							<span className="rounded-full px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-amber-500/30 dark:text-amber-400">
								{t("setup.sources.unsigned")}
							</span>
						)}
					</span>
					<span className="mt-1.5 flex items-center gap-2 text-[12.5px] leading-snug text-muted-foreground">
						<HealthDot tone={tone} />
						<span>{status}</span>
					</span>
				</span>
			</button>

			<SourceSpark bars={spark} tone={tone} checking={busy} />

			<div className="flex shrink-0 items-center gap-2.5 ps-1">
				<Button type="button" variant="outline" size="sm" disabled={busy} className="h-8 rounded-full bg-transparent px-3.5 text-[12.5px]" onClick={onTest}>
					{busy ? t("sources.row.checking") : t("sources.row.check")}
				</Button>
				<Switch size="sm" disabled={busy} checked={source.enabled} ariaLabel={t("sources.row.use", { name: source.name })} onCheckedChange={onEnabledChange} />
			</div>
		</div>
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
				className="group relative border-b border-border/50 bg-background py-4 last:border-b-0"
				whileDrag={{ zIndex: 20, boxShadow: "0 12px 32px -16px rgba(0,0,0,0.35)" }}
			>
				{body}
			</Reorder.Item>
		);
	}

	return <li className="group border-b border-border/50 py-4 last:border-b-0">{body}</li>;
}
