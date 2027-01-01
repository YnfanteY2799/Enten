import { spineRoom } from "../utils/face.ts";
import { memo, type ReactNode, type Ref } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfRowTools from "./ShelfRowTools.tsx";
import WaitingBadge from "./WaitingBadge.tsx";
import { usePicked } from "../utils/picked.ts";
import PickMark from "./several/PickMark.tsx";
import { DEAL, GLIDE, holdsPanel } from "../utils/card.ts";
import { m, type HTMLMotionProps } from "motion/react";
import useCardRest from "../utils/useCardRest.ts";
import CardFront from "./CardFront.tsx";
import CardDrawer from "./CardDrawer.tsx";

import type { LibraryCard, LibraryLayout, LibraryShow } from "@/stores/settingsStore.ts";
import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Stack } from "../utils/stacks.ts";
import type { Deal } from "../utils/deal.ts";

type ShelfCardProps = {
	/** `popLayout` measures a card that leaves by it. */
	ref?: Ref<HTMLLIElement>;
	item: LibraryItem;
	look: LibraryCard;
	layout: LibraryLayout;
	show: ReadonlyArray<LibraryShow>;
	/** Its place on the shelf, from 0. */
	index: number;
	/** The one Tab lands on. */
	tabbable: boolean;
	badge: boolean;
	/** Cards glide to their new place, and come and go. Off on a large shelf and under reduced motion. */
	moves: boolean;
	/** How it comes and goes. */
	deal: Deal;
	/** How many are dealt before it. */
	turn: number;
	/** One of very many: it is only drawn near the window. */
	large: boolean;
	edits: LibraryEdits;
	/** It stands for a whole story: a press opens it, at `stackTo`. */
	stack?: Stack | null;
	stackTo?: string;
	stackOpen?: boolean;
	/** Not read. Another number draws the card again, so it glides to where it stands now. */
	folded?: number;
	onStop: (index: number) => void;
	/** The pointer or the focus rests on it. */
	onPoint: (seriesId: number) => void;
};

/** How it comes, goes and glides to another place. */
function motionOf(moves: boolean, deal: Deal, turn: number): Pick<HTMLMotionProps<"li">, "animate" | "exit" | "initial" | "layout" | "transition"> {
	return {
		animate: "here",
		exit: moves ? "gone" : undefined,
		initial: moves ? "away" : false,
		layout: moves ? "position" : false,
		transition: {
			default: { type: "spring", stiffness: 300, damping: 24, delay: 0.06 + turn * 0.028 },
			opacity: { duration: 0.2, delay: 0.06 + turn * 0.028 },
			layout: deal === "wave" ? GLIDE : { type: "spring", stiffness: 420, damping: 38 },
		},
	};
}

function cardClass({ open, selecting, row, large }: Record<"open" | "selecting" | "row" | "large", boolean>): string {
	return cn(
		"group/shelf relative min-w-0",
		open && "z-20",
		selecting && "isolate select-none",
		selecting && row && "ps-12",
		large && !open && "[contain-intrinsic-size:auto_18rem] [content-visibility:auto] [overflow-clip-margin:28px]",
		row && "flex items-center gap-3 border-b border-border/60 py-2.5 last:border-0 @max-2xl:pe-10",
	);
}

/**
 * A series on the shelf: its face, and quick edit while the pointer rests on it or the focus is in it (F155, F167, F172). *E* opens the editor and
 * the space bar *A look inside*. *P* goes on with it: `usePlayKey`, for the whole shelf.
 *
 * Quick edit is part of the card: on the foot of its picture, or a drawer that slides out from under a card with no room for it (`holdsPanel`), with
 * the name where the card has none.
 *
 * With a `stack` it is the part of a story to go on with (D-88), and a press opens the story in its place. The rest is about that part.
 *
 * While *Select* is on (F71), a press picks it and quick edit stays away. Ctrl and a press turns it on.
 *
 * Trap: the scroll margin keeps the card with the focus from under the bar.
 * Trap: `memo`. The shelf can hold hundreds, so everything it is given has to stay the same object while nothing changes.
 *
 * @example
 * ```tsx
 * <ShelfCard item={item} look="poster" layout="grid" show={show} index={0} tabbable badge moves deal="below" turn={0} large={false} edits={edits} onStop={setStop} onPoint={point} />
 * ```
 */
function ShelfCard(props: ShelfCardProps): ReactNode {
	// Props
	const { ref, item, look, layout, show, index, tabbable, badge, moves, deal, turn, large, edits, stack = null, stackTo, stackOpen, onStop, onPoint } = props;

	// Hooks
	const selecting = usePicked((state) => state.on);
	const picked = usePicked((state) => state.on && state.ids.has(item.seriesId));

	// Constants
	const { seriesId, title } = item;
	const row = layout === "list";
	const over = holdsPanel(look, layout);
	const nameless = look === "spine" || layout === "compact";

	// Dependant Hooks
	const { spot, settle, on } = useCardRest({ item, look, nameless, onPoint, onStop: () => onStop(index) });

	// Constants
	const open = spot !== null && !selecting;
	const drawer = open && !over && !row;
	/** Near the lower edge of the window the drawer goes up over the card, and is in front of it. */
	const tucked = drawer && spot.lift === 0;

	return (
		<m.li
			ref={ref}
			custom={deal}
			variants={DEAL}
			data-card-style={look}
			data-flow-card={seriesId}
			data-play-card={seriesId}
			style={look === "spine" && !row ? spineRoom(item) : undefined}
			{...motionOf(moves, deal, turn)}
			{...on}
			className={cardClass({ open, selecting, row, large })}
		>
			{selecting && <PickMark on={picked} row={row} />}
			<CardFront
				item={item}
				look={look}
				open={open}
				show={show}
				badge={badge}
				edits={edits}
				stack={stack}
				layout={layout}
				stackTo={stackTo}
				tabbable={tabbable}
				stackOpen={stackOpen}
				over={over}
				tucked={tucked}
				onListClosed={settle}
			/>
			{drawer && <CardDrawer item={item} spot={spot} tucked={tucked} heading={nameless ? title : undefined} edits={edits} onListClosed={settle} />}
			{row && badge && (
				// Its room is kept on every line, so the progress lines stay under each other.
				<span className="flex w-9 shrink-0 justify-center">
					<WaitingBadge item={item} />
				</span>
			)}
			{row && <ShelfRowTools item={item} edits={edits} shown={open} onListClosed={settle} />}
		</m.li>
	);
}

export default memo(ShelfCard);
