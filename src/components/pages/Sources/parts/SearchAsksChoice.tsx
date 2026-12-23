import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { SearchAsks } from "../utils/index.ts";
import type { ReactNode } from "react";

const SEARCH_ASKS: ReadonlyArray<SearchAsks> = ["all", "ordered"];

function toSearchAsks(value: string): SearchAsks {
	return value === "ordered" ? "ordered" : "all";
}

/**
 * "All at once / In order" switch for how Search asks the sources. Same words as the gear sheet's row.
 *
 * Trap: this is a radio group, not tabs. The sliding thumb lives in the shared Segmented primitive.
 *
 * @example
 * ```tsx
 * <SearchAsksChoice value={searchAsks} onChange={setSearchAsks} />
 * ```
 */
export default function SearchAsksChoice({ value, onChange }: { value: SearchAsks; onChange: (next: SearchAsks) => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<Segmented
			size="sm"
			value={value}
			aria-label={t("settings.sources.searchMode")}
			onValueChange={(next) => onChange(toSearchAsks(next))}
			options={SEARCH_ASKS.map((option) => ({ value: option, label: t(`settings.sources.searchMode.${option}`) }))}
		/>
	);
}
