import Segmented from "@/components/ui/animated/form/segmented/index.tsx";

import type { SearchAsks } from "../utils/index.ts";
import type { ReactNode } from "react";

const SEARCH_ASKS_OPTIONS: Array<{ value: SearchAsks; label: string }> = [
	{ value: "all", label: "All at once" },
	{ value: "ordered", label: "In order" },
];

function toSearchAsks(value: string): SearchAsks {
	return value === "ordered" ? "ordered" : "all";
}

/**
 * "All at once / In order" switch for how Search asks the sources.
 *
 * Trap: this is a radio group, not tabs. The sliding thumb lives in the shared Segmented primitive.
 *
 * @example
 * ```tsx
 * <SearchAsksChoice value={searchAsks} onChange={setSearchAsks} />
 * ```
 */
export default function SearchAsksChoice({ value, onChange }: { value: SearchAsks; onChange: (next: SearchAsks) => void }): ReactNode {
	return <Segmented aria-label="Search asks" size="sm" value={value} onValueChange={(next) => onChange(toSearchAsks(next))} options={SEARCH_ASKS_OPTIONS} />;
}
