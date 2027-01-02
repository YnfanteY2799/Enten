import { ArrowDownIcon, ArrowUpIcon, StarIcon, XIcon } from "@phosphor-icons/react";
import { factsText } from "@/components/pages/Library/utils/words.ts";
import { shelfPath } from "@/components/pages/Library/utils/shelf.ts";
import Cover from "@/components/pages/Home/parts/Cover.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { genreName } from "@/utils/i18n/genre.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

export type PlanActions = {
	star: (item: LibraryItem, on: boolean) => void;
	remove: (item: LibraryItem) => void;
	/** Searches its releases. */
	find: (item: LibraryItem) => void;
	/** One place up or down. Left out where the order is not the user's. */
	move?: (item: LibraryItem, by: -1 | 1) => void;
};

type PlanRowProps = {
	item: LibraryItem;
	/** What stands before the cover: the handle, or its number. */
	lead: ReactNode;
	/** The keyboard is on this row: the row, its name and its buttons can be reached. */
	active: boolean;
	first: boolean;
	last: boolean;
	actions: PlanActions;
};

/** One of the small round buttons of a row. */
function Tool({ icon: ToolIcon, label, active, disabled = false, pressed, onClick }: ToolProps): ReactNode {
	return (
		<button
			type="button"
			title={label}
			aria-label={label}
			aria-pressed={pressed}
			aria-disabled={disabled}
			tabIndex={active ? 0 : -1}
			onClick={(): void => {
				if (!disabled) onClick();
			}}
			className={cn(
				FOCUS_RING,
				"pointer-events-auto grid size-7 place-items-center rounded-full transition-colors",
				disabled ? "cursor-default text-muted-foreground/40" : "text-muted-foreground hover:bg-foreground/8 hover:text-foreground",
				pressed && "text-primary hover:text-primary",
			)}
		>
			<ToolIcon aria-hidden weight={pressed ? "fill" : "bold"} className="size-3.5" />
		</button>
	);
}

type ToolProps = { icon: Icon; label: string; active: boolean; disabled?: boolean; pressed?: boolean; onClick: () => void };

/**
 * One planned series: its cover, its name and its facts. Under the pointer or with the focus the facts give way to what you can do with it,
 * in the same room, so nothing moves. A press on the row searches its releases, and one on the name opens its page.
 *
 * How: the row's own button lies under all of it, and what only shows lets a press through. So the name, the handle and the small buttons
 * keep theirs, and a drag that ends on the row is not a press on it. It is also what the keyboard lands on.
 *
 * Trap: it goes in a `group/plan`, the list item, which is what is hovered and focused.
 *
 * @example
 * ```tsx
 * <li className="group/plan"><PlanRow item={item} lead={<span>1</span>} active first last={false} actions={actions} /></li>
 * ```
 */
export default function PlanRow({ item, lead, active, first, last, actions }: PlanRowProps): ReactNode {
	// Hooks
	const { t } = useIntl();

	// Constants
	const { title, mode, totalUnits, genres, cover, coverColor, seriesId, titleNative } = item;
	const starred = item.plan?.starred ?? false;
	const facts = [factsText(item, t), totalUnits === null ? null : t("library.next.length", { mode, count: totalUnits }), genres[0] && genreName(genres[0], t)];
	const { move } = actions;

	return (
		<div
			data-plan-row={seriesId}
			className="relative flex items-center gap-2.5 rounded-2xl py-1.5 pr-1 transition-colors group-hover/plan:bg-foreground/[0.035]"
		>
			<button
				type="button"
				data-shelf-link
				tabIndex={active ? 0 : -1}
				title={t("search.plan.find", { name: title })}
				aria-label={t("search.plan.find", { name: title })}
				onClick={(): void => actions.find(item)}
				className={cn(
					FOCUS_RING,
					// Drawn inside: a row that folds cuts what is outside it.
					"absolute inset-0 cursor-pointer rounded-[inherit] transition-colors hover:bg-foreground/[0.03] focus-visible:-outline-offset-2 active:bg-foreground/[0.06]",
				)}
			/>
			<span className="grid w-7 shrink-0 place-items-center">{lead}</span>
			<Cover
				item={{ title, seriesId, poster: cover ?? undefined, color: coverColor ?? undefined, native: titleNative ?? undefined }}
				className="pointer-events-none h-14 w-9.5 shrink-0 rounded-[9px] ring-1 ring-foreground/10"
			/>
			<div className="min-w-0 flex-1">
				<p className="flex min-w-0 items-center gap-1.5">
					<Link
						title={title}
						to={shelfPath(item)}
						tabIndex={active ? 0 : -1}
						className={cn(FOCUS_RING, "relative truncate rounded-sm text-[14px] font-semibold underline-offset-4 hover:underline")}
					>
						{title}
					</Link>
					{starred && <StarIcon aria-label={t("search.plan.starred")} weight="fill" className="size-3.5 shrink-0 text-primary" />}
				</p>
				<div className="pointer-events-none relative h-7">
					<p className="truncate text-[12.5px] leading-7 text-muted-foreground tabular-nums transition-opacity group-focus-within/plan:opacity-0 group-hover/plan:opacity-0 pointer-coarse:hidden">
						{facts.filter(Boolean).join(" · ")}
					</p>
					<div className="absolute inset-0 -ml-1.5 flex items-center opacity-0 transition-opacity group-focus-within/plan:opacity-100 group-hover/plan:opacity-100 pointer-coarse:opacity-100">
						<Tool
							icon={StarIcon}
							active={active}
							pressed={starred}
							label={t("search.plan.star", { name: title })}
							onClick={(): void => actions.star(item, !starred)}
						/>
						{move && (
							<>
								<Tool icon={ArrowUpIcon} active={active} disabled={first} label={t("search.plan.up", { name: title })} onClick={(): void => move(item, -1)} />
								<Tool icon={ArrowDownIcon} active={active} disabled={last} label={t("search.plan.down", { name: title })} onClick={(): void => move(item, 1)} />
							</>
						)}
						<Tool icon={XIcon} active={active} label={t("search.plan.remove", { name: title })} onClick={(): void => actions.remove(item)} />
					</div>
				</div>
			</div>
		</div>
	);
}
