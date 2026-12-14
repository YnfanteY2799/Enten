import { cn } from "@/utils/functions/helpers.ts";
import { AnimatePresence } from "motion/react";
import { childHref } from "../utils/utils.ts";
import type { KeyboardEvent, ReactNode } from "react";
import FlyoutRow from "./FlyoutRow.tsx";
import { Link } from "react-router";

import type { SidebarChildDef } from "../utils/utils.ts";

type FlyoutChildListProps = {
	kids: ReadonlyArray<SidebarChildDef>;
	activeChildId?: string;
	/** Called when a row is picked, so the card can close. */
	onPick: () => void;
	/** Escape or ArrowLeft inside the list: hand focus back to the rail tile and close the card. */
	onReturn: () => void;
};

/**
 * A nav item's children as selectable links in its rail flyout, above the item's own slot body when it has one.
 * Keyboard: the rail tile's ArrowRight lands on the first row; ArrowUp / ArrowDown / Home / End move; Enter follows the link;
 * Escape or ArrowLeft returns to the tile. Rows are not tab stops; the arrows reach them.
 *
 * @example
 * ```tsx
 * <FlyoutChildList kids={item.children} activeChildId={activeChildId} onPick={close} onReturn={backToTile} />
 * ```
 */
export default function FlyoutChildList({ kids, activeChildId, onPick, onReturn }: FlyoutChildListProps): ReactNode {
	// Functions
	function onKeyDown(e: KeyboardEvent<HTMLUListElement>): void {
		if (e.key === "Escape" || e.key === "ArrowLeft") {
			e.preventDefault();
			onReturn();
			return;
		}
		const rows = [...e.currentTarget.querySelectorAll<HTMLAnchorElement>("[data-flyout-child]")];
		const at = e.target instanceof HTMLAnchorElement ? rows.indexOf(e.target) : -1;
		const to = e.key === "ArrowDown" ? at + 1 : e.key === "ArrowUp" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1 : undefined;
		if (to === undefined) return;
		e.preventDefault();
		rows[Math.max(0, Math.min(rows.length - 1, to))]?.focus();
	}

	return (
		<ul className="flex flex-col gap-0.5" onKeyDown={onKeyDown}>
			{kids.map((child, i) => (
				<FlyoutRow key={child.id} index={i}>
					<Link
						tabIndex={-1}
						onClick={onPick}
						draggable={false}
						to={childHref(child)}
						data-flyout-child={child.id}
						aria-current={child.id === activeChildId ? "page" : undefined}
						className={cn(
							"flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-[12.5px] font-medium",
							"outline-none focus-visible:bg-foreground/8 focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-primary/55 focus-visible:ring-inset",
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
					</Link>
				</FlyoutRow>
			))}
		</ul>
	);
}
