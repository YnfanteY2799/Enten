import useDropOrder from "@/utils/hooks/useDropOrder.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { sectionTitle } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { sectionKey, sectionKind } from "../utils/catalog.ts";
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
 * The sections of this Home, top to bottom, in the builder: pick one to set it up, drag it, hide it or take it off.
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
			{order.ids.map((id) => {
				const block = board.blocks.find((other) => other.id === id);
				if (!block) return null;
				const name = sectionTitle(block, abouts[id], t);
				const kind = t(sectionKey("block", block.type, block.mode));
				const { icon: KindIcon } = sectionKind(block.type);
				const hidden = block.config.hidden === true;
				const facts = [
					hidden && t("home.edit.hidden"),
					kind !== name && kind,
					block.type !== "hero" && t(`home.layout.${block.config.layout}`),
					t("home.items", { count: block.config.limit }),
				];
				return (
					<SortableItem
						key={id}
						id={id}
						name={name}
						onDragEnd={order.onDragEnd}
						onDragStart={(): void => order.onDragStart(id)}
						className="rounded-[18px] bg-card"
					>
						{(handle) => (
							<div
								className={cn(
									"flex items-center gap-1 rounded-[18px] border py-1.5 pr-1.5 transition-colors",
									id === selected ? "border-primary/50 bg-primary/8" : "border-transparent hover:bg-foreground/[0.035]",
								)}
							>
								{handle}
								<button
									type="button"
									aria-pressed={id === selected}
									onClick={(): void => onSelect(id)}
									className={cn(FOCUS_RING, "flex min-w-0 flex-1 items-center gap-3 rounded-xl py-1 text-left", hidden && "opacity-55")}
								>
									<KindIcon aria-hidden weight="duotone" className="size-5 shrink-0 text-primary" />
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
