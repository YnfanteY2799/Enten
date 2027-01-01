import { nextText, waitingText } from "../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { usePicked } from "../utils/picked.ts";
import { shelfPath } from "../utils/shelf.ts";
import ShelfFace from "./ShelfFace.tsx";
import { Link } from "react-router";

import type { LibraryCard, LibraryLayout, LibraryShow } from "@/stores/settingsStore.ts";
import type { MouseEvent, KeyboardEvent, ReactNode } from "react";
import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { Stack } from "../utils/stacks.ts";

type CardLinkProps = {
	item: LibraryItem;
	look: LibraryCard;
	layout: LibraryLayout;
	show: ReadonlyArray<LibraryShow>;
	badge: boolean;
	/** The one Tab lands on. */
	tabbable: boolean;
	/** Quick edit is open. */
	open: boolean;
	stack: Stack | null;
	stackTo: string | undefined;
	stackOpen: boolean | undefined;
	edits: LibraryEdits;
};

/** What a screen reader says of the card. */
function spokenOf(item: LibraryItem, stack: Stack | null, words: IntlState): string {
	return [
		item.title,
		stack && words.t("library.stack.spoken", { count: stack.parts.length, name: stack.title }),
		item.favorite !== null && words.t("library.favorite.is"),
		item.note !== null && words.t("library.note.is"),
		nextText(item, words),
		item.waiting > 0 && waitingText(item.waiting, item.mode, words.t),
	]
		.filter(Boolean)
		.join(", ");
}

/**
 * The face of a card of the shelf as a link to its series, with its keys. While *Select* is on it is a checkbox.
 *
 * @example
 * ```tsx
 * <CardLink item={item} look="poster" layout="grid" show={show} badge tabbable open={false} stack={null} stackTo={undefined} stackOpen={undefined} edits={edits} />
 * ```
 */
export default function CardLink({ item, look, layout, show, badge, tabbable, open, stack, stackTo, stackOpen, edits }: CardLinkProps): ReactNode {
	// Hooks
	const words = useIntl();
	const selecting = usePicked((state) => state.on);
	const picked = usePicked((state) => state.on && state.ids.has(item.seriesId));
	const press = usePicked((state) => state.press);

	// Constants
	const { seriesId } = item;

	// Functions
	function onClick(event: MouseEvent<HTMLAnchorElement>): void {
		if (!selecting && !event.ctrlKey && !event.metaKey) return;
		event.preventDefault();
		press(seriesId, event.shiftKey);
	}

	function onKeyDown(event: KeyboardEvent<HTMLAnchorElement>): void {
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		if (selecting) {
			if (event.key !== " ") return;
			event.preventDefault();
			press(seriesId, event.shiftKey);
			return;
		}
		const run = event.key === " " ? edits.look : event.key.toLowerCase() === "e" ? edits.open : null;
		if (!run) return;
		event.preventDefault();
		run(seriesId);
	}

	return (
		<Link
			data-shelf-link
			data-open={open || undefined}
			to={stackTo ?? shelfPath(item)}
			draggable={false}
			aria-label={spokenOf(item, stack, words)}
			onClick={onClick}
			onKeyDown={onKeyDown}
			role={selecting ? "checkbox" : undefined}
			aria-expanded={stack ? stackOpen : undefined}
			aria-checked={selecting ? picked : undefined}
			aria-keyshortcuts={selecting ? undefined : "E P Space"}
			tabIndex={tabbable ? 0 : -1}
			className={cn(
				FOCUS_RING,
				"block w-full min-w-0 scroll-mt-36 rounded-[14px] text-left",
				selecting ? "scroll-mb-28" : "scroll-mb-8",
				layout === "list" && "flex",
			)}
		>
			<ShelfFace item={item} look={look} layout={layout} show={show} badge={badge} parts={stack?.parts.length} />
		</Link>
	);
}
