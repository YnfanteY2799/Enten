import { MENU_ITEM, MENU_POPUP } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { CaretDownIcon, CheckIcon } from "@phosphor-icons/react";
import { cn, sourceMonogram } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { SOURCE_TILE } from "../utils/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { Menu } from "@base-ui/react/menu";

import type { Source } from "@/api/Sources/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import { useState, type ReactNode } from "react";

type SourcePickerProps = {
	/** The switched-on sources, in Search's order. */
	sources: ReadonlyArray<Source>;
	/** Ids of the sources to ask. Empty = all. */
	sourceFilter: ReadonlyArray<string>;
	onSourcesChange: (next: Array<string>) => void;
	/** In a row with little room: it takes what is left, with short words, and only the tiles when it is narrow (needs a `@container`). */
	short?: boolean;
};

/** Tiles on the trigger, whatever the number of sources. */
const STACK = 3;
const SHORT_STACK = 2;

function Tile({ source, className }: { source: Source; className?: string }): ReactNode {
	return (
		<span
			aria-hidden
			className={cn(
				"grid size-5 shrink-0 place-items-center rounded-[5px] font-heading text-[9.5px] font-bold tracking-wide",
				SOURCE_TILE[source.health],
				className,
			)}
		>
			{sourceMonogram(source.name)}
		</span>
	);
}

type Asked = { shown: ReadonlyArray<Source>; total: number; picked: number; short: boolean };

/** What is asked: in full for the name of the button (`value`), and as it stands on it (`said`). */
function wordsOf({ shown, total, picked, short }: Asked, t: IntlState["t"]): { value: string; said: string } {
	const only = shown.length === 1 ? shown[0] : undefined;
	if (picked === 0) {
		const value = t("search.sources.allCount", { count: total });
		return { value, said: short && !only ? t("search.sources.allShort", { picked, total }) : value };
	}
	if (only) return { value: only.name, said: only.name };
	const value = t("search.sources.picked", { picked, total });
	return { value, said: short ? t("search.sources.pickedShort", { picked, total }) : value };
}

/**
 * Which sources to ask, as one chip that opens a list: the chip stays one size with 6 sources or 30. Nothing picked asks every source;
 * ticking some asks only those, so nobody waits for the others.
 *
 * Why the ticks are a draft: the choice goes out once, when the list closes, so that ticking three sources is one search and not three.
 *
 * @example
 * ```tsx
 * <SourcePicker sources={enabled} sourceFilter={[]} onSourcesChange={setSrc} />
 * ```
 */
export default function SourcePicker({ sources, sourceFilter, onSourcesChange, short = false }: SourcePickerProps): ReactNode {
	// State
	const [draft, setDraft] = useState<Array<string> | null>(null);

	// Hooks
	const t = useT();

	// Constants
	const picked = new Set((draft ?? sourceFilter).filter((id) => sources.some((source) => source.id === id)));
	const all = picked.size === 0;
	const shown = all ? sources : sources.filter((source) => picked.has(source.id));
	const { value, said } = wordsOf({ shown, total: sources.length, picked: picked.size, short }, t);

	// Functions
	function settle(open: boolean): void {
		if (open || draft === null) return;
		setDraft(null);
		if (draft.join() !== sourceFilter.join()) onSourcesChange(draft);
	}

	function toggle(id: string, on: boolean): void {
		const next = new Set(picked);
		if (on) next.add(id);
		else next.delete(id);
		// Every source ticked is the same as none: ask all, so a source added later is asked too.
		setDraft(next.size === sources.length ? [] : sources.filter((source) => next.has(source.id)).map((source) => source.id));
	}

	return (
		<Menu.Root modal={false} onOpenChange={settle}>
			<Menu.Trigger
				title={short ? value : undefined}
				aria-label={t("search.sources.askedLabel", { value })}
				className={cn(
					FOCUS_RING,
					"inline-flex h-8 items-center gap-2 rounded-lg border pr-2.5 pl-1.5 text-[13px] whitespace-nowrap transition-colors data-popup-open:border-border",
					short && "min-w-0 flex-1",
					all
						? "border-border/70 bg-card/75 text-foreground/75 hover:border-border hover:text-foreground"
						: "border-primary/35 bg-primary/12 font-medium text-foreground",
				)}
			>
				<span className="flex shrink-0 gap-0.5">
					{shown.slice(0, short ? SHORT_STACK : STACK).map((source) => (
						<Tile key={source.id} source={source} />
					))}
				</span>
				<span className={cn("max-w-48 truncate tabular-nums", short && "min-w-0 @max-[21rem]:sr-only")}>{said}</span>
				<CaretDownIcon aria-hidden weight="bold" className={cn("size-3 shrink-0 opacity-60", short && "ms-auto")} />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={6} className="z-50 outline-none">
					<Menu.Popup className={cn(MENU_POPUP, "flex max-h-[min(26rem,var(--available-height))] w-72 flex-col")}>
						<Menu.Item disabled={all} closeOnClick={false} onClick={(): void => setDraft([])} className={cn(MENU_ITEM, "shrink-0")}>
							{t("search.sources.askAll")}
						</Menu.Item>
						<div className="my-1 h-px shrink-0 bg-border/70" />
						<Menu.Group className="min-h-0 overflow-y-auto">
							<Menu.GroupLabel className="px-2.5 pt-0.5 pb-1 text-[11.5px] font-medium text-muted-foreground">{t("search.sources.label")}</Menu.GroupLabel>
							{sources.map((source) => {
								const unwell = source.health !== "ok";
								return (
									<Menu.CheckboxItem
										key={source.id}
										checked={picked.has(source.id)}
										onCheckedChange={(on): void => toggle(source.id, on)}
										closeOnClick={false}
										className={cn(MENU_ITEM, "h-auto min-h-8.5 py-1.5")}
									>
										<span
											aria-hidden
											className="grid size-4 shrink-0 place-items-center rounded-lg border border-foreground/30 in-data-checked:border-primary in-data-checked:bg-primary"
										>
											<Menu.CheckboxItemIndicator>
												<CheckIcon weight="bold" className="size-3 text-primary-foreground" />
											</Menu.CheckboxItemIndicator>
										</span>
										<Tile source={source} />
										<span className="min-w-0 flex-1">
											<span className="block truncate">{source.name}</span>
											{unwell && (
												<span
													className={cn(
														"block text-[12px] font-normal",
														source.health === "failing" ? "text-red-700 dark:text-red-400" : "text-amber-800 dark:text-amber-400",
													)}
												>
													{t(`search.sources.${source.health}`)}
												</span>
											)}
										</span>
									</Menu.CheckboxItem>
								);
							})}
						</Menu.Group>
						<p className="m-0 shrink-0 px-2.5 pt-2 pb-1 text-[12px] leading-snug text-muted-foreground">{t("search.sources.askedHint")}</p>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
