import Button from "@/components/ui/animated/form/button/index.tsx";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { PlusIcon } from "@phosphor-icons/react";

import type { ReactNode } from "react";

/**
 * Page title row: eyebrow, "Sources 源" and the Add source action.
 *
 * @example
 * ```tsx
 * <SourcesHeader mode="anime" onAdd={() => setAddOpen(true)} />
 * ```
 */
export default function SourcesHeader({ mode, onAdd }: { mode: string; onAdd: () => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<PageHeader title={t("sources.title")} mark="源" eyebrow={t(mode === "anime" ? "sources.eyebrow.anime" : "sources.eyebrow.manga")}>
			<Button size="lg" className="h-10 shrink-0 rounded-full px-4 text-[13.5px]" onClick={onAdd}>
				<PlusIcon weight="bold" />
				{t("sources.add")}
			</Button>
		</PageHeader>
	);
}
