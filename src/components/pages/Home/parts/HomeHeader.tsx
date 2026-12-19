import Button from "@/components/ui/animated/form/button/index.tsx";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { Mode } from "@/types/common.ts";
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
		<PageHeader title={t("home.title")} mark="家" eyebrow={t(mode === "anime" ? "home.eyebrow.anime" : "home.eyebrow.manga")}>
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
		</PageHeader>
	);
}
