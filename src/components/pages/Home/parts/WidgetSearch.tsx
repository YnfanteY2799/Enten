import { parseSort, writeFiltersToParams } from "@/components/pages/Search/utils/index.ts";
import { savedSearchesOptions, type SavedSearch } from "@/api/Search/index.ts";
import { FIELD_CLASS, FOCUS_RING } from "@/utils/consts/classes.ts";
import { isTauriRuntime, cn } from "@/utils/functions/helpers.ts";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { Link, useNavigate } from "react-router";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import WidgetCard from "./WidgetCard.tsx";

import type { HomeBlock } from "@/api/Home/index.ts";

const SHOWN = 6;

/** Runs a saved search with its filters. */
function savedPath({ query, filters }: SavedSearch): string {
	const { sort, sources, ...rest } = filters;
	const params = new URLSearchParams({ q: query });
	writeFiltersToParams(params, rest, parseSort(sort ?? null), sources ?? []);
	return `/Search?${params}`;
}

/**
 * Search from Home: a field, and the searches you saved.
 *
 * @example
 * ```tsx
 * <WidgetSearch block={block} quiet={false} />
 * ```
 */
export default function WidgetSearch({ block, quiet }: { block: HomeBlock; quiet: boolean }): ReactNode {
	// Props
	const { mode } = block;

	// State
	const [query, setQuery] = useState<string>("");

	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const { data: saved = [] } = useQuery({ ...savedSearchesOptions(mode), enabled: isTauriRuntime() });

	return (
		<WidgetCard block={block} more={{ to: "/Search", label: t("home.widget.search.open") }} className="gap-4">
			<form
				onSubmit={(event): void => {
					event.preventDefault();
					if (!quiet && query.trim() !== "") void navigate(`/Search?q=${encodeURIComponent(query.trim())}`);
				}}
				className="relative"
			>
				<MagnifyingGlassIcon aria-hidden weight="bold" className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
				<input
					type="search"
					value={query}
					readOnly={quiet}
					enterKeyHint="search"
					aria-label={t("home.widget.search.field", { mode })}
					placeholder={t("home.widget.search.field", { mode })}
					onChange={(event): void => setQuery(event.target.value)}
					className={cn(FIELD_CLASS, "h-11 w-full pr-4 pl-11 text-[14px]")}
				/>
			</form>
			{saved.length === 0 ? (
				<p className="text-[13px] text-pretty text-muted-foreground">{t("home.widget.search.none")}</p>
			) : (
				<ul aria-label={t("search.saved.title")} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
					{saved.slice(0, SHOWN).map((one) => (
						<li key={one.id} className="max-w-full">
							<Link
								to={savedPath(one)}
								className={cn(
									FOCUS_RING,
									"block truncate rounded-full border border-border px-3 py-1.5 text-[13px] font-medium transition-colors hover:border-primary/50 hover:bg-primary/10",
								)}
							>
								{one.query}
							</Link>
						</li>
					))}
				</ul>
			)}
		</WidgetCard>
	);
}
