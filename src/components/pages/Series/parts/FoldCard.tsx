import Fold from "@/components/pages/Search/parts/Fold.tsx";
import { CaretDownIcon, type Icon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useId, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import { CARD } from "./card.ts";

import type { SideCardId, SideColumn } from "../utils/useSideColumn.ts";

type FoldButtonProps = { id: SideCardId; side: SideColumn; name: string; controls?: string };

/** The caret that folds a card, at the end of its title row. */
export function FoldButton({ id, side, name, controls }: FoldButtonProps): ReactNode {
	const open = !side.folded.has(id);
	return (
		<button
			type="button"
			aria-label={name}
			aria-expanded={open}
			data-fold-card={id}
			aria-controls={open ? controls : undefined}
			onClick={(): void => side.toggle(id)}
			className={cn(
				FOCUS_RING,
				"grid size-9 shrink-0 place-items-center rounded-full text-foreground/60 transition-colors hover:bg-foreground/8 hover:text-foreground",
			)}
		>
			<CaretDownIcon aria-hidden weight="bold" className={cn("size-4 transition-transform duration-300 motion-reduce:transition-none", open && "rotate-180")} />
		</button>
	);
}

type FoldCardProps = {
	id: SideCardId;
	side: SideColumn;
	title: string;
	icon: Icon;
	/** One short line that stays in sight while the card is folded. */
	summary?: string;
	children: ReactNode;
};

/**
 * A card beside the series: its title folds it to one line and back. The title is the bigger target for the mouse, the caret is the one
 * control of the keyboard.
 *
 * @example
 * ```tsx
 * <FoldCard id="note" side={side} title={t("library.note.title")} icon={NoteIcon}><NoteField … /></FoldCard>
 * ```
 */
export default function FoldCard({ id, side, title, icon: Glyph, summary, children }: FoldCardProps): ReactNode {
	// Hooks
	const bodyId = useId();

	// Constants
	const open = !side.folded.has(id);

	return (
		<section id={`series-side-${id}`} aria-labelledby={`${bodyId}-title`} className={cn(CARD, "p-4")}>
			<div className="-my-1 flex items-center gap-2.5">
				{/* biome-ignore lint/a11y/useKeyWithClickEvents: a shortcut for the mouse; the caret is the control */}
				<h2
					id={`${bodyId}-title`}
					onClick={(): void => side.toggle(id)}
					className="flex shrink-0 cursor-pointer items-center gap-2.5 text-[14.5px] font-semibold select-none"
				>
					<Glyph aria-hidden weight="bold" className="size-4 text-muted-foreground" />
					{title}
				</h2>
				<span
					className={cn(
						"min-w-0 flex-1 truncate text-right text-[13px] text-muted-foreground tabular-nums transition-opacity duration-200",
						open && "opacity-0",
					)}
				>
					{!open && summary}
				</span>
				<FoldButton id={id} side={side} name={title} controls={bodyId} />
			</div>
			<Fold open={open}>
				<div id={bodyId} className="pt-3">
					{children}
				</div>
			</Fold>
		</section>
	);
}
