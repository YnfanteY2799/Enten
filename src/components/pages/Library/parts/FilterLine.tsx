import { countFilter, toggled, type ShelfFilter } from "../utils/filter.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { genreName } from "@/utils/i18n/genre.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { XIcon } from "@phosphor-icons/react";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type FilterLineProps = {
	mode: Mode;
	filter: ShelfFilter;
	/** On this tab, with the filter and without it. */
	shown: number;
	total: number;
	onChange: (next: Partial<ShelfFilter>) => void;
	onClear: () => void;
};

/**
 * What the shelf is filtered by, right over it: how many are left, and each choice as a chip that takes itself away.
 *
 * @example
 * ```tsx
 * <FilterLine mode="anime" filter={filter} shown={3} total={18} onChange={change} onClear={clear} />
 * ```
 */
export default function FilterLine({ mode, filter, shown, total, onChange, onClear }: FilterLineProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { flags, formats, tags } = filter;
	const chips = [
		...flags.map((flag) => ({ key: flag, label: t(`library.filter.${flag}`, { mode }), off: { flags: toggled(flags, flag) } })),
		...formats.map((format) => ({ key: format, label: t("library.format", { format }), off: { formats: toggled(formats, format) } })),
		...tags.map((tag) => ({ key: `tag-${tag}`, label: genreName(tag, t), off: { tags: toggled(tags, tag) } })),
	];

	return (
		<div data-filter-line className="flex flex-wrap items-center gap-1.5">
			<p role="status" className="mr-1.5 text-[13px] text-muted-foreground tabular-nums">
				{t("library.filter.shown", { shown, total })}
			</p>
			{chips.map(({ key, label, off }) => (
				<button
					key={key}
					type="button"
					onClick={(): void => onChange(off)}
					aria-label={t("library.filter.off", { name: label })}
					className={cn(
						FOCUS_RING,
						"inline-flex h-8 items-center gap-1.5 rounded-full bg-foreground px-3 text-[13px] font-medium text-background transition-opacity hover:opacity-85",
					)}
				>
					{label}
					<XIcon aria-hidden weight="bold" className="size-3" />
				</button>
			))}
			{countFilter(filter) + (filter.query.trim() === "" ? 0 : 1) > 1 && (
				<button type="button" onClick={onClear} className={cn(FOCUS_RING, "h-8 rounded-full px-3 text-[13px] font-medium underline-offset-4 hover:underline")}>
					{t("library.filter.clear")}
				</button>
			)}
		</div>
	);
}
