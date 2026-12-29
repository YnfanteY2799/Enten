import SortableItem from "@/components/pages/Home/parts/SortableItem.tsx";
import { ArrowDownIcon, ArrowUpIcon } from "@phosphor-icons/react";
import useDropOrder from "@/utils/hooks/useDropOrder.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { useMemo, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import { Reorder } from "motion/react-m";

/** `picture`: what stands in front of the name, 56 px high. */
export type SortLine = { id: number; title: string; facts: string; picture: ReactNode /** After the arrows. */; actions?: ReactNode };

type SortLinesProps = {
	/** In the order they are in now. */
	lines: ReadonlyArray<SortLine>;
	hint: string;
	/** What the list is, for screen readers. */
	label: string;
	/** All of them, in the new order. */
	onReorder: (ids: ReadonlyArray<number>) => void;
};

const MOVES = [
	{ by: -1, icon: ArrowUpIcon, label: "search.plan.up" },
	{ by: 1, icon: ArrowDownIcon, label: "search.plan.down" },
] as const;

/**
 * Series as a list to put in order (F157, D-88): drag a line by its handle, or focus it and press Space, the arrows and Space again. The arrows on
 * each line do the same with one click. Each change is saved.
 *
 * @example
 * ```tsx
 * <SortLines lines={lines} label="Your order" hint="Drag them into your order." onReorder={save} />
 * ```
 */
export default function SortLines({ lines, hint, label, onReorder }: SortLinesProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Memoized Constants
	const saved = lines.map(({ id }) => id).join(",");
	// The library is asked again often. Only another order may take the place of the one being dragged.
	const orderIds = useMemo(() => saved.split(","), [saved]);

	// Order
	const order = useDropOrder({ orderIds, onReorder: (ids): void => onReorder(ids.map(Number)) });

	// Functions
	function move(from: number, by: -1 | 1): void {
		const ids = [...orderIds];
		const [id] = ids.splice(from, 1);
		if (id === undefined) return;
		ids.splice(from + by, 0, id);
		onReorder(ids.map(Number));
	}

	return (
		<div>
			<p className="mb-3 text-[13.5px] text-muted-foreground">{hint}</p>
			<Reorder.Group
				as="ol"
				axis="y"
				values={order.ids}
				aria-label={label}
				className="m-0 flex list-none flex-col rounded-[20px] border border-border/70 bg-card/60 p-2"
				{...order.groupProps}
			>
				{order.ids.map((id, index) => {
					const line = lines.find((one) => String(one.id) === id);
					if (!line) return null;
					const { title, facts, picture, actions } = line;
					return (
						<SortableItem
							key={id}
							id={id}
							name={title}
							onDragEnd={order.onDragEnd}
							onDragStart={(): void => order.onDragStart(id)}
							className="flex items-center gap-3 rounded-2xl py-1.5 pr-2 hover:bg-foreground/[0.035] active:bg-card"
						>
							{(handle) => (
								<>
									{handle}
									<span aria-hidden className="w-6 text-center font-heading text-[15px] font-bold text-primary tabular-nums">
										{intl.formatNumber(index + 1)}
									</span>
									{picture}
									<span className="min-w-0 flex-1">
										<span title={title} className="block truncate text-[14.5px] font-semibold">
											{title}
										</span>
										<span className="block truncate text-[12.5px] text-muted-foreground tabular-nums">{facts}</span>
									</span>
									{MOVES.map(({ by, icon: Icon, label }) => {
										const end = index + by < 0 || index + by >= order.ids.length;
										const name = t(label, { name: title });
										return (
											<button
												key={label}
												type="button"
												title={name}
												tabIndex={-1}
												aria-label={name}
												aria-disabled={end}
												onClick={(): void => {
													if (!end) move(index, by);
												}}
												className={cn(
													FOCUS_RING,
													"grid size-8 shrink-0 place-items-center rounded-full transition-colors",
													end ? "cursor-default text-muted-foreground/40" : "text-muted-foreground hover:bg-foreground/8 hover:text-foreground",
												)}
											>
												<Icon aria-hidden weight="bold" className="size-4" />
											</button>
										);
									})}
									{actions}
								</>
							)}
						</SortableItem>
					);
				})}
			</Reorder.Group>
		</div>
	);
}
