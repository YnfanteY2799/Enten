import { CaretDownIcon, CaretUpIcon, DotsSixVerticalIcon, type Icon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";

/** Its turn when Search asks in order (F84): before every other source, or whatever the others found. */
export type SourceTurn = "askedFirst" | "alwaysAsked";

type SourceRowOrderProps = {
	index: number;
	busy: boolean;
	canMoveUp: boolean;
	canMoveDown: boolean;
	reorderEnabled: boolean;
	/** Said under the number. */
	turn: SourceTurn | null;
	/** How many of your downloads it found, shown instead of its turn. `null` when the list is not sorted by it. */
	found: number | null;
	onGrab: (event: ReactPointerEvent<HTMLButtonElement>) => void;
	onMoveUp: () => void;
	onMoveDown: () => void;
};

/** A word or two under the number. Short for the eye, in full for a screen reader. */
function NumberMark({ short, full, className }: { short: string; full: string; className: string }): ReactNode {
	return (
		<span className={cn("absolute top-full left-1/2 mt-1.5 -translate-x-1/2 font-sans text-[11px] font-semibold whitespace-nowrap", className)}>
			<span aria-hidden>{short}</span>
			<span className="sr-only">{full}</span>
		</span>
	);
}

function MoveButton({ label, icon: Glyph, disabled, onClick }: { label: string; icon: Icon; disabled: boolean; onClick: () => void }): ReactNode {
	return (
		<button
			type="button"
			aria-label={label}
			disabled={disabled}
			className="grid size-5 place-items-center rounded text-muted-foreground enabled:hover:bg-foreground/5 enabled:hover:text-foreground disabled:opacity-25"
			onClick={onClick}
		>
			<Glyph className="size-3.5" weight="bold" />
		</button>
	);
}

/**
 * The first column of a source's row: the drag handle, its place in Search's order with a mark under it, and ↑ / ↓.
 *
 * @example
 * ```tsx
 * <SourceRowOrder index={1} busy={false} reorderEnabled canMoveUp={false} canMoveDown turn="askedFirst" found={null} onGrab={grab} onMoveUp={up} onMoveDown={down} />
 * ```
 */
export default function SourceRowOrder(props: SourceRowOrderProps): ReactNode {
	// Props
	const { index, busy, canMoveUp, canMoveDown, reorderEnabled, turn, found, onGrab, onMoveUp, onMoveDown } = props;

	// Hooks
	const t = useT();

	return (
		<div className="flex items-center gap-1.5 text-muted-foreground">
			<button
				type="button"
				aria-label={t("sources.row.drag")}
				disabled={!reorderEnabled || busy}
				title={reorderEnabled ? t("sources.row.drag") : t("sources.row.dragLocked")}
				onPointerDown={onGrab}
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
				{found !== null && (
					<NumberMark
						className="text-muted-foreground tabular-nums"
						short={t("sources.row.foundMark", { count: found })}
						full={t("sources.row.found", { count: found })}
					/>
				)}
				{found === null && turn !== null && <NumberMark className="text-primary" short={t(`sources.row.${turn}Mark`)} full={t(`sources.row.${turn}`)} />}
			</span>
			<div className="flex flex-col opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 max-sm:hidden [@media(hover:none)]:opacity-100">
				<MoveButton label={t("sources.row.moveUp")} icon={CaretUpIcon} disabled={busy || !canMoveUp} onClick={onMoveUp} />
				<MoveButton label={t("sources.row.moveDown")} icon={CaretDownIcon} disabled={busy || !canMoveDown} onClick={onMoveDown} />
			</div>
		</div>
	);
}
