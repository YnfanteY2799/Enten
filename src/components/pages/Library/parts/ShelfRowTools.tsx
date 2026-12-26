import { QUICK_STATUSES } from "../utils/shelf.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { TrashIcon } from "@phosphor-icons/react";
import Select from "@/components/ui/Select.tsx";
import HeartButton from "./HeartButton.tsx";
import EditButton from "./EditButton.tsx";

import type { LibraryItem, ListStatus } from "@/api/Library/index.ts";
import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { ReactNode } from "react";

/**
 * Quick edit on a line of the *List*: the shelf it is on, the heart, the pencil and the bin. They keep their room while hidden, so nothing moves.
 *
 * @example
 * ```tsx
 * <ShelfRowTools item={item} edits={edits} shown={open} />
 * ```
 */
export default function ShelfRowTools({ item, edits, shown }: { item: LibraryItem; edits: LibraryEdits; shown: boolean }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { status, title, mode, favorite } = item;
	const choices: ReadonlyArray<ListStatus> = QUICK_STATUSES.includes(status) ? QUICK_STATUSES : [status, ...QUICK_STATUSES];

	return (
		<div data-quick-edit className={cn("flex shrink-0 items-center gap-1", !shown && "invisible")}>
			<Select
				value={status}
				ariaLabel={t("library.status.legend", { name: title })}
				onChange={(next): void => edits.setStatus(item, next)}
				options={choices.map((value) => ({ value, label: t(`library.status.${value}`, { mode }) }))}
				className="max-md:hidden"
			/>
			<HeartButton title={title} on={favorite !== null} onChange={(on): void => edits.setFavorite(item, on)} className={cn(favorite !== null && "visible")} />
			<EditButton title={title} onClick={(): void => edits.open(item.seriesId)} />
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
