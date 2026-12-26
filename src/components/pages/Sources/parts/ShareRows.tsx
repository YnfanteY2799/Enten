import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import { cn, sourceMonogram } from "@/utils/functions/helpers.ts";
import { sourceFacts, type SharedSource } from "../utils/shareList.ts";
import { ROW_RISE } from "../utils/shareMotion.ts";
import SourceSeal from "./SourceSeal.tsx";
import { m } from "motion/react";

import type { ReactNode } from "react";

type ShareGroupProps = {
	title: string;
	/** Shown beside the title: `3 of 4`. */
	count: string;
	/** The group's own tick; `some` when only part of it is ticked. Leave out when nothing in it can be ticked. */
	state?: "all" | "some" | "none";
	onToggle?: (on: boolean) => void;
	/** Its heading's place in the whole list, from 0; it comes in after what is above it. */
	place: number;
	children: ReactNode;
};

/**
 * A titled group of the Share dialog's list, with one tick for all of it.
 *
 * @example
 * ```tsx
 * <ShareGroup title="Anime" count="3 of 4" state="some" place={0} onToggle={(on) => include(ids, on)}>…</ShareGroup>
 * ```
 */
export function ShareGroup({ title, count, state, onToggle, place, children }: ShareGroupProps): ReactNode {
	return (
		<section aria-label={title}>
			<m.div custom={place} variants={ROW_RISE} className="flex min-h-9 items-center gap-3 px-3">
				{state && onToggle ? (
					<Checkbox
						checked={state === "all"}
						indeterminate={state === "some"}
						label={<span className="text-[13px] font-semibold">{title}</span>}
						labelClassName="gap-3"
						onCheckedChange={(): void => onToggle(state !== "all")}
					/>
				) : (
					<span className="text-[13px] font-semibold">{title}</span>
				)}
				<span className="ms-auto text-[12.5px] text-muted-foreground tabular-nums">{count}</span>
			</m.div>
			<ul className="m-0 list-none p-0">{children}</ul>
		</section>
	);
}

type SharePickProps = { checked: boolean; disabled?: boolean; onToggle: (on: boolean) => void };

type ShareSourceRowProps = SharePickProps & {
	source: SharedSource;
	/** What the user should know about it, at the end of the row. */
	note?: string | null;
	/** The note asks for something, rather than only saying where it stands. */
	noteTone?: "quiet" | "warning";
	/** Its place in the whole list, group headings counted. */
	place: number;
};

/** One source of the list: its tick, its seal, its name, and what it needs. The whole row is the tick's label. */
export function ShareSourceRow({ source, note, noteTone = "quiet", place, checked, disabled, onToggle }: ShareSourceRowProps): ReactNode {
	return (
		<m.li custom={place} variants={ROW_RISE} className="rounded-xl transition-colors hover:bg-foreground/[0.035]">
			<Checkbox
				checked={checked}
				disabled={disabled}
				onCheckedChange={(next): void => onToggle(next === true)}
				labelClassName={cn("flex min-h-12 w-full gap-3 px-3 py-1.5", disabled ? "cursor-default" : "cursor-pointer")}
				label={
					<>
						<span className={cn("shrink-0 transition-opacity", !checked && "opacity-45")}>
							<SourceSeal id={source.id} size="sm" label={sourceMonogram(source.name)} tone={source.enabled ? "ok" : "off"} answered={null} />
						</span>
						<span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
							<span className={cn("min-w-0 truncate text-[14px] leading-snug font-medium", !checked && "text-foreground/70")}>{source.name}</span>
							<span className="text-[12px] leading-snug font-normal text-muted-foreground">{sourceFacts(source)}</span>
						</span>
						{note && (
							<span
								className={cn(
									"max-w-[45%] shrink-0 text-end text-[12.5px] leading-snug font-normal",
									noteTone === "warning" ? "text-amber-800 dark:text-amber-400" : "text-muted-foreground",
								)}
							>
								{note}
							</span>
						)}
					</>
				}
			/>
		</m.li>
	);
}

/** Where each group's heading stands in the whole list, and last, where the next thing after them does. */
export function groupPlaces(groups: ReadonlyArray<{ rows: ReadonlyArray<unknown> }>): Array<number> {
	const places = [0];
	for (const { rows } of groups) places.push(places[places.length - 1] + rows.length + 1);
	return places;
}

/** All of `ids` ticked, some, or none. */
export function groupState(ids: ReadonlyArray<string>, isOn: (id: string) => boolean): "all" | "some" | "none" {
	const on = ids.filter(isOn).length;
	return on === 0 ? "none" : on === ids.length ? "all" : "some";
}
