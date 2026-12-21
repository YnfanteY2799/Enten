import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { Source } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

type SearchSourceChipsProps = {
	sources: ReadonlyArray<Source>;
	selected: ReadonlyArray<string>;
	onChange: (next: Array<string>) => void;
};

/**
 * Source text toggles. Empty selection = all sources.
 *
 * @example
 * ```tsx
 * <SearchSourceChips sources={sources} selected={src} onChange={setSrc} />
 * ```
 */
export default function SearchSourceChips({ sources, selected, onChange }: SearchSourceChipsProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const enabled = sources.filter((source) => source.enabled);
	if (enabled.length === 0) return null;

	const allOn = selected.length === 0;
	const selectedIds = new Set(selected);

	return (
		<fieldset className="m-0 flex min-w-0 flex-wrap items-center gap-1.5 border-0 p-0" aria-label={t("search.sources.label")}>
			<button type="button" className={chipClass(allOn)} onClick={(): void => onChange([])}>
				{t("search.sources.all")}
			</button>
			{enabled.map((source) => {
				const active = selectedIds.has(source.id);
				return (
					<button
						key={source.id}
						type="button"
						className={chipClass(active)}
						onClick={(): void => {
							if (allOn) {
								onChange([source.id]);
								return;
							}
							if (active) {
								const next = selected.filter((id) => id !== source.id);
								onChange(next);
								return;
							}
							onChange([...selected, source.id]);
						}}
					>
						{source.name}
					</button>
				);
			})}
		</fieldset>
	);
}

function chipClass(active: boolean): string {
	return cn(
		"rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors",
		active ? "bg-primary/12 text-foreground" : "text-muted-foreground hover:text-foreground",
	);
}
