import { LIBRARY_GROUPS, LIBRARY_SORTS } from "../../utils/choices.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { LINK, NAME, NAMED, PICKED } from "./classes.ts";
import ShelfMenu from "./ShelfMenu.tsx";
import NameForm from "./NameForm.tsx";
import { useState, type ReactNode } from "react";

import type { LibraryGroup, LibraryShelf } from "@/stores/settingsStore.ts";
import type { ShelfSort } from "../../utils/useShelfOrder.ts";
import type { Mode } from "@/types/common.ts";

type ShelfLineProps = {
	mode: Mode;
	/** How many series came out, and of how many. */
	shown: number;
	total: number;
	/** Left out only because nobody knows their score yet. */
	unknown: number;
	filtered: boolean;
	onClear: () => void;
	/** *Keep as a shelf*, with the name it starts with. `null`: there is nothing to keep, or no room. */
	keep: { first: string; onKeep: (name: string) => void } | null;
	/** The user's own shelf that is open. */
	own: { shelf: LibraryShelf; place: number; count: number; onRename: (name: string) => void; onMove: (step: 1 | -1) => void; onRemove: () => void } | null;
	order: { sort: ShelfSort; group: LibraryGroup; onChange: (next: { sort?: ShelfSort; group?: LibraryGroup }) => void };
	/** *Change order* of the favorites, while there is something to order. */
	ordering: { on: boolean; onChange: (on: boolean) => void } | null;
	/** *Cards*. */
	cards: ReactNode;
	/** `null`: nothing unfinished to pick from. */
	onPick: (() => void) | null;
};

/** A box with three sticks. */
function BoxIcon(): ReactNode {
	return (
		<svg
			aria-hidden
			viewBox="0 0 24 24"
			fill="none"
			strokeWidth="2"
			stroke="currentColor"
			strokeLinecap="round"
			className="size-4 transition-transform duration-300 group-hover/box:rotate-12 motion-reduce:transform-none"
		>
			<path d="M6 11h12l-1 10H7zM9 11 7.5 3M12 11V2M15 11l2-7" />
		</svg>
	);
}

/**
 * The line over the shelf (D-80): what came out of the filter on the left, and how it stands on the right.
 *
 * @example
 * ```tsx
 * <ShelfLine mode="anime" shown={6} total={29} unknown={0} filtered onClear={clear} keep={keep} own={null} order={order} ordering={null} cards={<CardsMenu … />} onPick={pick} />
 * ```
 */
export default function ShelfLine(props: ShelfLineProps): ReactNode {
	// Props
	const { mode, shown, total, unknown, filtered, onClear, keep, own, order, ordering, cards, onPick } = props;

	// State
	const [naming, setNaming] = useState<boolean>(false);

	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const sorts: ReadonlyArray<ShelfSort> = ordering || order.sort === "mine" ? ["mine", ...LIBRARY_SORTS] : LIBRARY_SORTS;

	return (
		<div data-shelf-line data-filtered={filtered} className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-4 text-[13.5px]">
			<p role="status" className="text-muted-foreground">
				<b className="font-semibold text-foreground tabular-nums">{intl.formatNumber(shown)}</b>{" "}
				{t(filtered ? "library.line.of" : "library.line.count", { count: shown, total })}
			</p>
			{filtered && (
				<button type="button" data-clear-filter onClick={onClear} className={LINK}>
					{t("library.line.clear")}
				</button>
			)}
			{keep && !naming && (
				<button type="button" data-keep-shelf onClick={(): void => setNaming(true)} className={LINK}>
					{t("library.own.keep")}
				</button>
			)}
			{own && !naming && (
				<ShelfMenu
					place={own.place}
					count={own.count}
					onMove={own.onMove}
					name={own.shelf.name}
					onRemove={own.onRemove}
					onRename={(): void => setNaming(true)}
				/>
			)}
			{naming && (keep || own) && (
				<NameForm
					key={own?.shelf.id ?? "new"}
					label={t("library.own.name")}
					onClose={(): void => setNaming(false)}
					first={own?.shelf.name ?? keep?.first ?? ""}
					onSave={own ? own.onRename : (name): void => keep?.onKeep(name)}
					action={t(own ? "library.own.rename.save" : "library.own.keep.save")}
				/>
			)}
			{unknown > 0 && <p className="text-[13px] text-muted-foreground">{t("library.line.unknown", { count: unknown })}</p>}
			<div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
				{ordering && (
					<button
						type="button"
						aria-pressed={ordering.on}
						onClick={(): void => ordering.onChange(!ordering.on)}
						className={cn(LINK, ordering.on && "text-primary decoration-primary")}
					>
						{t("library.favorites.order")}
					</button>
				)}
				<label className={NAMED}>
					<span className={NAME}>{t("library.sort")}</span>
					<select
						name="sort"
						value={order.sort}
						onChange={(event): void => order.onChange({ sort: sorts.find((one) => one === event.target.value) })}
						className={PICKED}
					>
						{sorts.map((sort) => (
							<option key={sort} value={sort}>
								{t(`library.sort.${sort}`, { mode })}
							</option>
						))}
					</select>
				</label>
				<label className={NAMED}>
					<span className={NAME}>{t("library.group")}</span>
					<select
						name="group"
						value={order.group}
						onChange={(event): void => order.onChange({ group: LIBRARY_GROUPS.find((one) => one === event.target.value) })}
						className={PICKED}
					>
						{LIBRARY_GROUPS.map((group) => (
							<option key={group} value={group}>
								{t(`library.group.${group}`, { mode })}
							</option>
						))}
					</select>
				</label>
				{cards}
				<button
					type="button"
					data-pick-for-me
					disabled={onPick === null}
					onClick={onPick ?? undefined}
					title={onPick === null ? t("library.pick.nothing") : undefined}
					className={cn(
						FOCUS_RING,
						"group/box inline-flex h-9 items-center gap-2 rounded-full bg-foreground px-4 text-[13.5px] font-semibold text-background transition-opacity hover:opacity-88 disabled:opacity-40",
					)}
				>
					<BoxIcon />
					{t("library.pick")}
				</button>
			</div>
		</div>
	);
}
