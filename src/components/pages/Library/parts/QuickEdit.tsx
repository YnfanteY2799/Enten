import { QUICK_STATUSES } from "../utils/shelf.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import HeartButton from "./HeartButton.tsx";
import ShareButton from "./ShareButton.tsx";
import EditButton from "./EditButton.tsx";
import StarScore from "./StarScore.tsx";
import { EyeIcon, TrashIcon } from "@phosphor-icons/react";

import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type QuickEditProps = {
	item: LibraryItem;
	edits: LibraryEdits;
	/** Leave out where they stand on their own, in the corner of a cover. */
	withActions?: boolean;
	/** Said on top where the card itself does not: a spine, a small cover. */
	heading?: string;
	className?: string;
};

/** The heart, the eye, the pencil, *Share* and the bin, side by side. */
export function QuickActions({ item, edits, className }: Pick<QuickEditProps, "item" | "edits" | "className">): ReactNode {
	// Hooks
	const t = useT();

	return (
		<span className={cn("flex gap-1", className)}>
			<HeartButton onArt title={item.title} on={item.favorite !== null} onChange={(on): void => edits.setFavorite(item, on)} />
			<button
				type="button"
				title={t("library.look.action")}
				aria-label={t("library.look.label", { name: item.title })}
				onClick={(): void => edits.look(item.seriesId)}
				className={cn(FOCUS_RING, "grid size-8 shrink-0 place-items-center rounded-full bg-black/65 text-white transition-colors hover:bg-black/80")}
			>
				<EyeIcon aria-hidden weight="bold" className="size-4" />
			</button>
			<EditButton onArt title={item.title} onClick={(): void => edits.open(item.seriesId)} />
			<ShareButton onArt item={item} onClick={(): void => edits.share(item.seriesId)} />
			<button
				type="button"
				title={t("library.remove.action")}
				aria-label={t("library.remove.label", { name: item.title })}
				onClick={(): void => edits.remove(item)}
				className={cn(FOCUS_RING, "grid size-8 shrink-0 place-items-center rounded-full bg-black/65 text-white transition-colors hover:bg-black/80")}
			>
				<TrashIcon aria-hidden weight="bold" className="size-4" />
			</button>
		</span>
	);
}

/**
 * Quick edit (F167): the shelf a series is on, its score, the heart, the pencil and the bin. Dark in both themes, because it mostly lies on artwork.
 *
 * @example
 * ```tsx
 * <QuickEdit item={item} edits={edits} withActions />
 * ```
 */
export default function QuickEdit({ item, edits, withActions = false, heading, className }: QuickEditProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { status, mode, title, score } = item;
	const choices = QUICK_STATUSES.includes(status) ? QUICK_STATUSES : [status, ...QUICK_STATUSES];

	return (
		<div data-quick-edit className={cn("flex flex-col gap-1.5 rounded-[14px] bg-black/80 p-2 text-white shadow-lg backdrop-blur-md", className)}>
			{heading && <p className="px-1 pt-0.5 text-[12.5px] leading-snug font-semibold text-balance">{heading}</p>}
			<fieldset className="m-0 grid min-w-0 grid-cols-2 gap-1 border-0 p-0">
				<legend className="sr-only">{t("library.status.legend", { name: title })}</legend>
				{choices.map((choice) => (
					<button
						key={choice}
						type="button"
						aria-pressed={choice === status}
						onClick={(): void => edits.setStatus(item, choice)}
						className={cn(
							FOCUS_RING,
							"h-7 min-w-0 truncate rounded-full px-2 text-[12px] font-medium transition-colors",
							choice === status ? "bg-white text-black" : "bg-white/14 hover:bg-white/25",
						)}
					>
						{t(`library.status.${choice}`, { mode })}
					</button>
				))}
			</fieldset>
			<div className="flex flex-col gap-1">
				<StarScore title={title} score={score} onChange={(next): void => edits.setScore(item, next)} />
				{withActions && <QuickActions item={item} edits={edits} className="justify-between" />}
			</div>
		</div>
	);
}
