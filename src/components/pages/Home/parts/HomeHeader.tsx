import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { ReactNode } from "react";

type HomeHeaderProps = { mode: Mode; editing: boolean; onToggleEdit: () => void; onReset: () => void };

/**
 * Page title row: mode eyebrow, Home 家, Customize / Done.
 *
 * @example
 * ```tsx
 * <HomeHeader mode="anime" editing={false} onToggleEdit={…} onReset={…} />
 * ```
 */
export default function HomeHeader({ mode, editing, onToggleEdit, onReset }: HomeHeaderProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="flex items-end justify-between gap-6 pb-6">
			<div className="min-w-0">
				<div className="mb-2 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
					{t(mode === "anime" ? "home.eyebrow.anime" : "home.eyebrow.manga")}
				</div>
				<h1 className="flex items-baseline gap-3 font-heading text-[44px] leading-[1.05] font-bold tracking-[-0.015em] max-md:text-[30px]">
					{t("home.title")}
					<span aria-hidden className="text-[16px] font-semibold tracking-[0.3em] text-primary/80">
						家
					</span>
				</h1>
			</div>
			<div className="flex shrink-0 flex-wrap items-center gap-2">
				{editing && (
					<Button type="button" variant="ghost" size="lg" className="h-10 rounded-full px-4 text-[13.5px]" onClick={onReset}>
						{t("home.reset")}
					</Button>
				)}
				<Button type="button" size="lg" variant={editing ? "secondary" : "default"} className="h-10 rounded-full px-4 text-[13.5px]" onClick={onToggleEdit}>
					{editing ? t("home.done") : t("home.customize")}
				</Button>
			</div>
		</div>
	);
}
