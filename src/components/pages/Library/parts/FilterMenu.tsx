import { countFilter, filterOptions, FILTER_FLAGS, toggled, type FilterOption, type ShelfFilter } from "../utils/filter.ts";
import { MENU_POPUP } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { genreName } from "@/utils/i18n/genre.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FunnelSimpleIcon } from "@phosphor-icons/react";
import { Popover } from "@base-ui/react/popover";
import { cn } from "@/utils/functions/helpers.ts";
import { useMemo, type ReactNode } from "react";
import FilterChoice from "./FilterChoice.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type FilterMenuProps = {
	mode: Mode;
	items: ReadonlyArray<LibraryItem>;
	filter: ShelfFilter;
	onChange: (next: Partial<ShelfFilter>) => void;
	/** The look it shares with the other buttons of the bar. */
	className: string;
};

/**
 * *Filter*: what is waiting, here or still airing, the format, the genres and the user's own tags. The shelf changes with each press.
 *
 * @example
 * ```tsx
 * <FilterMenu mode="anime" items={items} filter={filter} onChange={change} className={PILL} />
 * ```
 */
export default function FilterMenu({ mode, items, filter, onChange, className }: FilterMenuProps): ReactNode {
	// Hooks
	const t = useT();

	// Memoized Constants
	const options = useMemo(() => filterOptions(items), [items]);

	// Constants
	const { flags, formats, tags } = filter;
	const on = countFilter(filter);

	// Functions
	function renderGroup(title: string, children: ReactNode): ReactNode {
		return (
			<fieldset className="m-0 min-w-0 border-0 p-0">
				<legend className="mb-2 text-[13px] font-semibold">{title}</legend>
				<div className="flex flex-wrap gap-1.5">{children}</div>
			</fieldset>
		);
	}

	function renderWords(words: ReadonlyArray<FilterOption>, name: (word: string) => string): ReactNode {
		return words.map(({ value, count }) => (
			<FilterChoice
				key={value}
				count={count}
				label={name(value)}
				onClick={(): void => onChange({ tags: toggled(tags, value) })}
				on={tags.some((tag) => tag.toLowerCase() === value.toLowerCase())}
			/>
		));
	}

	return (
		<Popover.Root>
			<Popover.Trigger className={cn(className, "data-popup-open:bg-foreground/8")}>
				<FunnelSimpleIcon aria-hidden weight="bold" className="size-4" />
				{t("library.filter")}
				{on > 0 && (
					<span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[11.5px] font-bold text-primary-foreground tabular-nums">
						{on}
					</span>
				)}
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="start" sideOffset={8} collisionPadding={12} className="z-50 outline-none">
					<Popover.Popup
						aria-label={t("library.filter")}
						className={cn(MENU_POPUP, "flex max-h-[min(34rem,var(--available-height))] w-96 max-w-[calc(100vw-1.5rem)] flex-col gap-4.5 overflow-y-auto p-4")}
					>
						{renderGroup(
							t("library.filter.only"),
							FILTER_FLAGS.map((flag) => (
								<FilterChoice
									key={flag}
									on={flags.includes(flag)}
									count={options.flags[flag]}
									label={t(`library.filter.${flag}`, { mode })}
									onClick={(): void => onChange({ flags: toggled(flags, flag) })}
								/>
							)),
						)}
						{options.formats.length > 0 &&
							renderGroup(
								t("library.filter.format"),
								options.formats.map(({ value, count }) => (
									<FilterChoice
										key={value}
										count={count}
										on={formats.includes(value)}
										label={t("library.format", { format: value })}
										onClick={(): void => onChange({ formats: toggled(formats, value) })}
									/>
								)),
							)}
						{options.genres.length > 0 &&
							renderGroup(
								t("library.filter.genres"),
								renderWords(options.genres, (word) => genreName(word, t)),
							)}
						{renderGroup(
							t("library.filter.tags"),
							options.tags.length > 0 ? (
								renderWords(options.tags, (word) => word)
							) : (
								<p className="text-[13px] text-pretty text-muted-foreground">{t("library.filter.noTags")}</p>
							),
						)}
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
