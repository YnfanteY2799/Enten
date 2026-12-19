import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { SearchKind } from "../utils/index.ts";
import type { ReactNode } from "react";

type SearchKindTabsProps = { kind: SearchKind; onChange: (kind: SearchKind) => void };

/**
 * Quiet All / Episodes / Batches switch — drives `filters.batches`.
 *
 * @example
 * ```tsx
 * <SearchKindTabs kind={kind} onChange={setKind} />
 * ```
 */
export default function SearchKindTabs({ kind, onChange }: SearchKindTabsProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<Segmented
			size="sm"
			aria-label={t("search.kind.label")}
			value={kind}
			onValueChange={onChange}
			options={[
				{ value: "all", label: t("search.kind.all") },
				{ value: "episodes", label: t("search.kind.episodes") },
				{ value: "batches", label: t("search.kind.batches") },
			]}
		/>
	);
}
