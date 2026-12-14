import { CaretRightIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { AnimatePresence } from "motion/react";
import { pathForId } from "../utils/utils.ts";
import type { ReactNode } from "react";
import FlyoutRow from "./FlyoutRow.tsx";
import { Link } from "react-router";

import type { SidebarChildDef } from "../utils/utils.ts";

type FlyoutChildListProps = {
	kids: ReadonlyArray<SidebarChildDef>;
	activeChildId?: string;
	/** Called when a row is picked, so the card can close. */
	onPick: () => void;
};

/**
 * A nav item's children as links inside its rail flyout. Only items without a
 * flyout slot get this; a slot body wins.
 *
 * @example
 * ```tsx
 * <FlyoutChildList kids={item.children} activeChildId={activeChildId} onPick={close} />
 * ```
 */
export default function FlyoutChildList({ kids, activeChildId, onPick }: FlyoutChildListProps): ReactNode {
	return (
		<ul className="flex flex-col gap-0.5">
			{kids.map((child, i) => (
				<FlyoutRow key={child.id} index={i}>
					<Link
						onClick={onPick}
						draggable={false}
						to={pathForId(child.id)}
						aria-current={child.id === activeChildId ? "page" : undefined}
						className={cn(
							"flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-[12.5px] font-medium",
							child.id === activeChildId ? "bg-primary/10 text-foreground" : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground",
						)}
					>
						<span
							className={cn(
								"relative grid size-6 shrink-0 place-items-center rounded-md bg-foreground/5",
								child.id === activeChildId && "bg-primary/12 text-primary",
							)}
						>
							<child.icon weight={child.id === activeChildId ? "fill" : "regular"} className="size-3.5" />
							<AnimatePresence>{child.badge}</AnimatePresence>
						</span>
						<span className="min-w-0 flex-1 truncate">{child.label}</span>
						{child.id === activeChildId && <CaretRightIcon weight="bold" className="size-3 shrink-0 text-primary" />}
					</Link>
				</FlyoutRow>
			))}
		</ul>
	);
}
