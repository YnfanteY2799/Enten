import { PlusIcon } from "@phosphor-icons/react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider";

import type { ReactNode } from "react";

/**
 * Page title row: eyebrow, "Sources 源" and the Add source action.
 *
 * Trap: Add source opens the add dialog, which is a later block. Until then the button is visual only.
 *
 * @example
 * ```tsx
 * <SourcesHeader mode="anime" />
 * ```
 */
export default function SourcesHeader({ mode }: { mode: string }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="flex items-end justify-between gap-6 pb-6">
			<div className="min-w-0">
				<div className="mb-2 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
					{t(mode === "anime" ? "sources.eyebrow.anime" : "sources.eyebrow.manga")}
				</div>
				<h1 className="flex items-baseline gap-3 font-heading text-[44px] leading-[1.05] font-bold tracking-[-0.015em] max-md:text-[30px]">
					{t("sources.title")}
					<span aria-hidden className="text-[16px] font-semibold tracking-[0.3em] text-primary/80">
						源
					</span>
				</h1>
			</div>
			{/* ponytail: placeholder. The add dialog lands in block 9. */}
			<Button size="lg" className="h-10 shrink-0 rounded-full px-4 text-[13.5px]">
				<PlusIcon weight="bold" />
				{t("sources.add")}
			</Button>
		</div>
	);
}
