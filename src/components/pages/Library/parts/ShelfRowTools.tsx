import { quickChoices } from "../utils/shelf.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import CategoryPopover from "./categories/CategoryPopover.tsx";
import { BooksIcon, EyeIcon, TrashIcon } from "@phosphor-icons/react";
import Select from "@/components/ui/Select.tsx";
import HeartButton from "./HeartButton.tsx";
import ShareButton from "./ShareButton.tsx";
import EditButton from "./EditButton.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { ReactNode } from "react";

type ShelfRowToolsProps = {
	item: LibraryItem;
	edits: LibraryEdits;
	shown: boolean;
	/** The list of categories it had open is gone. `from`: its button. */
	onListClosed: (from: HTMLElement) => void;
};

/**
 * Quick edit on a line of the *List*: the shelf it is on, the heart, the eye, its categories, the pencil, *Share* and the bin. They keep their room while
 * hidden, so nothing moves. On a narrow list that room is the name's: they come over the end of the line, and only the heart has a place there.
 *
 * @example
 * ```tsx
 * <ShelfRowTools item={item} edits={edits} shown={open} onListClosed={settle} />
 * ```
 */
export default function ShelfRowTools({ item, edits, shown, onListClosed }: ShelfRowToolsProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { status, title, mode, favorite, categories } = item;
	const choices = quickChoices(status);

	return (
		<div
			data-quick-edit
			className={cn(
				"flex shrink-0 items-center gap-1 @max-2xl:absolute @max-2xl:end-0 @max-2xl:top-1/2 @max-2xl:-translate-y-1/2 @max-2xl:rounded-full @max-2xl:ps-1",
				shown ? "@max-2xl:bg-popover @max-2xl:shadow-lg" : "invisible",
			)}
		>
			<Select
				value={status}
				ariaLabel={t("library.status.legend", { name: title })}
				onChange={(next): void => edits.setStatus(item, next)}
				options={choices.map((value) => ({ value, label: t(`library.status.${value}`, { mode }) }))}
				className="max-md:hidden"
			/>
			<HeartButton
				title={title}
				on={favorite !== null}
				onChange={(on): void => edits.setFavorite(item, on)}
				className={cn("@max-2xl:order-last", favorite !== null && "visible")}
			/>
			<button
				type="button"
				title={t("library.look.action")}
				aria-label={t("library.look.label", { name: title })}
				onClick={(): void => edits.look(item.seriesId)}
				className={cn(
					FOCUS_RING,
					"grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/8 hover:text-foreground",
				)}
			>
				<EyeIcon aria-hidden weight="bold" className="size-4" />
			</button>
			<CategoryPopover
				mode={mode}
				edits={edits}
				items={[item]}
				onClosed={onListClosed}
				label={t("library.cat.label", { name: title })}
				className={cn(
					FOCUS_RING,
					"grid size-8 place-items-center rounded-full transition-colors hover:bg-foreground/8",
					categories.length > 0 ? "text-primary" : "text-muted-foreground hover:text-foreground",
				)}
			>
				<BooksIcon aria-hidden weight={categories.length > 0 ? "fill" : "bold"} className="size-4" />
			</CategoryPopover>
			<EditButton title={title} onClick={(): void => edits.open(item.seriesId)} />
			<ShareButton item={item} onClick={(): void => edits.share(item.seriesId)} />
			{/* Its room is kept, so the buttons stand under each other. */}
			{item.onDisk === 0 && <span aria-hidden className="size-8 shrink-0" />}
			<button
				type="button"
				title={t("library.remove.action")}
				aria-label={t("library.remove.label", { name: title })}
				onClick={(): void => edits.remove(item)}
				className={cn(
					FOCUS_RING,
					"grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/8 hover:text-foreground",
				)}
			>
				<TrashIcon aria-hidden weight="bold" className="size-4" />
			</button>
		</div>
	);
}
