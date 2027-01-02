import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import SortableItem from "@/components/pages/Home/parts/SortableItem.tsx";
import useDropOrder from "@/utils/hooks/useDropOrder.ts";
import PlanRow, { type PlanActions } from "./PlanRow.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { useMemo, useState, type FocusEvent, type ReactNode } from "react";
import { AnimatePresence } from "motion/react";
import { Reorder } from "motion/react-m";
import { GLIDE } from "../utils/motion.ts";
import FoldBox from "./FoldBox.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";

type PlanListProps = {
	items: ReadonlyArray<LibraryItem>;
	label: string;
	actions: PlanActions;
};

type OwnOrderProps = PlanListProps & {
	/** How many the plan has in all: the last one shown can still go down when there are more. */
	total: number;
	onReorder: (seriesIds: ReadonlyArray<number>) => void;
};

/** Its place in the list, as the numbers of the empty places are written. */
function Place({ index }: { index: number }): ReactNode {
	// Hooks
	const { intl } = useIntl();

	return (
		<span aria-hidden className="font-heading text-[15px] font-bold text-primary tabular-nums">
			{intl.formatNumber(index + 1)}
		</span>
	);
}

/**
 * The plan in the user's own order: drag a row by its number, or put the focus on it and press Space, the arrows and Space again. The
 * arrows in each row do the same with one click. One tab stop, then ↑ ↓; Tab goes on into the row.
 *
 * @example
 * ```tsx
 * <OwnOrder items={items} total={20} label="Your Plan to Watch" actions={actions} onReorder={(ids) => save(ids)} />
 * ```
 */
export function OwnOrder({ items, label, total, actions, onReorder }: OwnOrderProps): ReactNode {
	// State
	const [active, setActive] = useState<string | null>(null);

	// Memoized Constants
	const orderIds = useMemo(() => items.map((item) => String(item.seriesId)), [items]);

	// Order
	const order = useDropOrder({ orderIds, onReorder: (ids): void => onReorder(ids.map(Number)) });

	// Functions
	function onFocus(event: FocusEvent<HTMLElement>): void {
		const row = event.target.closest("li")?.querySelector<HTMLElement>("[data-plan-row]");
		if (row?.dataset.planRow) setActive(row.dataset.planRow);
	}

	return (
		<Reorder.Group as="ol" axis="y" aria-label={label} values={order.ids} onFocus={onFocus} className="m-0 flex list-none flex-col p-0" {...order.groupProps}>
			{order.ids.map((id, index) => {
				const item = items.find((one) => String(one.seriesId) === id);
				if (!item) return null;
				return (
					<SortableItem
						key={id}
						id={id}
						name={item.title}
						onDragEnd={order.onDragEnd}
						onDragStart={(): void => order.onDragStart(id)}
						className="group/plan rounded-2xl active:bg-card"
					>
						{(handle) => (
							<PlanRow
								item={item}
								actions={actions}
								first={index === 0}
								active={id === active}
								last={index === total - 1}
								lead={
									<span className="relative grid size-9 place-items-center">
										<span className="transition-opacity group-hover/plan:opacity-0 pointer-coarse:hidden">
											<Place index={index} />
										</span>
										<span className="absolute inset-0 opacity-0 transition-opacity group-hover/plan:opacity-100 pointer-coarse:opacity-100">{handle}</span>
									</span>
								}
							/>
						)}
					</SortableItem>
				);
			})}
		</Reorder.Group>
	);
}

/**
 * The plan in an order Enten works out (*Priority*, *Shortest*, *Newest*). Nothing to drag. One tab stop, then the arrows.
 *
 * @example
 * ```tsx
 * <WorkedOut items={items} label="Your Plan to Watch" actions={actions} />
 * ```
 */
export function WorkedOut({ items, label, actions }: PlanListProps): ReactNode {
	// Hooks
	const { ref, stop, onKeyDown, onStop } = useShelfKeys(items.length);

	return (
		<ul ref={ref} aria-label={label} onKeyDown={onKeyDown} className="m-0 flex list-none flex-col p-0">
			<AnimatePresence initial={false}>
				{items.map((item, index) => (
					<FoldBox
						as="li"
						key={item.seriesId}
						leave={GLIDE}
						transition={GLIDE}
						onFocus={(): void => onStop(index)}
						className="group/plan overflow-clip [overflow-clip-margin:6px]"
					>
						<PlanRow item={item} first last actions={actions} active={index === stop} lead={<Place index={index} />} />
					</FoldBox>
				))}
			</AnimatePresence>
		</ul>
	);
}
