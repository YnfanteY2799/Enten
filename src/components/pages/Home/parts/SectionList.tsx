import useDropOrder from "@/utils/hooks/useDropOrder.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { sectionTitle } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { isWidget, sectionKey } from "../utils/catalog.ts";
import { widthOf } from "../utils/width.ts";
import SectionActions from "./SectionActions.tsx";
import SortableItem from "./SortableItem.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useMemo, type ReactNode } from "react";
import { Reorder } from "motion/react-m";

import type { Board } from "../utils/useBoard.ts";

type SectionListProps = {
	board: Board;
	selected: string | null;
	onSelect: (id: string) => void;
	/** What each section turned out to show (a source, a genre), by id. */
	abouts: Readonly<Record<string, string | undefined>>;
};

/**
 * The sections of this Home, numbered top to bottom, in the builder: pick one to set it up, drag it by its number, hide it or take it off.
 *
 * @example
 * ```tsx
 * <SectionList board={board} abouts={{}} selected={id} onSelect={select} />
 * ```
 */
export default function SectionList({ board, selected, onSelect, abouts }: SectionListProps): ReactNode {
	// Hooks
	const t = useT();

	// Memoized Constants
	const orderIds = useMemo(() => board.blocks.map((block) => block.id), [board.blocks]);

	// Order
	const order = useDropOrder({ orderIds, onReorder: board.reorder });

	return (
		<Reorder.Group as="ul" axis="y" values={order.ids} className="m-0 flex list-none flex-col gap-1 p-0" {...order.groupProps}>
			{order.ids.map((id, index) => {
				const block = board.blocks.find((other) => other.id === id);
				if (!block) return null;
				const name = sectionTitle(block, abouts[id], t);
				const kind = t(sectionKey("block", block.type, block.mode));
				const hidden = block.config.hidden === true;
				const facts = [
					hidden && t("home.edit.hidden"),
					kind !== name && kind,
					isWidget(block.type) && t("home.widget"),
					widthOf(block) !== "full" && t(`home.width.${widthOf(block)}`),
					block.type !== "hero" && !isWidget(block.type) && t(`home.layout.${block.config.layout}`),
					!isWidget(block.type) && t("home.items", { count: block.config.limit }),
				];
				return (
					<SortableItem
						key={id}
						id={id}
						name={name}
						onDragEnd={order.onDragEnd}
						onDragStart={(): void => order.onDragStart(id)}
						className="rounded-[20px] active:bg-card"
					>
						{(handle) => (
							<div
								className={cn(
									"group/row flex items-center gap-1 rounded-[20px] border py-1.5 pr-1.5 pl-1 transition-colors",
									id === selected ? "border-primary/50 bg-primary/8" : "border-transparent hover:bg-foreground/[0.035]",
								)}
							>
								<span className="relative grid size-9 shrink-0 place-items-center">
									<span
										aria-hidden
										className="text-[12px] text-muted-foreground tabular-nums transition-opacity group-hover/row:opacity-0 pointer-coarse:hidden"
									>
										{index + 1}
									</span>
									<span className="absolute inset-0 opacity-0 transition-opacity group-hover/row:opacity-100 pointer-coarse:opacity-100">{handle}</span>
								</span>
								<button
									type="button"
									aria-pressed={id === selected}
									onClick={(): void => onSelect(id)}
									className={cn(FOCUS_RING, "flex min-w-0 flex-1 items-center gap-3 rounded-xl py-1 text-left", hidden && "opacity-55")}
								>
									<span className="min-w-0">
										<span className="block truncate text-[14px] font-semibold text-foreground">{name}</span>
										<span className="block truncate text-[12px] text-muted-foreground">{facts.filter(Boolean).join(" · ")}</span>
									</span>
								</button>
								<SectionActions board={board} block={block} name={name} />
							</div>
						)}
					</SortableItem>
				);
			})}
		</Reorder.Group>
	);
}
