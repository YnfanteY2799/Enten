import SectionActions, { ROUND } from "./SectionActions.tsx";
import useDropOrder from "@/utils/hooks/useDropOrder.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { sectionTitle } from "../utils/words.ts";
import { GearSixIcon, PlusIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { sectionKind } from "../utils/catalog.ts";
import { cn } from "@/utils/functions/helpers.ts";
import SortableItem from "./SortableItem.tsx";
import HomeSection from "./HomeSection.tsx";
import { useMemo, type ReactNode } from "react";
import { Reorder } from "motion/react-m";
import { Link } from "react-router";

import type { Board } from "../utils/useBoard.ts";

/**
 * Home while you arrange it in place: each section folded to a card you can drag, with the top of what it holds. Its settings and the
 * gallery are in the section builder.
 *
 * @example
 * ```tsx
 * <EditBoard board={board} />
 * ```
 */
export default function EditBoard({ board }: { board: Board }): ReactNode {
	// Hooks
	const t = useT();

	// Memoized Constants
	const orderIds = useMemo(() => board.blocks.map((block) => block.id), [board.blocks]);

	// Order
	const order = useDropOrder({ orderIds, onReorder: board.reorder });

	return (
		<div className="flex flex-col gap-3">
			<Reorder.Group as="ul" axis="y" values={order.ids} className="m-0 flex list-none flex-col gap-3 p-0" {...order.groupProps}>
				{order.ids.map((id) => {
					const block = board.blocks.find((other) => other.id === id);
					if (!block) return null;
					const name = sectionTitle(block, undefined, t);
					const { icon: KindIcon } = sectionKind(block.type);
					const hidden = block.config.hidden === true;
					return (
						<SortableItem key={id} id={id} name={name} onDragEnd={order.onDragEnd} onDragStart={(): void => order.onDragStart(id)} className="rounded-[24px]">
							{(handle) => (
								<div className="overflow-hidden rounded-[24px] border border-border/70 bg-card">
									<div className="flex items-center gap-2 py-2 pr-3 pl-2">
										{handle}
										<KindIcon aria-hidden weight="duotone" className="size-5 shrink-0 text-primary" />
										<h2 className={cn("ml-1 min-w-0 flex-1 truncate font-heading text-[17px] font-semibold", hidden && "text-muted-foreground")}>{name}</h2>
										<SectionActions board={board} block={block} name={name}>
											<Link
												to={`/Home/Sections?sel=${id}`}
												title={t("home.edit.settings", { name })}
												aria-label={t("home.edit.settings", { name })}
												className={ROUND}
											>
												<GearSixIcon aria-hidden weight="bold" className="size-4" />
											</Link>
										</SectionActions>
									</div>
									{!hidden && (
										<div inert className="max-h-44 overflow-hidden [mask-image:linear-gradient(to_bottom,black_55%,transparent)] px-5 pb-5 select-none">
											<HomeSection quiet untitled block={block} />
										</div>
									)}
								</div>
							)}
						</SortableItem>
					);
				})}
			</Reorder.Group>
			<Link
				to="/Home/Sections?add=1"
				className={cn(
					FOCUS_RING,
					"flex items-center justify-center gap-2 rounded-[24px] border border-dashed border-border px-6 py-7 text-[14.5px] font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground",
				)}
			>
				<PlusIcon aria-hidden weight="bold" className="size-4" />
				{t("home.add.cta")}
			</Link>
		</div>
	);
}
