import { LIBRARY_SORTS } from "../../utils/choices.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { LINK, NAMED, PICKED } from "./classes.ts";
import { GearSixIcon } from "@phosphor-icons/react";
import ShelfMenu, { type ShelfMenuProps } from "./ShelfMenu.tsx";
import NameForm from "./NameForm.tsx";
import { useState, type ReactNode } from "react";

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
	/** The category, or the user's own shelf, that is open. */
	own: (Omit<ShelfMenuProps, "onRename"> & { id: string; onRename: (name: string) => Promise<string | null> | null }) | null;
	order: { sort: ShelfSort; onChange: (sort: ShelfSort) => void };
	/** *Change order* of the favorites or of a category, while there is something to order. */
	ordering: { on: boolean; onChange: (on: boolean) => void } | null;
	/** *Select* (F71). */
	selecting: { on: boolean; onChange: (on: boolean) => void };
	/** `null`: nothing unfinished to pick from. */
	onPick: (() => void) | null;
	/** The gear. */
	onSettings: () => void;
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
 * The line over the shelf (D-80): what came out of the filter on the left; its order, *Pick for me* and the gear on the right (D-83).
 *
 * @example
 * ```tsx
 * <ShelfLine mode="anime" shown={6} total={29} unknown={0} filtered onClear={clear} keep={keep} own={null} order={order} ordering={null} selecting={selecting} onPick={pick} onSettings={openSettings} />
 * ```
 */
export default function ShelfLine(props: ShelfLineProps): ReactNode {
	// Props
	const { mode, shown, total, unknown, filtered, onClear, keep, own, order, ordering, selecting, onPick, onSettings } = props;

	// State
	/** What the name is for: a category can be renamed, and also be kept as a shelf with its filter. */
	const [naming, setNaming] = useState<"keep" | "rename" | null>(null);

	// Hooks
	const { t, intl } = useIntl();
	const [, patchParams] = useUrlParams();

	// Constants
	const sorts: ReadonlyArray<ShelfSort> = ordering || order.sort === "mine" ? ["mine", ...LIBRARY_SORTS] : LIBRARY_SORTS;

	return (
		<div data-shelf-line className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-4 text-[13.5px]">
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
				<button type="button" data-keep-shelf onClick={(): void => setNaming("keep")} className={LINK}>
					{t("library.own.keep")}
				</button>
			)}
			{own && !naming && (
				<ShelfMenu
					kind={own.kind}
					name={own.name}
					place={own.place}
					count={own.count}
					onMove={own.onMove}
					takesNew={own.takesNew}
					hidden={own.hidden}
					onCleanup={own.kind === "category" ? (): void => patchParams({ clean: own.id }) : undefined}
					onRemove={own.onRemove}
					onRename={(): void => setNaming("rename")}
				/>
			)}
			{naming === "rename" && own && (
				<NameForm
					key={own.id}
					first={own.name}
					onSave={own.onRename}
					action={t("library.own.rename.save")}
					onClose={(): void => setNaming(null)}
					label={t(own.kind === "category" ? "library.cat.name" : "library.own.name")}
				/>
			)}
			{naming === "keep" && keep && (
				<NameForm
					first={keep.first}
					label={t("library.own.name")}
					action={t("library.own.keep.save")}
					onClose={(): void => setNaming(null)}
					onSave={(name): null => {
						keep.onKeep(name);
						return null;
					}}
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
				<button
					type="button"
					data-select-several
					aria-pressed={selecting.on}
					title={t("library.several.hint")}
					onClick={(): void => selecting.onChange(!selecting.on)}
					className={cn(LINK, selecting.on && "text-primary decoration-primary")}
				>
					{t("library.several")}
				</button>
				<label className={NAMED}>
					<span>{t("library.sort")}</span>
					<select
						name="sort"
						value={order.sort}
						onChange={(event): void => {
							const next = sorts.find((one) => one === event.target.value);
							if (next) order.onChange(next);
						}}
						className={PICKED}
					>
						{sorts.map((sort) => (
							<option key={sort} value={sort}>
								{t(`library.sort.${sort}`, { mode })}
							</option>
						))}
					</select>
				</label>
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
				<button
					type="button"
					data-library-gear
					onClick={onSettings}
					title={t("library.settings.title")}
					aria-label={t("library.settings.title")}
					className={cn(
						FOCUS_RING,
						"-ml-2 grid size-9 shrink-0 place-items-center rounded-full border border-border/70 text-foreground/80 transition-colors hover:border-foreground/30 hover:bg-foreground/5 hover:text-foreground",
					)}
				>
					<GearSixIcon aria-hidden weight="bold" className="size-4.5" />
				</button>
			</div>
		</div>
	);
}
